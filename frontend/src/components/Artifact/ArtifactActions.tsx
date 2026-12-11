interface ArtifactActionsProps {
    onEdit?: () => void;
    onBranch?: () => void;
    onDelete: () => void;
}

export default function ArtifactActions({
    onEdit,
    onBranch,
    onDelete,
}: ArtifactActionsProps) {
    return (
        <div
            className="nook-artifact__actions"
            onClick={(e) => e.stopPropagation()}
        >
            {onBranch && (
                <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                        e.stopPropagation();
                        onBranch();
                    }}
                    className="nook-artifact__action"
                    aria-label="Branch thought"
                    title="Branch thought"
                >
                    ↳
                </button>
            )}

            {onEdit && (
                <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                        e.stopPropagation();
                        onEdit();
                    }}
                    className="nook-artifact__action"
                    aria-label="Edit thought"
                    title="Edit"
                >
                    ✎
                </button>
            )}

            <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                    e.stopPropagation();
                    onDelete();
                }}
                className="nook-artifact__action nook-artifact__action--danger"
                aria-label="Delete thought"
                title="Delete"
            >
                ×
            </button>
        </div>
    );
}