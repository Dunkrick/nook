import { useCallback, useEffect, useRef } from "react";
import { useCanvasCamera } from "../hooks/useCanvasCamera";
import { getArtifactCardSize, getCameraFrame } from "../lib/canvas";
import {
    fromRenderPosition,
    getWorkspaceHome,
    toRenderPosition,
} from "../lib/workspace";
import type { Artifact, Position } from "../types/artifacts";
import type { Workspace } from "../services/workspaces";

const DESKTOP_VIEWPORT_INSETS = {
    paddingTop: 84,
    paddingLeft: 84,
    paddingBottom: 64,
    paddingRight: 64,
};

const MOBILE_VIEWPORT_INSETS = {
    paddingTop: 88,
    paddingLeft: 16,
    paddingBottom: 88,
    paddingRight: 16,
};

function getViewportInsets(width: number) {
    return width <= 760 ? MOBILE_VIEWPORT_INSETS : DESKTOP_VIEWPORT_INSETS;
}

interface Props {
    artifacts: Artifact[];
    workspace: Workspace | null;
    isReady: boolean;
    onAdd?: (position: Position) => void;
}

export default function CanvasController({
    artifacts,
    workspace,
    isReady,
    onAdd,
}: Props) {
    const camera = useCanvasCamera();
    const focusedWorkspaceId = useRef<number | null>(null);

    const frameWorkspace = useCallback(
        (animate = true) => {
            if (!workspace) return;

            const cards = artifacts.map((artifact) => {
                const element = document.querySelector<HTMLElement>(
                    `[data-artifact-id="${artifact.id}"]`,
                );
                const size = element
                    ? { width: element.offsetWidth, height: element.offsetHeight }
                    : getArtifactCardSize(artifact);

                return { x: artifact.x, y: artifact.y, ...size };
            });

            const viewportWidth = window.innerWidth;
            const viewportHeight = window.innerHeight;
            const cameraFrame = getCameraFrame(
                cards,
                { width: viewportWidth, height: viewportHeight },
                {
                    ...getViewportInsets(viewportWidth),
                    workspaceHome: getWorkspaceHome(workspace),
                },
            );

            const renderCenter = toRenderPosition(cameraFrame.center);
            const zoom = cameraFrame.zoom;

            if (!animate) {
                // Start close to home, then settle into it. This makes entering a
                // workspace feel like arriving at a place instead of a camera jump.
                camera.setInitialPosition({
                    x: viewportWidth / 2 - renderCenter.x * zoom + 54,
                    y: viewportHeight / 2 - renderCenter.y * zoom + 36,
                    zoom,
                });

                const frame = window.requestAnimationFrame(() => {
                    camera.centerOn(
                        renderCenter,
                        {
                            width: viewportWidth,
                            height: viewportHeight,
                        },
                        { zoom },
                    );
                });

                return () => window.cancelAnimationFrame(frame);
            }

            camera.centerOn(
                renderCenter,
                {
                    width: viewportWidth,
                    height: viewportHeight,
                },
                { zoom, animate: true },
            );
        },
        [artifacts, camera, workspace],
    );

    const handleAddAtCenter = useCallback(() => {
        if (!onAdd || !workspace) return;
        const viewport = document.querySelector<HTMLElement>(".nook-viewport");
        if (!viewport) {
            onAdd(getWorkspaceHome(workspace));
            return;
        }
        const rect = viewport.getBoundingClientRect();
        const worldPos = camera.screenToWorld(
            { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
            rect,
        );
        onAdd(fromRenderPosition(worldPos));
    }, [camera, onAdd, workspace]);

    useEffect(() => {
        if (!workspace || !isReady || focusedWorkspaceId.current === workspace.id) return;

        focusedWorkspaceId.current = workspace.id;
        const cleanup = frameWorkspace(false);
        return () => {
            if (cleanup) cleanup();
        };
    }, [frameWorkspace, isReady, workspace]);

    useEffect(() => {
        if (!workspace || !isReady) return;

        let resizeTimer: ReturnType<typeof setTimeout> | null = null;
        const handleResize = () => {
            if (resizeTimer) clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                frameWorkspace(true);
            }, 150);
        };

        window.addEventListener("resize", handleResize);
        return () => {
            if (resizeTimer) clearTimeout(resizeTimer);
            window.removeEventListener("resize", handleResize);
        };
    }, [frameWorkspace, isReady, workspace]);

    useEffect(() => {
        if (!workspace || !isReady) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            if ((event.metaKey || event.ctrlKey) && (event.key === "0" || event.code === "Digit0")) {
                const target = event.target as HTMLElement | null;
                if (
                    target &&
                    (target.tagName === "INPUT" ||
                        target.tagName === "TEXTAREA" ||
                        target.isContentEditable)
                ) {
                    return;
                }
                event.preventDefault();
                frameWorkspace(true);
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [frameWorkspace, isReady, workspace]);

    if (!workspace || !isReady) {
        return null;
    }

    return (
        <div className="nook-canvas-actions" role="group" aria-label="Canvas controls">
            <button
                type="button"
                className="nook-canvas-actions__btn"
                onClick={() => frameWorkspace(true)}
            >
                Fit
            </button>
            {onAdd && (
                <button
                    type="button"
                    className="nook-canvas-actions__btn nook-canvas-actions__btn--primary"
                    onClick={handleAddAtCenter}
                >
                    Add
                </button>
            )}
        </div>
    );
}
