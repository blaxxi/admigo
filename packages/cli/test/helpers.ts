import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach } from "vitest";
import { init } from "../src/commands/init.js";
import type { InitOptions } from "../src/commands/init.js";

const dirs: string[] = [];
export async function project() {
  const dir = await mkdtemp(join(tmpdir(), "admigo-commands-"));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
export const input = fileURLToPath(
  new URL("../../core/test/fixtures/lumen-store.openapi.json", import.meta.url),
);
export const quiet = { log: () => {} };
export async function createApp(options: InitOptions = {}, io: Parameters<typeof init>[1] = quiet) {
  return init({ cwd: options.cwd ?? (await project()), yes: true, install: false, ...options }, io);
}
