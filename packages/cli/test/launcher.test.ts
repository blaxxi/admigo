import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { writeAfterExitOf } from "../src/project/launcher.js";
import { project } from "./helpers.js";

const LAUNCHER_LIFE_MS = 1500;

it("should_write_the_new_launcher_only_after_the_process_running_it_exits", async () => {
  const path = join(await project(), "admigo.cmd");
  await writeFile(path, "old launcher");
  const launcher = spawn(process.execPath, ["-e", `setTimeout(() => {}, ${LAUNCHER_LIFE_MS})`]);
  const exited = new Promise((resolve) => launcher.once("exit", resolve));

  writeAfterExitOf(launcher.pid!)(path, "new launcher");

  expect(await readFile(path, "utf8")).toBe("old launcher");
  await exited;
  await expect.poll(() => readFile(path, "utf8"), { timeout: 10000 }).toBe("new launcher");
});
