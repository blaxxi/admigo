import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import process from "node:process";
import { before } from "node:test";
import { jwtSecret, restUrl, seed, sql } from "../tooling/stack.ts";

export { authUrl, login, restUrl } from "../tooling/stack.ts";

export const org = "10000000-0000-4000-8000-000000000001";
export const otherOrg = "10000000-0000-4000-8000-000000000002";
export const project = "30000000-0000-4000-8000-000000000001";
export const task = "40000000-0000-4000-8000-000000000001";
export const ownerId = "20000000-0000-4000-8000-000000000001";
export const memberId = "20000000-0000-4000-8000-000000000002";
export const viewerId = "20000000-0000-4000-8000-000000000003";
export const outsiderId = "20000000-0000-4000-8000-000000000013";

export interface Row {
  id: string;
  organization_id: string;
  [key: string]: unknown;
}

export function setup(fixtures?: string) {
  const token = (role: string) => {
    const value = process.env[`TEAMFLOW_${role}_JWT`];
    if (!value) throw new Error(`Missing ${role} JWT; run pnpm example:teamflow:test`);
    return value;
  };
  before(() => {
    seed();
    if (fixtures) sql(readFileSync(new URL(fixtures, import.meta.url), "utf8"));
  });
  return {
    owner: token("OWNER"),
    member: token("MEMBER"),
    viewer: token("VIEWER"),
    outsider: token("OUTSIDER"),
  };
}

export async function api<T = Row[]>(token: string, path: string, method = "GET", body?: unknown) {
  const response = await fetch(`${restUrl}/${path}`, {
    signal: AbortSignal.timeout(15000),
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation,count=exact",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    data: (text ? JSON.parse(text) : null) as T,
    headers: response.headers,
  };
}

export function signedToken(claims: Record<string, unknown>, secret = jwtSecret) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      aud: "authenticated",
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 60,
      ...claims,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}
