import { globSync } from "node:fs";
import { URL } from "node:url";
import { expect, it } from "vitest";
import { BROWSER_PARTS, MAX_FILES_PER_PART } from "../packages/ui/vitest.parts.ts";

const ui = new URL("../packages/ui/", import.meta.url);
const files = globSync("test/**/*.test.tsx", { cwd: ui }).sort();

it("runs every browser test file in exactly one part", () => {
  const parts = Object.entries(BROWSER_PARTS).map(([name, include]) => ({
    name,
    matched: new Set(globSync(include, { cwd: ui })),
  }));
  const owners = files.map((file) =>
    parts.filter(({ matched }) => matched.has(file)).map(({ name }) => name),
  );

  expect(owners.filter((names) => names.length !== 1)).toEqual([]);
});

it("keeps each browser part short enough for one runner page", () => {
  for (const include of Object.values(BROWSER_PARTS)) {
    expect(globSync(include, { cwd: ui }).length).toBeLessThanOrEqual(MAX_FILES_PER_PART);
  }
});
