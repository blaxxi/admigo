import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "tsdown";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENTRY_POINTS, ENTRY_SOURCES } from "./entry-points.js";
import type { EntryPoint } from "./entry-points.js";

const PACKAGE_DIR = fileURLToPath(new URL("..", import.meta.url));
const BUILD_TIMEOUT_MS = 60_000;
const DECLARATION_FILE = "index.d.ts";
const IMPORT_FROM = /\bfrom\s+["'][^"']+["']/;
const ZOD = /zod/i;

const REPORT_FILES: Readonly<Record<EntryPoint, string>> = {
  ".": "../api/index.d.ts",
  "./adapter": "../api/adapter.d.ts",
  "./openapi": "../api/openapi.d.ts",
  "./postgrest": "../api/postgrest.d.ts",
  "./graphql": "../api/graphql.d.ts",
  "./testing": "../api/testing.d.ts",
  "./primitives": "../api/primitives.d.ts",
};

async function buildDeclarations(entry: EntryPoint, outDir: string): Promise<string> {
  await build({
    config: false,
    cwd: PACKAGE_DIR,
    entry: { index: ENTRY_SOURCES[entry] },
    outDir,
    format: "esm",
    platform: "neutral",
    dts: { emitDtsOnly: true },
    logLevel: "silent",
  });
  return readFile(join(outDir, DECLARATION_FILE), "utf8");
}

describe("public API report", () => {
  const declarations = new Map<EntryPoint, string>();
  let workDir = "";

  beforeAll(async () => {
    workDir = await mkdtemp(join(tmpdir(), "admigo-api-"));
    for (const entry of ENTRY_POINTS) {
      declarations.set(entry, await buildDeclarations(entry, join(workDir, entry)));
    }
  }, BUILD_TIMEOUT_MS);

  afterAll(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  it.each(ENTRY_POINTS)(
    "should_match_committed_report_when_building_entry_declarations (%s)",
    async (entry) => {
      const report = declarations.get(entry);

      await expect(report).toMatchFileSnapshot(REPORT_FILES[entry]);
    },
  );

  it.each(ENTRY_POINTS)(
    "should_import_no_package_when_building_entry_declarations (%s)",
    (entry) => {
      const report = declarations.get(entry) ?? "";

      expect(report).not.toMatch(IMPORT_FROM);
    },
  );

  it.each(ENTRY_POINTS)("should_not_mention_zod_when_reading_reports (%s)", async (entry) => {
    const report = await readFile(new URL(REPORT_FILES[entry], import.meta.url), "utf8");

    expect(report).not.toMatch(ZOD);
  });
});
