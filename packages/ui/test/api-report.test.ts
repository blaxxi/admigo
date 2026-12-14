import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "tsdown";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PACKAGE_DIR = fileURLToPath(new URL("..", import.meta.url));
const BUILD_TIMEOUT_MS = 60_000;
const ENTRY_SOURCE = "src/index.ts";
const DECLARATION_FILE = "index.d.ts";
const REPORT_FILE = "../api/ui.d.ts";
const MODULE_SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;
const ALLOWED_MODULES = ["@admigo/core", "react"];

async function buildDeclarations(outDir: string): Promise<string> {
  await build({
    config: false,
    cwd: PACKAGE_DIR,
    entry: { index: ENTRY_SOURCE },
    outDir,
    format: "esm",
    platform: "neutral",
    tsconfig: "tsconfig.json",
    dts: { dtsOnly: true },
    logLevel: "silent",
  });
  return readFile(join(outDir, DECLARATION_FILE), "utf8");
}

function importedModules(declarations: string): string[] {
  const modules = new Set<string>();
  for (const match of declarations.matchAll(MODULE_SPECIFIER)) {
    const specifier = match[1];
    if (specifier !== undefined) {
      modules.add(specifier);
    }
  }
  return [...modules].toSorted();
}

describe("public API report", () => {
  let declarations = "";
  let workDir = "";

  beforeAll(async () => {
    workDir = await mkdtemp(join(tmpdir(), "admigo-ui-api-"));
    declarations = await buildDeclarations(workDir);
  }, BUILD_TIMEOUT_MS);

  afterAll(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  it("should_match_committed_report_when_building_declarations", async () => {
    const report = declarations;

    await expect(report).toMatchFileSnapshot(REPORT_FILE);
  });

  it("should_import_only_react_and_core_when_building_declarations", () => {
    const report = declarations;

    const modules = importedModules(report);

    expect(modules).toEqual(ALLOWED_MODULES);
  });
});
