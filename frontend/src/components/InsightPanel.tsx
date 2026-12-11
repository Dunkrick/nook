import { useState, type FormEvent } from "react";
import { askWorkspace, type AskMode, type AskWorkspaceResponse } from "../services/workspaces";
import type { Artifact } from "../types/artifacts";
import { useCanvasCamera } from "../hooks/useCanvasCamera";
import { toRenderPosition } from "../lib/workspace";

interface InsightPanelProps {
    workspaceId: number;
    selectedCount: number;
    selectedArtifactIds?: number[];
    artifacts: Artifact[];
    isGuest?: boolean;
    onSignIn?: () => void;
    onRegister?: () => void;
    onClose: () => void;
    onEvidenceClick: (artifactId: number) => void;
    onPinToWall?: (text: string) => Promise<void> | void;
}

export default function InsightPanel({
    workspaceId,
    selectedCount,
    selectedArtifactIds,
    artifacts,
    isGuest,
    onSignIn,
    onRegister,
    onClose,
    onEvidenceClick,
    onPinToWall,
}: InsightPanelProps) {
    const camera = useCanvasCamera();
    const [question, setQuestion] = useState("");
    const [mode, setMode] = useState<AskMode>("ask");
    const [scope, setScope] = useState<"selected" | "workspace">("selected");
    const [answer, setAnswer] = useState<AskWorkspaceResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [pinnedKeys, setPinnedKeys] = useState<Set<string>>(() => new Set());
    const [pinningKey, setPinningKey] = useState<string | null>(null);

    const hasScopedIds = Boolean(selectedArtifactIds && selectedArtifactIds.length > 0);
    const scopedArtifactIds = hasScopedIds && scope === "selected" ? selectedArtifactIds : undefined;

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const trimmedQuestion = question.trim();
        if (!trimmedQuestion || selectedCount === 0 || isLoading) return;

        setIsLoading(true);
        setError(null);
        setAnswer(null);
        setPinnedKeys(new Set());
        try {
            const options =
                mode === "challenge" || scopedArtifactIds
                    ? { mode, ...(scopedArtifactIds ? { artifactIds: scopedArtifactIds } : {}) }
                    : undefined;
            setAnswer(
                options
                    ? await askWorkspace(workspaceId, trimmedQuestion, options)
                    : await askWorkspace(workspaceId, trimmedQuestion)
            );
        } catch (requestError) {
            setError(requestError instanceof Error ? requestError.message : "Could not get an answer. Try again.");
        } finally {
            setIsLoading(false);
        }
    }

    async function handlePin(key: string, text: string) {
        if (!onPinToWall || pinnedKeys.has(key) || pinningKey !== null) return;
        setPinningKey(key);
        try {
            await onPinToWall(text);
            setPinnedKeys((current) => new Set(current).add(key));
        } catch {
            // Save error is surfaced by parent
        } finally {
            setPinningKey(null);
        }
    }

    function goToEvidence(artifactId: number) {
        const artifact = artifacts.find((item) => item.id === artifactId);
        if (!artifact) return;

        camera.centerOn(
            toRenderPosition({ x: artifact.x, y: artifact.y }),
            { width: window.innerWidth, height: window.innerHeight },
        );
        onEvidenceClick(artifactId);
    }

    return (
        <aside className="nook-insight-panel" aria-label="Ask your workspace">
            <header className="nook-insight-panel__header">
                <div>
                    <span className="nook-insight-panel__eyebrow">Workspace question</span>
                    <h2>Ask your workspace</h2>
                </div>
                <button type="button" className="nook-button nook-button--quiet" onClick={onClose}>
                    Close
                </button>
            </header>

            {isGuest ? (
                <div className="nook-ask-auth-gate" role="region" aria-label="Sign in required">
                    <p>
                        Sign in or create a free Nook to ask AI about your thoughts and save your workspace.
                    </p>
                    <div className="nook-ask-auth-gate__actions">
                        {onRegister && (
                            <button type="button" className="nook-button" onClick={onRegister}>
                                Create Nook
                            </button>
                        )}
                        {onSignIn && (
                            <button type="button" className="nook-button nook-button--quiet" onClick={onSignIn}>
                                Sign in
                            </button>
                        )}
                    </div>
                </div>
            ) : (
                <>
                    <p className="nook-insight-panel__working-hint">
                        {scope === "selected" && hasScopedIds
                            ? `Using ${selectedCount} selected artifact${selectedCount === 1 ? "" : "s"}.`
                            : "Searching the whole workspace."}
                    </p>

            <div className="nook-ask-controls">
                <div className="nook-ask-toggle" role="group" aria-label="Thinking mode">
                    <button
                        type="button"
                        aria-pressed={mode === "ask"}
                        onClick={() => setMode("ask")}
                    >
                        Ask
                    </button>
                    <button
                        type="button"
                        aria-pressed={mode === "challenge"}
                        onClick={() => setMode("challenge")}
                    >
                        Challenge
                    </button>
                </div>
                {hasScopedIds && (
                    <div className="nook-ask-toggle" role="group" aria-label="Evidence scope">
                        <button
                            type="button"
                            aria-pressed={scope === "selected"}
                            onClick={() => setScope("selected")}
                        >
                            Selected
                        </button>
                        <button
                            type="button"
                            aria-pressed={scope === "workspace"}
                            onClick={() => setScope("workspace")}
                        >
                            All
                        </button>
                    </div>
                )}
            </div>

            <form className="nook-ask-form" onSubmit={handleSubmit}>
                <label htmlFor="nook-ask-question">Your question</label>
                <textarea
                    id="nook-ask-question"
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    maxLength={300}
                    rows={3}
                    placeholder={
                        mode === "challenge"
                            ? "What assumptions or blind spots am I missing?"
                            : "What did I decide about the launch?"
                    }
                    required
                />
                <button type="submit" className="nook-button" disabled={!question.trim() || isLoading || selectedCount === 0}>
                    {isLoading ? "Thinking…" : mode === "challenge" ? "Challenge" : "Ask"}
                </button>
            </form>

            {isLoading && <p role="status" className="nook-ask-status">Searching workspace evidence…</p>}
            {error && <p role="alert" className="nook-ask-error">{error}</p>}
            {!isLoading && !error && !answer && (
                <p className="nook-ask-status">Ask a question to see an answer and its evidence.</p>
            )}
            {!isGuest && answer && (
                <div className="nook-ask-result" aria-live="polite">
                    <section>
                        <div className="nook-ask-section-header">
                            <h3>Answer</h3>
                            {onPinToWall && (
                                <button
                                    type="button"
                                    className="nook-ask-pin"
                                    disabled={pinnedKeys.has("answer") || pinningKey !== null}
                                    onClick={() => handlePin("answer", answer.answer)}
                                >
                                    {pinnedKeys.has("answer") ? "Pinned" : pinningKey === "answer" ? "Pinning…" : "Pin to wall"}
                                </button>
                            )}
                        </div>
                        <p>{answer.answer}</p>
                    </section>
                    {answer.keyPoints.length > 0 && (
                        <section>
                            <h3>Key points</h3>
                            <ul>{answer.keyPoints.map((point, index) => {
                                const key = `keyPoint-${index}`;
                                return (
                                    <li key={`${point.title}-${index}`} className="nook-ask-keypoint">
                                        <span><strong>{point.title}</strong>: {point.summary}</span>
                                        {onPinToWall && (
                                            <button
                                                type="button"
                                                className="nook-ask-pin"
                                                disabled={pinnedKeys.has(key) || pinningKey !== null}
                                                onClick={() => handlePin(key, `${point.title}: ${point.summary}`)}
                                            >
                                                {pinnedKeys.has(key) ? "Pinned" : pinningKey === key ? "Pinning…" : "Pin to wall"}
                                            </button>
                                        )}
                                    </li>
                                );
                            })}</ul>
                        </section>
                    )}
                    {answer.evidence.length > 0 && (
                        <section>
                            <h3>Evidence</h3>
                            <ul>{answer.evidence.map((item) => {
                                const artifact = artifacts.find((candidate) => candidate.id === item.artifactId);
                                return (
                                    <li key={item.artifactId}>
                                        <button type="button" className="nook-ask-evidence" onClick={() => goToEvidence(item.artifactId)} disabled={!artifact}>
                                            Artifact {item.artifactId}
                                        </button>
                                        <span>{item.reason}</span>
                                    </li>
                                );
                            })}</ul>
                        </section>
                    )}
                    {answer.unresolvedItems.length > 0 && (
                        <section>
                            <h3>Unresolved</h3>
                            <ul>{answer.unresolvedItems.map((item) => <li key={item}>{item}</li>)}</ul>
                        </section>
                    )}
                </div>
            )}
                </>
            )}
        </aside>
    );
}
