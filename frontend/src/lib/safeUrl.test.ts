import { describe, expect, it } from "vitest";
import { toSafeHttpUrl } from "./safeUrl";

describe("toSafeHttpUrl", () => {
    it("allows http and https URLs", () => {
        expect(toSafeHttpUrl("https://example.com/path")).toBe("https://example.com/path");
        expect(toSafeHttpUrl("http://example.com")).toBe("http://example.com/");
    });

    it("rejects dangerous or malformed URLs", () => {
        expect(toSafeHttpUrl("javascript:alert(1)")).toBeNull();
        expect(toSafeHttpUrl("data:text/html,hi")).toBeNull();
        expect(toSafeHttpUrl("not a url")).toBeNull();
    });
});
