import process from "node:process";
import fixture from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { createPostgrestAdapter } from "../../src/postgrest/adapter.js";
import { teamflowPostgrestResources } from "./example-resources.js";
import type { PlainRecord, Query } from "../../src/model/index.js";
import type { PostgrestAdapterOptions } from "../../src/postgrest/types.js";

export const restUrl = process.env["TEAMFLOW_REST_URL"] ?? "http://localhost:8090";
export const authUrl = process.env["TEAMFLOW_AUTH_URL"] ?? "http://localhost:9999";
export const org = "10000000-0000-4000-8000-000000000001";
export const otherOrg = "10000000-0000-4000-8000-000000000002";
export const schema: ReturnType<typeof introspectPostgrest> = introspectPostgrest(fixture, {
  baseUrl: restUrl,
  resources: teamflowPostgrestResources,
});
export const resource = (name: string) => schema.config.resources.find((r) => r.name === name)!;
export const query: Query = {
  filters: [],
  sort: [],
  page: { kind: "offset", page: 1, perPage: 5 },
};
export interface Session {
  access_token: string;
  refresh_token: string;
}
export const sessions: Record<string, Session> = {};

async function available(): Promise<boolean> {
  const response = await fetch(`${restUrl}/`, { signal: AbortSignal.timeout(1500) }).catch(
    () => undefined,
  );
  const running = response?.headers.get("server")?.includes("postgrest") === true;
  await response?.body?.cancel();
  if (!running && process.env["TEAMFLOW_REQUIRED"] === "1")
    throw new Error(`TEAMFLOW_REQUIRED=1 but PostgREST is unavailable at ${restUrl}`);
  return running;
}
export const running = await available();

export async function signIn(email: string): Promise<Session> {
  const response = await fetch(`${authUrl}/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "teamflow-local-password" }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`GoTrue sign-in failed: ${response.status}`);
  return response.json() as Promise<Session>;
}
export async function authenticate(): Promise<void> {
  for (const [role, email] of Object.entries({
    owner: "maya.chen@northstar.test",
    member: "leo.martins@northstar.test",
    viewer: "amara.okafor@northstar.test",
    outsider: "sofia.reyes@harbor.test",
  })) {
    const supplied = process.env[`TEAMFLOW_${role.toUpperCase()}_JWT`];
    sessions[role] = supplied ? { access_token: supplied, refresh_token: "" } : await signIn(email);
  }
}
export const client = (role: string, options: PostgrestAdapterOptions = {}) =>
  createPostgrestAdapter(schema.config, {
    headers: () => ({ Authorization: `Bearer ${sessions[role]!.access_token}` }),
    ...options,
  });

export async function raw(path: string, role = "owner", init: RequestInit = {}): Promise<Response> {
  return fetch(`${restUrl}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${sessions[role]!.access_token}`, ...init.headers },
    signal: init.signal ?? AbortSignal.timeout(5000),
  });
}
export async function seedLabels(tag: string, count = 3): Promise<PlainRecord[]> {
  const labels: PlainRecord[] = [];
  try {
    for (let i = 0; i < count; i++)
      labels.push(
        await client("owner").create(resource("labels"), {
          organization_id: org,
          name: `${tag} ${i}`,
          color: "#112233",
        }),
      );
    return labels;
  } catch (error) {
    await cleanupLabels(tag);
    throw error;
  }
}
export async function cleanupLabels(tag: string): Promise<void> {
  const params = new URLSearchParams({ name: `like.${tag}%` });
  const response = await raw(`/labels?${params}`, "owner", { method: "DELETE" });
  if (!response.ok) throw new Error(`Temporary labels cleanup failed: ${response.status}`);
}
export function tag(): string {
  return `adapter-${crypto.randomUUID().slice(0, 12)}`;
}
export function matching(name: string): Query {
  return { ...query, filters: [{ field: "name", op: "startsWith", value: name }] };
}
export { createPostgrestAdapter };
