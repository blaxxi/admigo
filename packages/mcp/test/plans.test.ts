import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { Plans } from "../src/plans.js";

const directories: string[] = [];
afterEach(async () => {
  for (const path of directories.splice(0)) await rm(path, { recursive: true, force: true });
});

it("should_preserve_pending_plan_when_another_apply_is_running", async () => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "admigo-plans-")));
  directories.push(directory);
  const plans = new Plans();
  const first = plans.add(
    [{ path: join(directory, "a"), before: null, after: "a", diff: "a" }],
    directory,
    false,
  );
  const second = plans.add(
    [{ path: join(directory, "b"), before: null, after: "b", diff: "b" }],
    directory,
    false,
  );
  const running = plans.apply(first.planId);
  await expect(plans.apply(second.planId)).rejects.toThrow();
  await running;
  await plans.apply(second.planId);
  expect(await readFile(join(directory, "b"), "utf8")).toBe("b");
});

it("should_bound_memory_when_pending_plans_fill_the_session", () => {
  const plans = new Plans();
  for (let index = 0; index < 4; index++) plans.add([], "/unused", false);
  expect(() => plans.add([], "/unused", false)).toThrow();
});

it("should_reject_large_plan_when_contents_exceed_memory_budget", () => {
  const plans = new Plans();
  expect(() =>
    plans.add(
      [{ path: "/unused", before: null, after: "x".repeat(20000000), diff: "changed" }],
      "/unused",
      false,
    ),
  ).toThrow();
});
