import * as fs from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { applyChanges, collectChanges } from "../src/generation/changes.js";
import { exists } from "../src/project/detect.js";
import { project } from "./helpers.js";

vi.mock("node:fs/promises", async (original) => {
  const actual = await original<typeof fs>();
  return { ...actual, mkdir: vi.fn(actual.mkdir) };
});

afterEach(() => vi.mocked(fs.mkdir).mockReset());

it("should_refuse_writes_when_ancestor_is_replaced_during_mkdir", async () => {
  const cwd = await fs.realpath(await project());
  const outside = await fs.realpath(await project());
  const parent = join(cwd, "output");
  const plan = collectChanges();
  await plan.write(join(parent, "file.txt"), "planned");
  const { mkdir } = await vi.importActual<typeof fs>("node:fs/promises");
  vi.spyOn(fs, "mkdir").mockImplementationOnce(async (path, options) => {
    const result = await mkdir(path, options);
    await fs.rmdir(parent);
    await fs.symlink(outside, parent);
    return result;
  });
  await expect(applyChanges(plan.changes)).rejects.toThrow();
  expect(await exists(join(outside, "file.txt"))).toBe(false);
});
