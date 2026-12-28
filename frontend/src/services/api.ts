import { getToken, removeToken, removeUser } from "../lib/storage";

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3003").replace(/\/$/, "");

const AUTH_ENDPOINTS = new Set([
    "/auth/login",
    "/auth/register",
    "/api/auth/login",
    "/api/auth/register",
]);

function isAuthEndpoint(endpoint: string): boolean {
    const path = endpoint.split("?")[0];
    return AUTH_ENDPOINTS.has(path);
}

interface RequestOptions {
    body?: unknown;
    params?: Record<string, string>;
}

//private helper function to process the enpoint requests
async function request(method: string, endpoint: string, options?: RequestOptions) {
    const token = getToken();
    const shouldClearSession = Boolean(token) && !isAuthEndpoint(endpoint);

    const headers: Record<string, string> = {};

    if (!(options?.body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
    }

    const fetchOptions: RequestInit = {
        method,
        headers,
    };

    if (token) {
        headers["Authorization"] = `Bearer ${token}`;
    }

    if (options?.params) {
        endpoint += `?${new URLSearchParams(options?.params)}`;
    }

    if (options?.body !== undefined) {
        fetchOptions.body =
            options.body instanceof FormData
                ? options.body
                : JSON.stringify(options.body);
    }

    const response = await fetch(
        `${API_URL}${endpoint}`,
        fetchOptions
    );

    if (response.status === 401 && shouldClearSession) {
        removeToken();
        removeUser();
        if (typeof window !== "undefined" && window.location.pathname !== "/login") {
            window.location.replace("/login");
        }
    }

    const contentType =
        response.headers.get("content-type");

    const data =
        contentType?.includes("application/json")
            ? await response.json()
            : await response.text();

    if (!response.ok) {
        if (
            typeof data === "object" &&
            data !== null &&
            "error" in data
        ) {
            const error = (data as { error: unknown }).error;
            if (typeof error === "string" && error.trim()) {
                throw new Error(error);
            }
            if (
                typeof error === "object" &&
                error !== null &&
                "message" in error &&
                typeof error.message === "string" &&
                error.message.trim()
            ) {
                throw new Error(error.message);
            }
        }

        throw new Error(
            typeof data === "string"
                ? data
                : response.statusText
        );
    }

    return data;
}


export async function post(endpoint: string, body = {}) {
    return request("POST", endpoint, { body });
}

export async function get(endpoint: string, params?: Record<string, string>) {
    return request("GET", endpoint, { params });
}

export async function patch(endpoint: string, body = {}) {
    return request("PATCH", endpoint, { body });
}

export async function del(endpoint: string) {
    return request("DELETE", endpoint);
}

export async function postForm<T = unknown>(
    endpoint: string,
    formData: FormData
): Promise<T> {
    return request("POST", endpoint, {
        body: formData,
    }) as Promise<T>;
}
