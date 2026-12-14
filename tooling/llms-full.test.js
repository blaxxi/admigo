import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import process from "node:process";
import { expect, it } from "vitest";

const script = fileURLToPath(new URL("./llms-full.mjs", import.meta.url));

it("should_reject_drift_when_source_document_changes", () => {
  const cwd = mkdtempSync(join(tmpdir(), "admigo-guides-"));
  try {
    for (const path of [
      "llms.txt",
      "packages/cli/skills/admigo/SKILL.md",
      "packages/cli/skills/admigo/references/install.md",
      "packages/cli/skills/admigo/references/backends.md",
      "packages/cli/skills/admigo-customize/SKILL.md",
      "packages/cli/skills/admigo-customize/references/theme.md",
      "packages/cli/skills/admigo-customize/references/views.md",
      "packages/cli/skills/admigo-customize/references/fields.md",
      "packages/cli/skills/admigo-customize/references/blocks.md",
      "packages/cli/skills/admigo-customize/references/copy.md",
      "packages/mcp/README.md",
    ]) {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), "# Original\n");
    }
    execFileSync(process.execPath, [script], { cwd });
    expect(spawnSync(process.execPath, [script, "--check"], { cwd }).status).toBe(0);
    writeFileSync(join(cwd, "llms.txt"), "# Changed\n");
    expect(spawnSync(process.execPath, [script, "--check"], { cwd }).status).toBe(1);
    execFileSync(process.execPath, [script], { cwd });
    expect(readFileSync(join(cwd, "llms-full.txt"), "utf8")).toContain("# Changed");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("should_match_sources_when_full_guide_is_checked", () => {
  const result = spawnSync(process.execPath, [script, "--check"], { encoding: "utf8" });
  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);
});
