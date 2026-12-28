import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get, post } from "./api";
import { getToken, getUser, removeToken, removeUser, setToken, setUser } from "../lib/storage";

const fetchMock = vi.fn<typeof fetch>();

function jsonErrorResponse(error: unknown, statusText = "Not Found", status = 404) {
    return {
        ok: false,
        status,
        statusText,
        headers: { get: () => "application/json" },
        json: async () => ({ error }),
    } as unknown as Response;
}

describe("API error responses", () => {
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal("fetch", fetchMock);
        removeToken();
        removeUser();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        removeToken();
        removeUser();
    });

    it("uses string errors returned by workspace routes", async () => {
        fetchMock.mockResolvedValue(jsonErrorResponse("Workspace not found"));

        await expect(post("/workspaces/7/ask", { question: "Anything?" }))
            .rejects.toThrow("Workspace not found");
    });

    it("uses nested validation and provider error messages", async () => {
        fetchMock.mockResolvedValue(jsonErrorResponse({ message: "Could not generate an answer. Try again." }, "Bad Gateway"));

        await expect(post("/workspaces/7/ask", { question: "Anything?" }))
            .rejects.toThrow("Could not generate an answer. Try again.");
    });

    it("falls back to HTTP status text for malformed error bodies", async () => {
        fetchMock.mockResolvedValue(jsonErrorResponse({ code: "NO_MESSAGE" }, "Not Found"));

        await expect(post("/workspaces/7/ask", { question: "Anything?" }))
            .rejects.toThrow("Not Found");
    });

    it("clears stored session on 401 for protected routes", async () => {
        setToken("expired-token");
        setUser({ id: 1, name: "Audit", email: "audit@example.com" });
        fetchMock.mockResolvedValue(
            jsonErrorResponse({ message: "Invalid or expired token" }, "Unauthorized", 401)
        );

        await expect(get("/workspaces")).rejects.toThrow("Invalid or expired token");

        expect(getToken()).toBeNull();
        expect(getUser()).toBeNull();
    });

    it("does not clear stored session on 401 from auth login endpoint", async () => {
        setToken("existing-token");
        setUser({ id: 1, name: "Audit", email: "audit@example.com" });
        fetchMock.mockResolvedValue(
            jsonErrorResponse({ message: "Invalid email or password" }, "Unauthorized", 401)
        );

        await expect(post("/auth/login", { email: "a@b.com", password: "wrong" }))
            .rejects.toThrow("Invalid email or password");

        expect(getToken()).toBe("existing-token");
        expect(getUser()).toEqual({ id: 1, name: "Audit", email: "audit@example.com" });
    });
});
