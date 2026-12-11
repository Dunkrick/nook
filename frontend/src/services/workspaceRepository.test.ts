import { beforeEach, describe, expect, it } from "vitest";
import { localWorkspaceRepository } from "./workspaceRepository";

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
