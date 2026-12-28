export function toSafeHttpUrl(rawUrl: string): string | null {
    try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return parsed.href;
        }
        return null;
    } catch {
        return null;
    }
}
