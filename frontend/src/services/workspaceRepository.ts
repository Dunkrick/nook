import type { Artifact, ArtifactUpdate } from "../types/artifacts";
import {
    createArtifact,
    createWorkspace,
    deleteArtifact,
    getWorkspaceArtifacts,
    getWorkspaces,
    updateArtifact,
    updateWorkspace,
    type Workspace,
} from "./workspaces";

export interface CreateArtifactPayload {
    type?: "TEXT" | "LINK" | "POLAROID";
    text?: string;
    url?: string;
    imageKey?: string;
    caption?: string;
    x?: number;
    y?: number;
}

export interface WorkspaceRepository {
    getWorkspaces(): Promise<Workspace[]>;
    createWorkspace(name: string): Promise<Workspace>;
    updateWorkspace(workspaceId: number, name: string): Promise<Workspace>;
    getWorkspaceArtifacts(workspaceId: number): Promise<Artifact[]>;
    createArtifact(workspaceId: number, payload: CreateArtifactPayload): Promise<Artifact>;
    updateArtifact(workspaceId: number, id: number, update: ArtifactUpdate): Promise<Artifact>;
    deleteArtifact(workspaceId: number, id: number): Promise<void>;
}

export const apiWorkspaceRepository: WorkspaceRepository = {
    getWorkspaces,
    createWorkspace,
    updateWorkspace,
    getWorkspaceArtifacts,
    createArtifact,
    updateArtifact,
    deleteArtifact,
};

const GUEST_WORKSPACES_KEY = "nook_guest_workspaces_v1";
const GUEST_ARTIFACTS_KEY = "nook_guest_artifacts_v1";

function readJson<T>(key: string, fallback: T): T {
    try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
        return fallback;
    }
}

function writeJson<T>(key: string, value: T): void {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore storage quota / private-mode write failures
    }
}

function nextId(items: Array<{ id: number }>): number {
    return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

export const localWorkspaceRepository: WorkspaceRepository = {
    async getWorkspaces() {
        return readJson<Workspace[]>(GUEST_WORKSPACES_KEY, []);
    },

    async createWorkspace(name: string) {
        const workspaces = readJson<Workspace[]>(GUEST_WORKSPACES_KEY, []);
        const workspace: Workspace = {
            id: nextId(workspaces),
            name,
            createdAt: new Date().toISOString(),
        };
        writeJson(GUEST_WORKSPACES_KEY, [...workspaces, workspace]);
        return workspace;
    },

    async updateWorkspace(workspaceId: number, name: string) {
        const workspaces = readJson<Workspace[]>(GUEST_WORKSPACES_KEY, []);
        const existing = workspaces.find((w) => w.id === workspaceId);
        if (!existing) {
            throw new Error("Workspace not found");
        }
        const updated: Workspace = { ...existing, name };
        writeJson(
            GUEST_WORKSPACES_KEY,
            workspaces.map((w) => (w.id === workspaceId ? updated : w)),
        );
        return updated;
    },

    async getWorkspaceArtifacts(workspaceId: number) {
        const artifacts = readJson<Artifact[]>(GUEST_ARTIFACTS_KEY, []);
        return artifacts.filter((a) => a.workspaceId === workspaceId);
    },

    async createArtifact(workspaceId: number, payload: CreateArtifactPayload) {
        if (payload.type === "POLAROID") {
            throw new Error("Sign in to upload Polaroids.");
        }
        const artifacts = readJson<Artifact[]>(GUEST_ARTIFACTS_KEY, []);
        const id = nextId(artifacts);
        const x = payload.x ?? 0;
        const y = payload.y ?? 0;

        const artifact: Artifact =
            payload.type === "LINK"
                ? {
                      id,
                      userId: 0,
                      workspaceId,
                      type: "LINK",
                      content: { url: payload.url ?? "" },
                      x,
                      y,
                      zIndex: 0,
                  }
                : {
                      id,
                      userId: 0,
                      workspaceId,
                      type: "TEXT",
                      content: { text: payload.text ?? "" },
                      x,
                      y,
                      zIndex: 0,
                  };

        writeJson(GUEST_ARTIFACTS_KEY, [...artifacts, artifact]);
        return artifact;
    },

    async updateArtifact(workspaceId: number, id: number, update: ArtifactUpdate) {
        const artifacts = readJson<Artifact[]>(GUEST_ARTIFACTS_KEY, []);
        let updatedArtifact: Artifact | null = null;

        const next = artifacts.map((artifact) => {
            if (artifact.id !== id || artifact.workspaceId !== workspaceId) {
                return artifact;
            }
            if (artifact.type === "TEXT" && update.text !== undefined) {
                updatedArtifact = {
                    ...artifact,
                    ...update,
                    content: { text: update.text },
                };
            } else {
                updatedArtifact = {
                    ...artifact,
                    x: update.x ?? artifact.x,
                    y: update.y ?? artifact.y,
                    tint: update.tint !== undefined ? update.tint : artifact.tint,
                } as Artifact;
            }
            return updatedArtifact;
        });

        if (!updatedArtifact) {
            throw new Error("Artifact not found");
        }
        writeJson(GUEST_ARTIFACTS_KEY, next);
        return updatedArtifact;
    },

    async deleteArtifact(workspaceId: number, id: number) {
        const artifacts = readJson<Artifact[]>(GUEST_ARTIFACTS_KEY, []);
        writeJson(
            GUEST_ARTIFACTS_KEY,
            artifacts.filter((a) => !(a.id === id && a.workspaceId === workspaceId)),
        );
    },
};

export interface GuestMigrationResult {
    migratedArtifacts: number;
    failedArtifacts: number;
    primaryWorkspaceId: number | null;
}

let inFlightMigration: Promise<GuestMigrationResult> | null = null;

export function hasGuestArtifacts(): boolean {
    const artifacts = readJson<Artifact[]>(GUEST_ARTIFACTS_KEY, []);
    return artifacts.some((a) => a.type === "TEXT" || a.type === "LINK");
}

function clearGuestStorageIfEmpty(
    remainingArtifacts: Artifact[],
    remainingWorkspaces: Workspace[],
): void {
    try {
        if (remainingArtifacts.length === 0) {
            localStorage.removeItem(GUEST_ARTIFACTS_KEY);
        } else {
            localStorage.setItem(GUEST_ARTIFACTS_KEY, JSON.stringify(remainingArtifacts));
        }

        if (remainingWorkspaces.length === 0) {
            localStorage.removeItem(GUEST_WORKSPACES_KEY);
        } else {
            localStorage.setItem(GUEST_WORKSPACES_KEY, JSON.stringify(remainingWorkspaces));
        }
    } catch {
        // Ignore storage write errors
    }
}

async function runGuestMigration(
    apiRepo: WorkspaceRepository,
): Promise<GuestMigrationResult> {
    const guestWorkspaces = readJson<Workspace[]>(GUEST_WORKSPACES_KEY, []);
    const guestArtifacts = readJson<Artifact[]>(GUEST_ARTIFACTS_KEY, []);
    const migratableArtifacts = guestArtifacts.filter(
        (a) => a.type === "TEXT" || a.type === "LINK",
    );

    if (migratableArtifacts.length === 0) {
        return {
            migratedArtifacts: 0,
            failedArtifacts: 0,
            primaryWorkspaceId: null,
        };
    }

    const artifactsByWorkspace = new Map<number, Artifact[]>();
    for (const artifact of migratableArtifacts) {
        const group = artifactsByWorkspace.get(artifact.workspaceId) ?? [];
        group.push(artifact);
        artifactsByWorkspace.set(artifact.workspaceId, group);
    }

    const succeededArtifactKeys = new Set<string>();
    const failedWorkspaceIds = new Set<number>();
    let migratedArtifacts = 0;
    let failedArtifacts = 0;
    let primaryWorkspaceId: number | null = null;

    for (const [guestWorkspaceId, group] of artifactsByWorkspace) {
        const guestWorkspace = guestWorkspaces.find((w) => w.id === guestWorkspaceId);
        const workspaceName = guestWorkspace?.name?.trim() || "Personal";

        let targetWorkspace: Workspace;
        try {
            targetWorkspace = await apiRepo.createWorkspace(workspaceName);
            if (primaryWorkspaceId === null) {
                primaryWorkspaceId = targetWorkspace.id;
            }
        } catch {
            failedWorkspaceIds.add(guestWorkspaceId);
            failedArtifacts += group.length;
            continue;
        }

        for (const artifact of group) {
            const payload: CreateArtifactPayload =
                artifact.type === "LINK"
                    ? {
                          type: "LINK",
                          url: artifact.content.url,
                          x: artifact.x,
                          y: artifact.y,
                      }
                    : {
                          type: "TEXT",
                          text: artifact.type === "TEXT" ? artifact.content.text : "",
                          x: artifact.x,
                          y: artifact.y,
                      };

            try {
                const created = await apiRepo.createArtifact(targetWorkspace.id, payload);
                if (artifact.tint) {
                    try {
                        await apiRepo.updateArtifact(targetWorkspace.id, created.id, {
                            tint: artifact.tint,
                        });
                    } catch {
                        // Tint update is best-effort; keep migrated card
                    }
                }
                succeededArtifactKeys.add(`${artifact.workspaceId}:${artifact.id}`);
                migratedArtifacts += 1;
            } catch {
                failedWorkspaceIds.add(guestWorkspaceId);
                failedArtifacts += 1;
            }
        }
    }

    const remainingArtifacts = migratableArtifacts.filter(
        (a) => !succeededArtifactKeys.has(`${a.workspaceId}:${a.id}`),
    );
    const remainingWorkspaces = guestWorkspaces.filter((w) =>
        failedWorkspaceIds.has(w.id),
    );
    clearGuestStorageIfEmpty(remainingArtifacts, remainingWorkspaces);

    return {
        migratedArtifacts,
        failedArtifacts,
        primaryWorkspaceId,
    };
}

/**
 * Uploads guest localStorage cards to the authenticated API account once.
 * Uses an in-flight lock so React StrictMode double-mounts cannot duplicate cards.
 * Any cards that fail to upload stay in localStorage for retry.
 */
export function migrateGuestDataToApi(
    apiRepo: WorkspaceRepository = apiWorkspaceRepository,
): Promise<GuestMigrationResult> {
    if (inFlightMigration) {
        return inFlightMigration;
    }

    inFlightMigration = runGuestMigration(apiRepo).finally(() => {
        inFlightMigration = null;
    });

    return inFlightMigration;
}
