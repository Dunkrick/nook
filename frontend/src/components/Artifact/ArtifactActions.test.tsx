import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ArtifactActions from "./ArtifactActions";

describe("ArtifactActions", () => {
    it("calls onBranch when Branch thought is clicked", () => {
        const onBranch = vi.fn();
        const onDelete = vi.fn();
        const onParentClick = vi.fn();

        render(
            <div onClick={onParentClick}>
                <ArtifactActions onBranch={onBranch} onDelete={onDelete} />
            </div>,
        );

        fireEvent.click(screen.getByRole("button", { name: "Branch thought" }));

        expect(onBranch).toHaveBeenCalledOnce();
        expect(onDelete).not.toHaveBeenCalled();
        expect(onParentClick).not.toHaveBeenCalled();
    });

    it("omits Branch thought when onBranch is not provided", () => {
        render(<ArtifactActions onDelete={vi.fn()} />);
        expect(screen.queryByRole("button", { name: "Branch thought" })).not.toBeInTheDocument();
    });
});
