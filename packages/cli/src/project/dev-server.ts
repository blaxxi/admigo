import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";
import { exists } from "./detect.js";

const VITE_DEFAULT_PORT = 5173;
const PROBE_MS = 1000;
const PORTS_TRIED = 10;
const CONFIGS = ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"];
const ENV_FILES = [".env", ".env.local", ".env.development", ".env.development.local"];
const LOOPBACK = ["127.0.0.1", "[::1]"];
const PORT_EXPRESSION = /\bport\s*:\s*([^,\n}]+)/;
const ENV_NAME = /\b(?:process\.)?env(?:\.(\w+)|\[\s*["'`](\w+)["'`]\s*\])/g;
const PORT_NUMBER = /\b\d{2,5}\b/g;

async function firstText(directory: string, names: readonly string[]): Promise<string> {
  for (const name of names)
    if (await exists(join(directory, name))) return readFile(join(directory, name), "utf8");
  return "";
}

async function envOf(directory: string): Promise<Record<string, string | undefined>> {
  const merged: Record<string, string | undefined> = {};
  for (const file of ENV_FILES)
    if (await exists(join(directory, file)))
      Object.assign(merged, parseEnv(await readFile(join(directory, file), "utf8")));
  return { ...merged, ...process.env };
}

function portOf(value: string | undefined): number | undefined {
  const port = Number(value);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : undefined;
}

async function configuredPorts(directory: string): Promise<number[]> {
  const expression = PORT_EXPRESSION.exec(await firstText(directory, CONFIGS))?.[1];
  if (expression === undefined) return [VITE_DEFAULT_PORT];
  const env = await envOf(directory);
  const named = [...expression.matchAll(ENV_NAME)]
    .map((match) => portOf(env[match[1] ?? match[2] ?? ""]))
    .find((port) => port !== undefined);
  if (named !== undefined) return [named];
  return [...new Set((expression.match(PORT_NUMBER) ?? []).map(portOf))].filter(
    (port): port is number => port !== undefined,
  );
}

async function serves(origin: string, manifest: string, text: string): Promise<boolean> {
  try {
    const response = await fetch(`${origin}/@fs${pathToFileURL(manifest).pathname}`, {
      signal: AbortSignal.timeout(PROBE_MS),
    });
    return response.ok && (await response.text()) === text;
  } catch {
    return false;
  }
}

export async function runningDevServers(directory: string): Promise<number[]> {
  const manifest = join(directory, "package.json");
  const text = await readFile(manifest, "utf8");
  const ports = (await configuredPorts(directory)).flatMap((port) =>
    Array.from({ length: PORTS_TRIED }, (_, step) => port + step),
  );
  const found = await Promise.all(
    [...new Set(ports)].map(async (port) => {
      const own = await Promise.all(
        LOOPBACK.map((host) => serves(`http://${host}:${String(port)}`, manifest, text)),
      );
      return own.includes(true) ? [port] : [];
    }),
  );
  return found.flat();
}
