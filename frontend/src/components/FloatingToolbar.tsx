import WorkspaceSwitcher from "./WorkspaceSwitcher";
import type { Workspace } from "../services/workspaces";

interface FloatingToolbarProps {
    userName: string;
    isGuest?: boolean;
    activeWorkspace: Workspace | null;
    workspaces: Workspace[];

    onWorkspaceChange: (workspace: Workspace) => void;
    onCreateWorkspace: (name: string) => Promise<void>;
    onRenameWorkspace?: (workspaceId: number, name: string) => Promise<void>;
    onSignIn?: () => void;
    onLogout: () => void;
}

export default function FloatingToolbar({
    userName,
    isGuest,
    activeWorkspace,
    workspaces,
    onWorkspaceChange,
    onCreateWorkspace,
    onRenameWorkspace,
    onSignIn,
    onLogout,
}: FloatingToolbarProps) {
    return (
        <header className="nook-toolbar">
            <div className="nook-toolbar__brand">
                Nook
            </div>

            <WorkspaceSwitcher
                workspaces={workspaces}
                activeWorkspace={activeWorkspace}
                onChange={onWorkspaceChange}
                onCreate={onCreateWorkspace}
                onRename={onRenameWorkspace}
            />

            <div
                className="nook-toolbar__divider"
                aria-hidden="true"
            />

            <div className="nook-toolbar__account">
                {isGuest ? "Saved only on this device" : userName}
            </div>

            {isGuest && onSignIn ? (
                <button
                    type="button"
                    className="nook-button nook-toolbar__button"
                    onClick={onSignIn}
                >
                    Sign up to save
                </button>
            ) : (
                <button
                    type="button"
                    className="nook-button nook-button--quiet nook-toolbar__button"
                    onClick={onLogout}
                >
                    Logout
                </button>
            )}
        </header>
    );
}