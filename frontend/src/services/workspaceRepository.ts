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
