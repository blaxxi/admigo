import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { acquireInstallLock, installLockPath } from "../src/project/lock.js";
import { init } from "../src/commands/init.js";
import { project, quiet } from "./helpers.js";

const DEAD_PID = 2 ** 22 + 7;

it("should_refuse_a_second_installer_when_the_directory_is_locked", async () => {
  const directory = join(await project(), "admin");
  const release = await acquireInstallLock(directory, "admigo init");
  try {
    await expect(acquireInstallLock(directory, "admigo-mcp apply")).rejects.toMatchObject({
      code: "install_in_progress",
      safeMessage: expect.stringContaining("admigo init"),
    });
  } finally {
    await release();
  }
  const again = await acquireInstallLock(directory, "admigo-mcp apply");
  await again();
});

it("should_take_over_the_lock_when_its_owner_has_exited", async () => {
  const directory = join(await project(), "admin");
  await writeFile(
    installLockPath(directory),
    JSON.stringify({ pid: DEAD_PID, owner: "admigo init", startedAt: "2026-01-01T00:00:00Z" }),
  );
  const release = await acquireInstallLock(directory, "admigo init");
  await release();
});

it("should_refuse_init_when_another_installer_holds_the_directory", async () => {
  const cwd = await project();
  const release = await acquireInstallLock(join(cwd, "admin"), "admigo-mcp apply");
  try {
    await expect(
      init({ cwd, dir: "admin", yes: true, install: false }, quiet),
    ).rejects.toHaveProperty("code", "install_in_progress");
  } finally {
    await release();
  }
});
