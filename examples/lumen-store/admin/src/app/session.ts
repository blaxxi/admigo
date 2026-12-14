import { createAuth } from "@admigo/ui";
import type { AuthUser } from "@admigo/ui";
import { ROLE_LABELS } from "./settings";

export const LUMEN_URL = (import.meta.env.VITE_LUMEN_URL ?? "http://localhost:8080").replace(
    /\/+$/,
    "",
);

interface LumenUser {
    readonly id: number;
    readonly name: string;
    readonly email: string;
    readonly role: string;
}

function isLumenUser(value: unknown): value is LumenUser {
    return (
        typeof value === "object" &&
        value !== null &&
        "id" in value &&
        typeof value.id === "number" &&
        "name" in value &&
        typeof value.name === "string" &&
        "email" in value &&
        typeof value.email === "string" &&
        "role" in value &&
        typeof value.role === "string"
    );
}

function lumenUser(raw: unknown): AuthUser {
    if (!isLumenUser(raw)) throw new Error("GET /api/me answered an unexpected body.");
    const { id, name, email, role } = raw;
    return { id, name, email, role: ROLE_LABELS[role] ?? role };
}

export const auth = createAuth({
    kind: "session",
    preset: "sanctum",
    baseUrl: LUMEN_URL,
    me: { url: "/api/me", path: "data", map: lumenUser },
});
