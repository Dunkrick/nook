import { useEffect, useState } from "react";
import SelectionToolbar from "../components/SelectionToolbar"
import {
    apiWorkspaceRepository,
    hasGuestArtifacts,
    localWorkspaceRepository,
    migrateGuestDataToApi,
} from "../services/workspaceRepository";
import type { Artifact, ArtifactUpdate, DraftArtifact, Position, TextArtifact, LinkArtifact, PolaroidArtifact } from "../types/artifacts";
import { markPhotoAsNew } from "../lib/developingPhotos";
import Wall from "../components/Wall"
import InsightPanel from "../components/InsightPanel";
import ColorDashboard from "../components/ColorDashboard";
import WorkspaceShell from "../components/WorkspaceShell";
import FloatingToolbar from "../components/FloatingToolbar";
import { isAuthenticated, logout } from "../services/auth";
import Viewport from "../components/Viewport";
import World from "../components/World";
import type { Workspace } from "../services/workspaces";
import { useNavigate } from "react-router-dom";
import { getActiveWorkspaceId, setActiveWorkspaceId, getUser } from "../lib/storage";
import { CameraProvider } from "../context/CameraProvider";
import CanvasController from "../components/CanvasController";
import { getWorkspaceHome } from "../lib/workspace";
import FirstWorkspace from "../components/FirstWorkspace";

/**
 * Applies an update to local state. A caption lives inside `content`, so it
 * is merged there instead of landing on the artifact itself.
 */
function applyArtifactUpdate(
    artifact: Artifact,
    update: ArtifactUpdate
): Artifact {
    if (update.caption === undefined || artifact.type !== "POLAROID") {
        return { ...artifact, ...update };
    }

    const content: PolaroidArtifact["content"] = {
        ...artifact.content,
    };

    if (update.caption) {
        content.caption = update.caption;
    } else {
        delete content.caption;
    }

    return { ...artifact, ...update, content };
}

export default function Home() {
    const navigate = useNavigate();
    const user = getUser();
    const isGuest = !isAuthenticated();
    const repo = isGuest ? localWorkspaceRepository : apiWorkspaceRepository;
    const [artifacts, setArtifacts] = useState<Artifact[]>([]);
    const [draftArtifact, setDraftArtifact] = useState<DraftArtifact | null>(null);
    const [selectedArtifactIds, setSelectedArtifactIds] = useState<number[]>([]);
    const [defaultTint, setDefaultTint] = useState<string | null>(null);
    const [activeWorkspace, setActiveWorkspace] = useState<Workspace | null>(null);
    const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
    const [isInsightOpen, setIsInsightOpen] = useState(false);
    const [creationPosition, setCreationPosition] = useState<Position | null>(null);
    const [isWorkspaceReady, setIsWorkspaceReady] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [editingArtifactId, setEditingArtifactId] = useState<number | null>(null);

    async function handleCreateWorkspace(name: string) {
        const workspace = await repo.createWorkspace(name);

        setWorkspaces((current) => [...current, workspace]);
        setActiveWorkspace(workspace);
        setActiveWorkspaceId(workspace.id);

        setArtifacts([]);
        setSelectedArtifactIds([]);
        setDraftArtifact(null);
        setCreationPosition(null);
        setIsWorkspaceReady(true);
    }

    async function handleRenameWorkspace(workspaceId: number, name: string) {
        try {
            const updated = await repo.updateWorkspace(workspaceId, name);
            setWorkspaces((current) =>
                current.map((w) => (w.id === workspaceId ? { ...w, name: updated.name } : w))
            );
            if (activeWorkspace?.id === workspaceId) {
                setActiveWorkspace((current) => (current ? { ...current, name: updated.name } : null));
            }
        } catch (error) {
            setSaveError("Couldn't update workspace. Please try again.");
            setTimeout(() => {
                setSaveError(null);
            }, 3000);
            throw error;
        }
    }

    function handleCreateDraft(position: Position) {
        setCreationPosition(position);
    }

    function handleBranchArtifact(artifact: Artifact) {
        setCreationPosition(null);
        setEditingArtifactId(null);

        const offset =
            artifacts.filter(
                (a) => a.x >= artifact.x + 260 && a.x <= artifact.x + 340
            ).length * 32;

        setDraftArtifact({
            type: "TEXT",
            text: "",
            x: artifact.x + 280,
            y: artifact.y + offset,
        });
    }

    function handleEditingArtifactChange(
        artifactId: number | null
    ) {
        setEditingArtifactId(artifactId);
    }

    function handleSelectArtifactType(type: "TEXT" | "LINK" | "POLAROID") {
        if (!creationPosition) return;

        if (type === "TEXT") {
            setDraftArtifact({
                type: "TEXT",
                text: "",
                x: creationPosition.x,
                y: creationPosition.y,
            });
        }

        if (type === "LINK") {
            setDraftArtifact({
                type: "LINK",
                url: "",
                x: creationPosition.x,
                y: creationPosition.y,
            });
        }

        if (type === "POLAROID") {
            setDraftArtifact({
                type: "POLAROID",
                imageKey: "",
                x: creationPosition.x,
                y: creationPosition.y,
            });
        }

        setCreationPosition(null);
    }
    
    function handleCancelCreation() {
        setCreationPosition(null);
    }

    async function persistTextArtifact(text: string, position: Position) {
        if (!activeWorkspace) return;
        setSaveError(null);

        const optimisticArtifact: TextArtifact = {
            id: -Date.now(),
            userId: 0,
            workspaceId: activeWorkspace.id,
            type: "TEXT",
            content: { text },
            tint: defaultTint,
            x: position.x,
            y: position.y,
            zIndex: 0,
        };

        setArtifacts((current) => [...current, optimisticArtifact]);

        try {
            const savedArtifact = await repo.createArtifact(activeWorkspace.id, {
                type: "TEXT",
                text,
                x: position.x,
                y: position.y,
            });

            let finalArtifact = savedArtifact;
            if (defaultTint) {
                try {
                    finalArtifact = await repo.updateArtifact(
                        activeWorkspace.id,
                        savedArtifact.id,
                        { tint: defaultTint }
                    );
                } catch {
                    // Fall back to savedArtifact if tint update fails
                }
            }

            setArtifacts((current) =>
                current.map((artifact) =>
                    artifact.id === optimisticArtifact.id
                        ? finalArtifact
                        : artifact
                )
            );
        } catch (error) {
            setArtifacts((current) =>
                current.filter(
                    (artifact) => artifact.id !== optimisticArtifact.id
                )
            );
            setSaveError("Couldn't save that. Please try again.");
            setTimeout(() => {
                setSaveError(null);
            }, 3000);
            console.error(error);
            throw error;
        }
    }

    async function handlePinInsightToWall(text: string) {
        if (!activeWorkspace) return;
        const trimmed = text.trim();
        if (!trimmed) return;

        const selected = artifacts.filter((a) =>
            selectedArtifactIds.includes(a.id)
        );
        const anchor =
            selected.length > 0
                ? selected.reduce(
                      (rightmost, item) =>
                          item.x > rightmost.x ? item : rightmost,
                      selected[0]
                  )
                : getWorkspaceHome(activeWorkspace);

        const offset =
            artifacts.filter(
                (a) => a.x >= anchor.x + 260 && a.x <= anchor.x + 340
            ).length * 32;
        await persistTextArtifact(trimmed, {
            x: anchor.x + 280,
            y: anchor.y + offset,
        });
    }

    async function handleCommitDraftText(text: string) {
        if (
            !draftArtifact ||
            !activeWorkspace ||
            draftArtifact.type !== "TEXT"
        ) {
            return;
        }

        const position = { x: draftArtifact.x, y: draftArtifact.y };
        setDraftArtifact(null);

        try {
            await persistTextArtifact(text, position);
        } catch {
            // Error state already surfaced by persistTextArtifact
        }
    }

    async function handleCommitDraftLink(url: string) {
        if (
            !draftArtifact ||
            !activeWorkspace ||
            draftArtifact.type !== "LINK"
        ) {
            return;
        }
        setSaveError(null);

        const optimisticArtifact: LinkArtifact = {
            id: -Date.now(),
            userId: 0,
            workspaceId: activeWorkspace.id,
            type: "LINK",
            content: {
                url,
            },
            tint: defaultTint,
            x: draftArtifact.x,
            y: draftArtifact.y,
            zIndex: 0,
        };

        setArtifacts((current) => [
            ...current,
            optimisticArtifact,
        ]);

        setDraftArtifact(null);

        try {
            const savedArtifact = await repo.createArtifact(
                activeWorkspace.id,
                {
                    type: "LINK",
                    url,
                    x: draftArtifact.x,
                    y: draftArtifact.y,
                }
            );

            let finalArtifact = savedArtifact;
            if (defaultTint) {
                try {
                    finalArtifact = await repo.updateArtifact(
                        activeWorkspace.id,
                        savedArtifact.id,
                        { tint: defaultTint }
                    );
                } catch {
                    // Fall back to savedArtifact if tint update fails
                }
            }

            setArtifacts((current) =>
                current.map((artifact) =>
                    artifact.id === optimisticArtifact.id
                        ? finalArtifact
                        : artifact
                )
            );
        } catch (error) {
            setArtifacts((current) =>
                current.filter(
                    (artifact) =>
                        artifact.id !== optimisticArtifact.id
                )
            );
            setSaveError("Couldn't save that. Please try again.");
            setTimeout(() => {
                setSaveError(null);
            }, 3000);
            console.error(error);
        }
    }

    async function handleCommitDraftPolaroid(imageKey: string, caption?: string) {
    if (
        !draftArtifact ||
        !activeWorkspace ||
        draftArtifact.type !== "POLAROID"
    ) {
        return;
    }

    setSaveError(null);

    const trimmedCaption = caption?.trim();
    const content: PolaroidArtifact["content"] = {
        imageKey,
    };
    if (trimmedCaption) {
        content.caption = trimmedCaption;
    }

    const optimisticArtifact: PolaroidArtifact = {
        id: -Date.now(),
        userId: 0,
        workspaceId: activeWorkspace.id,
        type: "POLAROID",
        content,
        tint: defaultTint,
        x: draftArtifact.x,
        y: draftArtifact.y,
        zIndex: 0,
    };

    setArtifacts((current) => [
        ...current,
        optimisticArtifact,
    ]);

    setDraftArtifact(null);

    try {
        const savedArtifact = await repo.createArtifact(
            activeWorkspace.id,
            {
                type: "POLAROID",
                imageKey,
                caption: trimmedCaption,
                x: draftArtifact.x,
                y: draftArtifact.y,
            }
        );

        // Only a photo uploaded in this session develops its image.
        markPhotoAsNew(savedArtifact.id);

        let finalArtifact = savedArtifact;
        if (defaultTint) {
            try {
                finalArtifact = await repo.updateArtifact(
                    activeWorkspace.id,
                    savedArtifact.id,
                    { tint: defaultTint }
                );
            } catch {
                // Fall back to savedArtifact if tint update fails
            }
        }

        setArtifacts((current) =>
            current.map((artifact) =>
                artifact.id === optimisticArtifact.id
                    ? finalArtifact
                    : artifact
            )
        );
    } catch (error) {
        setArtifacts((current) =>
            current.filter(
                (artifact) =>
                    artifact.id !== optimisticArtifact.id
            )
        );

        setSaveError("Couldn't save that. Please try again.");

        setTimeout(() => {
            setSaveError(null);
        }, 3000);

        console.error(error);
    }
}

    function handleCancelDraft() {
    setDraftArtifact(null);
    }
    
    useEffect(() => {
        let cancelled = false;

        async function initialize() {
            try {
                let preferredWorkspaceId = getActiveWorkspaceId();

                if (!isGuest && hasGuestArtifacts()) {
                    const migration = await migrateGuestDataToApi(repo);
                    if (cancelled) return;
                    if (migration.primaryWorkspaceId !== null) {
                        preferredWorkspaceId = migration.primaryWorkspaceId;
                        setActiveWorkspaceId(migration.primaryWorkspaceId);
                    }
                    if (migration.failedArtifacts > 0) {
                        setSaveError("Some guest cards could not be saved yet. Reload to try again.");
                    }
                }

                const fetchedWorkspaces = await repo.getWorkspaces();
                if (cancelled) return;

                setWorkspaces(fetchedWorkspaces);
                if (fetchedWorkspaces.length === 0) {
                    setArtifacts([]);
                    setIsWorkspaceReady(true);
                    return;
                }

                const workspace =
                    fetchedWorkspaces.find((item) => item.id === preferredWorkspaceId) ??
                    fetchedWorkspaces[0];

                const fetchedArtifacts = await repo.getWorkspaceArtifacts(workspace.id);
                if (cancelled) return;

                setActiveWorkspace(workspace);
                setActiveWorkspaceId(workspace.id);
                setArtifacts(fetchedArtifacts);
                setIsWorkspaceReady(true);
            } catch (error) {
                if (cancelled) return;
                console.error(error);
                setLoadError("Couldn't load your workspace. Check your connection and try again.");
                setIsWorkspaceReady(true);
            }
        }

        void initialize();
        return () => {
            cancelled = true;
        };
    }, [isGuest, repo, loadAttempt]);

    useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
        if (e.key === "Escape") {
            if (draftArtifact) {
                setDraftArtifact(null);
                return;
            }

            if (creationPosition) {
                setCreationPosition(null);
                return;
            }

            if (isInsightOpen) {
                setIsInsightOpen(false);
                return;
            }

            if (selectedArtifactIds.length > 0) {
                e.preventDefault();
                setSelectedArtifactIds([]);
            }

            return;
        }
        if (
            e.key !== "Enter" ||
            selectedArtifactIds.length === 0 ||
            isInsightOpen
        ) {
            return;
        }

        const target = e.target;
        if (
            target instanceof HTMLElement &&
            target.closest(
                'input, textarea, select, button, a, [role="button"], [role="textbox"], [contenteditable]:not([contenteditable="false"])'
            )
        ) {
            return;
        }

        e.preventDefault();
        setIsInsightOpen(true);
        }

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [draftArtifact,creationPosition,isInsightOpen,selectedArtifactIds.length,]);

async function handleWorkspaceChange(workspace: Workspace) {
    setIsWorkspaceReady(false);
    setSaveError(null);

    try {
        const fetchedArtifacts = await repo.getWorkspaceArtifacts(workspace.id);

        setActiveWorkspace(workspace);
        setActiveWorkspaceId(workspace.id);

        setSelectedArtifactIds([]);
        setEditingArtifactId(null);
        setDraftArtifact(null);
        setCreationPosition(null);

        setArtifacts(fetchedArtifacts);
    } catch (error) {
        console.error(error);
        setSaveError("Couldn't open that workspace. Try again.");
        setTimeout(() => {
            setSaveError(null);
        }, 3000);
    } finally {
        setIsWorkspaceReady(true);
    }
}

async function handleUpdateArtifact(
    id: number,
    update: ArtifactUpdate
) {
    if (!activeWorkspace) return;

    const artifact = artifacts.find(
        (artifact) => artifact.id === id
    );

    if (!artifact) return;

    const previousArtifacts = artifacts;

    setArtifacts((current) =>
        current.map((artifact) =>
            artifact.id === id
                ? applyArtifactUpdate(artifact, update)
                : artifact
        )
    );

    // Optimistic-only artifact; it has not received a database ID yet.
    if (id < 0) return;

    try {
        const updated = await repo.updateArtifact(
            activeWorkspace.id,
            id,
            update
        );

        setArtifacts((current) =>
            current.map((artifact) =>
                artifact.id === id ? updated : artifact
            )
        );
    } catch (error) {
        setArtifacts(previousArtifacts);
        console.error(error);
    }

    console.log("UPDATE ARTIFACT", {
        activeWorkspaceId: activeWorkspace?.id,
        artifactId: id,
        artifact: artifacts.find((artifact) => artifact.id === id),
    });
}

async function handleDeleteArtifact(id: number) {
    if (!activeWorkspace) return;
    setSaveError(null);

    try {
        // Call the repository to delete
        await repo.deleteArtifact(activeWorkspace.id, id);

        // Filter it out of our local React state and clear stale selection/edit state
        setArtifacts((currentArtifacts) =>
            currentArtifacts.filter((artifact) => artifact.id !== id)
        );
        setSelectedArtifactIds((current) =>
            current.filter((selectedId) => selectedId !== id)
        );
        setEditingArtifactId((current) => (current === id ? null : current));
    } catch (error) {
        console.error(error);
        setSaveError("Couldn't delete that. Please try again.");
        setTimeout(() => {
            setSaveError(null);
        }, 3000);
    }
}

function toggleArtifactSelection(artifactId: number) {
    setSelectedArtifactIds((current) => {
        const isSelected = current.includes(artifactId);

        if (isSelected) {
            return current.filter((id) => id !== artifactId);
        }

        return [...current, artifactId];
    });
}

function handleClearSelection(){
    setSelectedArtifactIds([]);
}

function handleFindInsight() {
    if (selectedArtifactIds.length === 0) return;
    setIsInsightOpen(true);
}

function handleCloseInsight(){
    setIsInsightOpen(false);
}

function handleEvidenceClick(artifactId: number) {
    setSelectedArtifactIds([artifactId]);
    setIsInsightOpen(false);
}

    const targetArtifactIds =
        selectedArtifactIds.length > 0
            ? selectedArtifactIds
            : editingArtifactId !== null
                ? [editingArtifactId]
                : [];

    const targetArtifacts = artifacts.filter((artifact) =>
        targetArtifactIds.includes(artifact.id)
    );

    const resolvedCurrentTint =
        targetArtifacts.length === 0
            ? defaultTint
            : targetArtifacts.every(
                  (a) => (a.tint ?? null) === (targetArtifacts[0].tint ?? null)
              )
                ? (targetArtifacts[0].tint ?? null)
                : undefined;

    async function handleBatchTint(tint: string | null) {
        if (targetArtifactIds.length === 0) {
            setDefaultTint(tint);
            return;
        }

        if (!activeWorkspace) return;

        const targetSet = new Set(targetArtifactIds);
        const previousArtifacts = artifacts;

        setArtifacts((current) =>
            current.map((artifact) =>
                targetSet.has(artifact.id)
                    ? { ...artifact, tint }
                    : artifact
            )
        );

        try {
            await Promise.all(
                targetArtifactIds.map(async (id) => {
                    if (id < 0) return;
                    const updated = await repo.updateArtifact(
                        activeWorkspace.id,
                        id,
                        { tint }
                    );
                    setArtifacts((current) =>
                        current.map((a) => (a.id === id ? updated : a))
                    );
                })
            );
        } catch (error) {
            setArtifacts(previousArtifacts);
            setSaveError("Couldn't save that. Please try again.");
            setTimeout(() => {
                setSaveError(null);
            }, 3000);
            console.error(error);
        }
    }

    return (
        <CameraProvider>
            <CanvasController
                artifacts={artifacts}
                workspace={activeWorkspace}
                isReady={isWorkspaceReady}
            />
        <WorkspaceShell>
            <FloatingToolbar
                userName={user?.name ?? "there"}
                isGuest={isGuest}
                activeWorkspace={activeWorkspace}
                workspaces={workspaces}
                onWorkspaceChange={handleWorkspaceChange}
                onCreateWorkspace={handleCreateWorkspace}
                onRenameWorkspace={handleRenameWorkspace}
                onSignIn={() => navigate("/register")}
                onLogout={() => {
                    logout();
                    navigate("/login");
                }}
            />
            {activeWorkspace && (
                <ColorDashboard
                    selectedCount={targetArtifactIds.length}
                    currentTint={resolvedCurrentTint}
                    onSelectTint={handleBatchTint}
                />
            )}
            {!activeWorkspace ? (
                loadError ? (
                    <section className="nook-first-workspace" role="alert">
                        <div className="nook-first-workspace__card">
                            <h1>Couldn't load your workspace</h1>
                            <p>{loadError}</p>
                            <button
                                type="button"
                                className="nook-button"
                                onClick={() => {
                                    setLoadError(null);
                                    setIsWorkspaceReady(false);
                                    setLoadAttempt((attempt) => attempt + 1);
                                }}
                            >
                                Try again
                            </button>
                        </div>
                    </section>
                ) : (
                    <FirstWorkspace
                        userName={user?.name ?? "there"}
                        isGuest={isGuest}
                        onSignIn={() => navigate("/login")}
                        onCreate={handleCreateWorkspace}
                    />
                )
            ) : (
                <>
                    <Viewport>
                        <World>
                            <Wall
                                artifacts={artifacts}
                                draftArtifact={draftArtifact}
                                createPosition={creationPosition}

                                onUpdate={handleUpdateArtifact}
                                onDelete={handleDeleteArtifact}
                                onCreate={handleCreateDraft}
                                onBranch={handleBranchArtifact}

                                onSelectArtifactType={handleSelectArtifactType}
                                onCancelCreation={handleCancelCreation}

                                onCommitDraftText={handleCommitDraftText}
                                onCommitDraftLink={handleCommitDraftLink}
                                onCommitDraftPolaroid={handleCommitDraftPolaroid}
                                onCancelDraft={handleCancelDraft}

                                selectedArtifactIds={selectedArtifactIds}
                                onToggleArtifactSelection={toggleArtifactSelection}
                                onClearSelection={handleClearSelection}

                                editingArtifactId={editingArtifactId}
                                onEditingArtifactChange={handleEditingArtifactChange}

                                homePosition={getWorkspaceHome(activeWorkspace)}
                            />
                        </World>
                    </Viewport>
                </>
            )}
            {selectedArtifactIds.length > 0 && (
                <SelectionToolbar
                    selectedCount={selectedArtifactIds.length}
                    onFindInsight={handleFindInsight}
                    onClearSelection={handleClearSelection}
                />
            )}
            {isInsightOpen && activeWorkspace && selectedArtifactIds.length > 0 && (
                <InsightPanel
                    selectedCount={selectedArtifactIds.length}
                    selectedArtifactIds={selectedArtifactIds}
                    workspaceId={activeWorkspace.id}
                    artifacts={artifacts}
                    isGuest={isGuest}
                    onSignIn={() => navigate("/login")}
                    onRegister={() => navigate("/register")}
                    onClose={handleCloseInsight}
                    onEvidenceClick={handleEvidenceClick}
                    onPinToWall={handlePinInsightToWall}
                />
            )}
            {saveError && (
                <div
                    className="nook-save-error"
                    role="alert"
                >
                    {saveError}
                </div>
            )}
        </WorkspaceShell>
        </CameraProvider>
    );
};
