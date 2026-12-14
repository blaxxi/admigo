import { resolveConfig } from "@admigo/core";
import type { GeneratedConfig } from "@admigo/core";
import { introspectOpenApi } from "@admigo/core/openapi";
import { setTimeout as delay } from "node:timers/promises";
import { generated } from "./lumen.generated.js";
import { overrides, restOptions } from "./overrides.js";

const DEFAULT_LUMEN_URL = "http://localhost:8080";
const HEALTH_PATH = "/up";
const SPEC_PATH = "/docs/api.json";
const API_PATH = "/api";
const SERVER_WAIT_MS = 60_000;
const POLL_INTERVAL_MS = 1_000;

export const LUMEN_URL = (process.env["LUMEN_URL"] ?? DEFAULT_LUMEN_URL).replace(/\/+$/, "");

async function isHealthy(): Promise<boolean> {
  try {
    const response = await fetch(LUMEN_URL + HEALTH_PATH);
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

export async function waitForServer(): Promise<void> {
  const deadline = Date.now() + SERVER_WAIT_MS;
  while (Date.now() < deadline) {
    if (await isHealthy()) return;
    await delay(POLL_INTERVAL_MS);
  }
  throw new Error(`Lumen Store did not become healthy at ${LUMEN_URL} within ${SERVER_WAIT_MS} ms`);
}

export async function fetchSpec(sessionFetch: typeof fetch): Promise<unknown> {
  const response = await sessionFetch(LUMEN_URL + SPEC_PATH);
  if (!response.ok) throw new Error(`Spec request failed with HTTP ${response.status}`);
  return response.json();
}

const endpoints = { specUrl: LUMEN_URL + SPEC_PATH, baseUrl: LUMEN_URL + API_PATH };

export function introspect(spec: unknown): GeneratedConfig {
  return introspectOpenApi(spec, { ...endpoints, mapping: restOptions.mapping });
}

export function loadConfig() {
  return resolveConfig(generated, {
    ...overrides,
    dataSource: endpoints,
  });
}

export type LumenConfig = ReturnType<typeof loadConfig>;
export type LumenResource = LumenConfig["resources"][number]["name"];
export type LumenOperation = LumenConfig["operations"][number]["id"];
