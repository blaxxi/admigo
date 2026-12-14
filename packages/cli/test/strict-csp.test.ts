import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { afterAll, beforeAll, expect, it } from "vitest";

const TEMPLATE = fileURLToPath(new URL("../templates/vite.config.ts", import.meta.url));
const MAIN = fileURLToPath(new URL("../templates/src/app/main.tsx", import.meta.url));
const EXAMPLE = fileURLToPath(new URL("../../../examples/lumen-store/admin", import.meta.url));
const HERE = fileURLToPath(new URL(".", import.meta.url));
const BUILD_TIMEOUT = 180_000;
const CODE_GENERATION = /(?<![\w$.])(?:(?:globalThis|window|self)\.)?(?:eval|Function)\s*\(/g;
const ZOD_PROBE = /(?<![\w$.])Function\(``\)/y;
const ZOD_GUARD = "jitless";
const ZOD_GUARD_WINDOW = 200;
const CONTEXT = 60;
const INLINED_FONT = /data:(?:font\/|application\/(?:x-)?font)/;
const SCANNED = /\.(?:js|css)$/;
const FIRST_IMPORT = /^import\s+(?:[^"';]+\s+from\s+)?["']([^"']+)["']/m;
const JITLESS_MODULE = "./strict-csp";

let outDir = "";
let files: { readonly path: string; readonly text: string }[] = [];

function isZodProbe(text: string, index: number): boolean {
  ZOD_PROBE.lastIndex = index;
  return (
    ZOD_PROBE.test(text) &&
    text.slice(Math.max(0, index - ZOD_GUARD_WINDOW), index).includes(ZOD_GUARD)
  );
}

function codeGeneration(path: string, text: string): string[] {
  return [...text.matchAll(CODE_GENERATION)]
    .filter((match) => !isZodProbe(text, match.index))
    .map(
      (match) =>
        `${path}: ${text.slice(Math.max(0, match.index - CONTEXT), match.index + CONTEXT)}`,
    );
}

beforeAll(async () => {
  outDir = await mkdtemp(join(HERE, ".strict-csp-"));
  await build({
    root: EXAMPLE,
    configFile: TEMPLATE,
    logLevel: "silent",
    build: { outDir, emptyOutDir: true },
  });
  const entries = await readdir(outDir, { recursive: true, withFileTypes: true });
  files = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && SCANNED.test(entry.name))
      .map(async (entry) => ({
        path: entry.name,
        text: await readFile(join(entry.parentPath, entry.name), "utf8"),
      })),
  );
}, BUILD_TIMEOUT);

afterAll(async () => {
  await rm(outDir, { recursive: true, force: true });
});

it("should_build_an_admin_without_runtime_code_generation", () => {
  const scripts = files.filter((file) => file.path.endsWith(".js"));

  expect(scripts).not.toEqual([]);
  expect(scripts.flatMap((file) => codeGeneration(file.path, file.text))).toEqual([]);
});

it("should_build_an_admin_without_inlined_fonts", () => {
  expect(files.filter((file) => INLINED_FONT.test(file.text)).map((file) => file.path)).toEqual([]);
});

it("should_switch_zod_to_jitless_before_any_other_module_loads", async () => {
  const main = await readFile(MAIN, "utf8");

  expect(FIRST_IMPORT.exec(main)?.[1]).toBe(JITLESS_MODULE);
});
