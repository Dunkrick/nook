import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    hasGuestArtifacts,
    localWorkspaceRepository,
    migrateGuestDataToApi,
    type WorkspaceRepository,
} from "./workspaceRepository";

describe("localWorkspaceRepository", () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it("creates, lists, and renames local workspaces", async () => {
        expect(await localWorkspaceRepository.getWorkspaces()).toEqual([]);

        const created = await localWorkspaceRepository.createWorkspace("Ideas");
        expect(created.name).toBe("Ideas");

        const renamed = await localWorkspaceRepository.updateWorkspace(created.id, "Launch");
        expect(renamed.name).toBe("Launch");

        const all = await localWorkspaceRepository.getWorkspaces();
        expect(all).toHaveLength(1);
        expect(all[0].name).toBe("Launch");
    });

    it("creates, updates, and deletes TEXT and LINK artifacts", async () => {
        const ws = await localWorkspaceRepository.createWorkspace("Personal");
        const text = await localWorkspaceRepository.createArtifact(ws.id, {
            type: "TEXT",
            text: "First note",
            x: 10,
            y: 20,
        });
        const link = await localWorkspaceRepository.createArtifact(ws.id, {
            type: "LINK",
            url: "https://example.com",
            x: 30,
            y: 40,
        });

        expect((await localWorkspaceRepository.getWorkspaceArtifacts(ws.id))).toHaveLength(2);

        const updated = await localWorkspaceRepository.updateArtifact(ws.id, text.id, {
            text: "Updated note",
            tint: "sage",
        });
        expect(updated.type === "TEXT" && updated.content.text).toBe("Updated note");
        expect(updated.tint).toBe("sage");

        await localWorkspaceRepository.deleteArtifact(ws.id, link.id);
        const remaining = await localWorkspaceRepository.getWorkspaceArtifacts(ws.id);
        expect(remaining).toHaveLength(1);
        expect(remaining[0].id).toBe(text.id);
    });

    it("rejects Polaroid uploads in guest mode", async () => {
        const ws = await localWorkspaceRepository.createWorkspace("Personal");
        await expect(
            localWorkspaceRepository.createArtifact(ws.id, {
                type: "POLAROID",
                imageKey: "key",
            }),
        ).rejects.toThrow("Sign in to upload Polaroids.");
    });
});

describe("migrateGuestDataToApi", () => {
    beforeEach(() => {
        localStorage.clear();
    });

    function createFakeApiRepo() {
        let nextWsId = 100;
        let nextArtifactId = 1000;
        const createWorkspace = vi.fn(async (name: string) => ({
            id: nextWsId++,
            name,
            createdAt: "2026-12-28T00:00:00.000Z",
        }));
        const createArtifact = vi.fn(async (workspaceId: number, payload: Record<string, unknown>) => ({
            id: nextArtifactId++,
            userId: 5,
            workspaceId,
            type: payload.type ?? "TEXT",
            content:
                payload.type === "LINK"
                    ? { url: payload.url }
                    : { text: payload.text },
            x: payload.x ?? 0,
            y: payload.y ?? 0,
            zIndex: 0,
        }));
        const updateArtifact = vi.fn(async (workspaceId: number, id: number, update: Record<string, unknown>) => ({
            id,
            userId: 5,
            workspaceId,
            type: "TEXT",
            content: { text: "" },
            x: 0,
            y: 0,
            zIndex: 0,
            ...update,
        }));

        const repo = {
            getWorkspaces: vi.fn(async () => []),
            createWorkspace,
            updateWorkspace: vi.fn(),
            getWorkspaceArtifacts: vi.fn(async () => []),
            createArtifact,
            updateArtifact,
            deleteArtifact: vi.fn(),
        } as unknown as WorkspaceRepository;

        return { repo, createWorkspace, createArtifact, updateArtifact };
    }

    it("migrates guest workspace, TEXT/LINK cards, and tint, then clears localStorage", async () => {
        const ws = await localWorkspaceRepository.createWorkspace("Ideas");
        const first = await localWorkspaceRepository.createArtifact(ws.id, {
            type: "TEXT",
            text: "buy groceries tomorrow",
            x: 10,
            y: 20,
        });
        await localWorkspaceRepository.updateArtifact(ws.id, first.id, { tint: "sky" });
        await localWorkspaceRepository.createArtifact(ws.id, {
            type: "TEXT",
            text: "milk and eggs",
            x: 30,
            y: 40,
        });
        await localWorkspaceRepository.createArtifact(ws.id, {
            type: "LINK",
            url: "https://example.com",
            x: 50,
            y: 60,
        });

        expect(hasGuestArtifacts()).toBe(true);
        const { repo, createWorkspace, createArtifact, updateArtifact } = createFakeApiRepo();

        const result = await migrateGuestDataToApi(repo);

        expect(result).toEqual({
            migratedArtifacts: 3,
            failedArtifacts: 0,
            primaryWorkspaceId: 100,
        });
        expect(createWorkspace).toHaveBeenCalledWith("Ideas");
        expect(createArtifact).toHaveBeenCalledTimes(3);
        expect(updateArtifact).toHaveBeenCalledWith(100, 1000, { tint: "sky" });
        expect(hasGuestArtifacts()).toBe(false);
        expect(localStorage.getItem("nook_guest_workspaces_v1")).toBeNull();
        expect(localStorage.getItem("nook_guest_artifacts_v1")).toBeNull();
    });

    it("keeps failed cards in localStorage so they can be retried", async () => {
        const ws = await localWorkspaceRepository.createWorkspace("Personal");
        await localWorkspaceRepository.createArtifact(ws.id, { type: "TEXT", text: "Keep me 1" });
        await localWorkspaceRepository.createArtifact(ws.id, { type: "TEXT", text: "Keep me 2" });

        const { repo, createArtifact } = createFakeApiRepo();
        createArtifact.mockRejectedValueOnce(new Error("Network down"));

        const result = await migrateGuestDataToApi(repo);

        expect(result.migratedArtifacts).toBe(1);
        expect(result.failedArtifacts).toBe(1);
        const remaining = await localWorkspaceRepository.getWorkspaceArtifacts(ws.id);
        expect(remaining).toHaveLength(1);
        expect(remaining[0].type === "TEXT" && remaining[0].content.text).toBe("Keep me 1");
    });

    it("deduplicates concurrent migration calls (React StrictMode guard)", async () => {
        const ws = await localWorkspaceRepository.createWorkspace("Personal");
        await localWorkspaceRepository.createArtifact(ws.id, { type: "TEXT", text: "Only once" });

        const { repo, createArtifact } = createFakeApiRepo();
        const [first, second] = await Promise.all([
            migrateGuestDataToApi(repo),
            migrateGuestDataToApi(repo),
        ]);

        expect(first).toEqual(second);
        expect(createArtifact).toHaveBeenCalledTimes(1);
    });
});
