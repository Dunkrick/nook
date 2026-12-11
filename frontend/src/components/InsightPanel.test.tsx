import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import InsightPanel from "./InsightPanel";
import { CameraProvider } from "../context/CameraProvider";
import { askWorkspace } from "../services/workspaces";
import type { Artifact } from "../types/artifacts";

vi.mock("../services/workspaces", () => ({
    askWorkspace: vi.fn(),
}));

const selectedArtifact: Artifact = {
    id: 7,
    userId: 1,
    workspaceId: 3,
    type: "TEXT",
    content: { text: "Launch checklist" },
    x: 0,
    y: 0,
    zIndex: 0,
};

const result = {
    answer: "Staging deploy completed.",
    keyPoints: [{ title: "Deploy", summary: "Staging is live." }],
    evidence: [{ artifactId: 7, reason: "The note records the staging deploy." }],
    unresolvedItems: ["nook/app#12: Add production monitoring"],
};

function renderPanel(
    onClose = vi.fn(),
    onEvidenceClick = vi.fn(),
    onPinToWall?: (text: string) => Promise<void> | void,
    selectedArtifactIds?: number[],
) {
    return render(
        <CameraProvider>
            <InsightPanel
                workspaceId={3}
                selectedCount={1}
                selectedArtifactIds={selectedArtifactIds}
                artifacts={[selectedArtifact]}
                onClose={onClose}
                onEvidenceClick={onEvidenceClick}
                onPinToWall={onPinToWall}
            />
        </CameraProvider>,
    );
}

describe("InsightPanel", () => {
    beforeEach(() => vi.clearAllMocks());

    it("waits for explicit Ask action before calling workspace endpoint", async () => {
        vi.mocked(askWorkspace).mockResolvedValue(result);
        renderPanel();

        fireEvent.change(screen.getByRole("textbox", { name: "Your question" }), {
            target: { value: "What happened with launch?" },
        });
        expect(askWorkspace).not.toHaveBeenCalled();
        fireEvent.click(screen.getAllByRole("button", { name: "Ask" })[1]);

        await waitFor(() => expect(askWorkspace).toHaveBeenCalledWith(3, "What happened with launch?"));
        expect(await screen.findByText("Staging deploy completed.")).toBeInTheDocument();
        expect(screen.getByText("Key points")).toBeInTheDocument();
        expect(screen.getByText("Evidence")).toBeInTheDocument();
        expect(screen.getByText("Unresolved")).toBeInTheDocument();
        expect(screen.getByText("nook/app#12: Add production monitoring")).toBeInTheDocument();
    });

    it("shows request failures and keeps panel closable", async () => {
        vi.mocked(askWorkspace).mockRejectedValue(new Error("Workspace answers are not configured."));
        const onClose = vi.fn();
        renderPanel(onClose);
        fireEvent.change(screen.getByRole("textbox", { name: "Your question" }), {
            target: { value: "Anything unfinished?" },
        });
        fireEvent.click(screen.getAllByRole("button", { name: "Ask" })[1]);

        expect(await screen.findByRole("alert")).toHaveTextContent("Workspace answers are not configured.");
        fireEvent.click(screen.getByRole("button", { name: "Close" }));
        expect(onClose).toHaveBeenCalledOnce();
    });

    it("keeps Ask disabled when there are no selected artifacts", () => {
        render(
            <CameraProvider>
                <InsightPanel workspaceId={3} selectedCount={0} artifacts={[]} onClose={vi.fn()} onEvidenceClick={vi.fn()} />
            </CameraProvider>,
        );
        expect(screen.getAllByRole("button", { name: "Ask" })[1]).toBeDisabled();
    });

    it("pins answer and key points to the wall when requested", async () => {
        vi.mocked(askWorkspace).mockResolvedValue(result);
        const onPinToWall = vi.fn().mockResolvedValue(undefined);
        renderPanel(vi.fn(), vi.fn(), onPinToWall);

        fireEvent.change(screen.getByRole("textbox", { name: "Your question" }), {
            target: { value: "What happened with launch?" },
        });
        fireEvent.click(screen.getAllByRole("button", { name: "Ask" })[1]);

        expect(await screen.findByText("Staging deploy completed.")).toBeInTheDocument();

        const pinButtons = screen.getAllByRole("button", { name: "Pin to wall" });
        expect(pinButtons).toHaveLength(2);

        fireEvent.click(pinButtons[0]);
        await waitFor(() => expect(onPinToWall).toHaveBeenCalledWith("Staging deploy completed."));

        fireEvent.click(pinButtons[1]);
        await waitFor(() => expect(onPinToWall).toHaveBeenCalledWith("Deploy: Staging is live."));

        expect(screen.getAllByRole("button", { name: "Pinned" })).toHaveLength(2);
    });

    it("supports Challenge mode and Selected vs All evidence scope", async () => {
        vi.mocked(askWorkspace).mockResolvedValue(result);
        renderPanel(vi.fn(), vi.fn(), undefined, [7]);

        fireEvent.click(screen.getByRole("button", { name: "Challenge" }));
        fireEvent.change(screen.getByRole("textbox", { name: "Your question" }), {
            target: { value: "What assumptions am I making?" },
        });
        fireEvent.click(screen.getAllByRole("button", { name: "Challenge" })[1]);

        await waitFor(() =>
            expect(askWorkspace).toHaveBeenCalledWith(3, "What assumptions am I making?", {
                mode: "challenge",
                artifactIds: [7],
            }),
        );

        fireEvent.click(screen.getByRole("button", { name: "All" }));
        fireEvent.click(screen.getAllByRole("button", { name: "Challenge" })[1]);

        await waitFor(() =>
            expect(askWorkspace).toHaveBeenLastCalledWith(3, "What assumptions am I making?", {
                mode: "challenge",
            }),
        );
    });

    it("shows sign-in and create-account prompts instead of calling AI in guest mode", () => {
        const onSignIn = vi.fn();
        const onRegister = vi.fn();
        render(
            <CameraProvider>
                <InsightPanel
                    workspaceId={3}
                    selectedCount={1}
                    artifacts={[selectedArtifact]}
                    isGuest
                    onSignIn={onSignIn}
                    onRegister={onRegister}
                    onClose={vi.fn()}
                    onEvidenceClick={vi.fn()}
                />
            </CameraProvider>,
        );

        expect(screen.getByRole("region", { name: "Sign in required" })).toBeInTheDocument();
        expect(screen.queryByRole("textbox", { name: "Your question" })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Create Nook" }));
        fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
        expect(onRegister).toHaveBeenCalledOnce();
        expect(onSignIn).toHaveBeenCalledOnce();
    });
});
