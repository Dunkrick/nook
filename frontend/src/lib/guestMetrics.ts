export type GuestMetricEvent =
    | "guest_wall_opened"
    | "guest_first_card_added"
    | "guest_to_registered";

const GUEST_METRICS_KEY = "nook_guest_metrics_v1";
const GUEST_SESSION_FLAG = "nook_guest_active_v1";

type GuestMetrics = Record<GuestMetricEvent, number>;

const EMPTY_METRICS: GuestMetrics = {
    guest_wall_opened: 0,
    guest_first_card_added: 0,
    guest_to_registered: 0,
};

export function getGuestMetrics(): GuestMetrics {
    try {
        const raw = localStorage.getItem(GUEST_METRICS_KEY);
        return raw ? { ...EMPTY_METRICS, ...(JSON.parse(raw) as Partial<GuestMetrics>) } : { ...EMPTY_METRICS };
    } catch {
        return { ...EMPTY_METRICS };
    }
}

export function trackGuestEvent(event: GuestMetricEvent): void {
    try {
        if (event === "guest_wall_opened") {
            localStorage.setItem(GUEST_SESSION_FLAG, "1");
        }
        if (event === "guest_to_registered" && localStorage.getItem(GUEST_SESSION_FLAG) !== "1") {
            return;
        }
        const metrics = getGuestMetrics();
        metrics[event] += 1;
        localStorage.setItem(GUEST_METRICS_KEY, JSON.stringify(metrics));
        if (event === "guest_to_registered") {
            localStorage.removeItem(GUEST_SESSION_FLAG);
        }
    } catch {
        // Ignore storage errors
    }
}
