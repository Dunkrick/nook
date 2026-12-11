# GitHub Integration

Nook's GitHub integration connects project thinking in Nook with work happening in GitHub.

The current integration is intentionally one-way:

```text
GitHub repository
        ↓
Nook workspace
        ↓
GitHub issue
        ↓
Nook artifact
```

The integration is implemented as an asynchronous event-driven pipeline so webhook processing is decoupled from the HTTP request lifecycle.

---

## Architecture

```text
GitHub
  │
  │ HTTPS webhook
  ▼
Nook API
  │
  │ HMAC verification
  │
  │ publish event
  ▼
RabbitMQ
  │
  │ consume
  ▼
GitHub Worker
  │
  │ Prisma
  ▼
PostgreSQL / Neon
  │
  ▼
Nook Artifact
```

The API is responsible for:

- webhook authentication
- request parsing
- event publication

The worker is responsible for:

- asynchronous event processing
- repository/workspace resolution
- GitHub issue synchronization
- idempotency
- persistence
- retries
- dead-letter handling

---

## Webhook Endpoint

```text
POST /webhooks/github
```

The GitHub webhook route is registered before the application's normal JSON parser:

```ts
app.use(
  "/webhooks/github",
  express.raw({ type: "application/json" }),
  githubWebhookRouter,
);

app.use(express.json());
```

The raw request body is required because GitHub calculates the webhook signature from the exact request payload.

The webhook route reads:

```text
X-GitHub-Delivery
X-GitHub-Event
X-GitHub-Signature-256
```

---

## Webhook Authentication

GitHub webhook requests are authenticated using:

```text
HMAC-SHA256
```

with:

```text
GITHUB_WEBHOOK_SECRET
```

The calculated signature is compared using a timing-safe comparison.

Invalid or missing signatures are rejected with:

```text
401 Unauthorized
```

The API does not enqueue unauthenticated events.

---

## Event Publication

After signature verification, the API publishes the event to RabbitMQ.

The API does not synchronize the GitHub issue synchronously.

```text
Webhook request
      ↓
Verify signature
      ↓
Publish event
      ↓
Return HTTP 200
```

This keeps the webhook request independent of database synchronization latency.

---

# RabbitMQ

RabbitMQ provides the asynchronous boundary between webhook ingestion and GitHub synchronization.

The following queues are used:

```text
github-events
github-events-retry-1
github-events-retry-2
github-events-retry-3
github-events-dlq
```

## Retry topology

```text
github-events
      │
      │ processing failure
      ▼
retry-1
  5 seconds
      │
      ▼
github-events
      │
      │ failure
      ▼
retry-2
  10 seconds
      │
      ▼
github-events
      │
      │ failure
      ▼
retry-3
  20 seconds
      │
      ▼
github-events
      │
      │ final failure
      ▼
DLQ
```

Retry queues use RabbitMQ message TTL and dead-letter routing.

---

## Message acknowledgement

Messages are acknowledged only after successful processing.

```text
consume
   ↓
process
   ↓
database transaction succeeds
   ↓
ACK
```

If processing fails, the event enters the retry/DLQ path.

If publishing to a retry queue or the DLQ fails, the original message is not acknowledged so RabbitMQ can redeliver it.

---

## Worker startup

The GitHub worker initializes the RabbitMQ topology before consuming messages:

```ts
await setupGithubQueue();
const channel = await getRabbitChannel();
```

This means the worker does not depend on another application process having created the queues first.

The startup flow is:

```text
Worker starts
    ↓
setupGithubQueue()
    ↓
Queue topology asserted
    ↓
RabbitMQ channel created
    ↓
github-events consumed
```

---

# Webhook Idempotency

GitHub webhook deliveries are not assumed to be exactly-once.

The `X-GitHub-Delivery` value is stored as a unique `deliveryId`.

```prisma
model WebhookDelivery {
  id          Int       @id @default(autoincrement())
  deliveryId  String    @unique
  event       String
  status      String    @default("RECEIVED")
  receivedAt  DateTime  @default(now())
  processedAt DateTime?
}
```

The worker checks the delivery ID before processing.

```text
Receive event
     ↓
Check deliveryId
     ↓
Already processed?
   /       \
 yes       no
  ↓         ↓
skip      process
```

This protects the system from duplicate webhook deliveries.

---

# Transaction Boundary

GitHub synchronization and webhook-delivery persistence are performed within the same Prisma transaction.

Conceptually:

```text
BEGIN
   ↓
Check deliveryId
   ↓
Synchronize GitHub issue
   ↓
Record WebhookDelivery
   ↓
COMMIT
   ↓
ACK RabbitMQ message
```

If the transaction fails, the database changes are rolled back and the message remains eligible for retry.

---

# GitHub Repository Mapping

A GitHub repository is mapped to a Nook workspace through `GithubRepository`.

```prisma
model GithubRepository {
  id          Int       @id @default(autoincrement())
  owner       String
  name        String
  userId      Int
  user        User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  workspaceId Int
  workspace   Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  createdAt   DateTime  @default(now())

  @@unique([owner, name])
  @@index([workspaceId])
}
```

The mapping flow is:

```text
GitHub owner/name
       ↓
GithubRepository
       ↓
workspaceId
       ↓
Nook artifact
```

---

# GitHub Issue Synchronization

GitHub issue synchronization is implemented in:

```text
backend/src/services/github-sync.ts
```

The worker currently handles:

```text
issues
```

events for:

```text
opened
edited
closed
reopened
```

Pull requests are ignored even when delivered through the GitHub `issues` event family.

```ts
if (payload.issue?.pull_request) return null;
```

## Production incident: issue artifacts and canvas framing

Two failures appeared together during production debugging:

1. `GET /workspaces/:workspaceId/artifacts` returned `500` after GitHub issues had been stored. The active Cloud Run revision used an image whose generated Prisma client did not recognize `GITHUB_ISSUE`, so Prisma failed while reading artifacts. Updating the frontend API URL could not fix this server-side enum mismatch. Recovery required routing traffic to a revision built with `GITHUB_ISSUE` support.
2. After the API returned artifacts, cards still appeared missing from the canvas. GitHub sync had omitted `x` and `y`; Prisma schema defaults stored both as `0`. Separately, initial framing used minimum and maximum coordinates across every artifact. Distant saved positions pulled the camera between spatial groups. Rendering and logical-to-render coordinate conversion were working; cards were outside the clipped viewport.

The `500` was resolved separately by routing traffic to an enum-aware revision. [PR #28](https://github.com/Dunkrick/nook/pull/28) addresses canvas placement and framing: new GitHub issues receive deterministic, non-overlapping positions near the largest spatial cluster; GitHub updates preserve existing positions; initial framing measures card sizes, finds the main cluster by spatial proximity, and fits its bounds with padding while capping initial zoom at `1`. Distant artifacts remain rendered and reachable by pan and zoom. Workspace loading changes camera state only; it does not rewrite saved coordinates.

Existing GitHub artifacts at `(0, 0)` may have received those coordinates from old Prisma defaults. Moving them requires a separate, reviewed, narrowly scoped, idempotent data repair. PR #28 does not migrate existing records; production data was not changed as part of this fix.

---

# Artifact Identity

A GitHub issue is identified using:

```text
owner/name#issueNumber
```

For example:

```text
Dunkrick/webhook-test#6
```

The artifact stores:

```text
source = github
externalId = Dunkrick/webhook-test#6
```

The artifact uses an upsert so subsequent GitHub events update the existing artifact.

```text
GitHub issue #6
      ↓
Dunkrick/webhook-test#6
      ↓
existing Artifact?
   /          \
 yes          no
  ↓            ↓
update       create
```

This prevents edits, closes, and reopens from creating duplicate Nook artifacts.

---

# Persisted GitHub Content

GitHub issue information is stored in the artifact's JSON content:

```json
{
  "source": "github",
  "repository": "Dunkrick/webhook-test",
  "issueNumber": 6,
  "title": "Production E2E Test - Updated",
  "body": "Testing GitHub → Nook production infrastructure.",
  "state": "open",
  "url": "https://github.com/Dunkrick/webhook-test/issues/6",
  "author": "Dunkrick"
}
```

The synchronized artifact uses:

```text
type = GITHUB_ISSUE
```

---

# Supported Lifecycle

The production integration has been validated across:

```text
opened
   ↓
edited
   ↓
closed
   ↓
reopened
```

All events for the same GitHub issue updated the same Nook artifact.

Example:

```text
GitHub issue
Dunkrick/webhook-test#6
        ↓
Nook Artifact #66
```

The artifact remained:

```text
id = 66
externalId = Dunkrick/webhook-test#6
```

while its content state changed:

```text
open
 ↓
closed
 ↓
open
```

---

# Production Infrastructure

The production runtime runs via Docker Compose on AWS EC2 (see [ADR-0015](../adr/0015-aws-migration.md) and [`docs/deployment.md`](../deployment.md)):

```text
GitHub
  ↓
AWS EC2 API (nook-backend)
  ↓
RabbitMQ container (nook-rabbitmq)
  ↓
AWS EC2 Worker (nook-github-worker)
  ↓
PostgreSQL (Neon / AWS RDS)
```

Both `nook-backend` (`node dist/server.js`) and `nook-github-worker` (`node dist/queue/github-worker.js`) use the same container image built from `backend/Dockerfile`.

---

# Production Secrets

Runtime environment variables are supplied via `.env` on the EC2 host and passed to both services in `backend/docker-compose.aws.yml`:

```text
DATABASE_URL
JWT_SECRET
RABBITMQ_URL
GITHUB_WEBHOOK_SECRET
FRONTEND_URL
BACKEND_URL
STORAGE_PROVIDER
S3_BUCKET_NAME
AWS_REGION
AWS_ACCESS_KEY_ID
AWS_SECRET_ACCESS_KEY
```

Secrets are injected into both the API and worker runtime.

---

# Failure Model

The integration distinguishes the infrastructure flow into:

```text
HTTP authentication failure
        ↓
reject request

Permanent / domain failure (PermanentGithubEventError)
        ↓
DLQ (immediate, no retry)

Transient processing failure
        ↓
retry (up to 3 attempts) → DLQ

Successful database transaction
        ↓
ACK
```

Permanent failures (such as an unmapped repository or invalid issue payload) throw `PermanentGithubEventError` and route directly to `github-events-dlq` without consuming retry attempts.

---

# Future Direction

The current implementation is intentionally GitHub → Nook.

Planned evolution:

```text
V1
GitHub → Nook synchronization

V2
Nook → GitHub issue creation

V3
Bidirectional state synchronization

V4
Ideas → Issues → PRs → Shipped
```

The GitHub integration is infrastructure supporting Nook's broader project-thinking workflow rather than the product endpoint itself.
