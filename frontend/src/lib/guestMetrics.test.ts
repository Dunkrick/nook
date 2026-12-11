import { beforeEach, describe, expect, it } from "vitest";
import { getGuestMetrics, trackGuestEvent } from "./guestMetrics";

describe("guestMetrics", () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it("tracks guest wall opened, first card added, and guest to registered conversion", () => {
        trackGuestEvent("guest_wall_opened");
        trackGuestEvent("guest_first_card_added");
        trackGuestEvent("guest_to_registered");

        expect(getGuestMetrics()).toEqual({
            guest_wall_opened: 1,
            guest_first_card_added: 1,
            guest_to_registered: 1,
        });
    });

    it("does not count registration as guest conversion without a prior guest wall visit", () => {
        trackGuestEvent("guest_to_registered");
        expect(getGuestMetrics().guest_to_registered).toBe(0);
    });
});
