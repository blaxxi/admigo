import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { InstallerError } from "../errors.js";

interface Holder {
  readonly pid: number;
  readonly owner: string;
  readonly startedAt: string;
  readonly host?: string;
}

export function installLockPath(directory: string): string {
  const key = createHash("sha256").update(resolve(directory)).digest("hex").slice(0, 24);
  return join(tmpdir(), `admigo-install-${key}.lock`);
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function holder(path: string): Promise<Holder | undefined> {
  try {
    const value: unknown = JSON.parse(await readFile(path, "utf8"));
    if (
      typeof value === "object" &&
      value !== null &&
      "pid" in value &&
      typeof value.pid === "number" &&
      "owner" in value &&
      typeof value.owner === "string"
    )
      return value as Holder;
    return undefined;
  } catch {
    return undefined;
  }
}

export async function acquireInstallLock(
  directory: string,
  owner: string,
): Promise<() => Promise<void>> {
  const path = installLockPath(directory);
  await mkdir(tmpdir(), { recursive: true });
  const record: Holder = {
    pid: process.pid,
    owner,
    startedAt: new Date().toISOString(),
    host: hostname(),
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await writeFile(path, JSON.stringify(record), { flag: "wx" });
      return async () => {
        const current = await holder(path);
        if (current?.pid === process.pid && current.startedAt === record.startedAt)
          await rm(path, { force: true });
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const current = await holder(path);
      if (current && current.pid !== process.pid && alive(current.pid))
        throw new InstallerError(
          "install_in_progress",
          `Another installer (${current.owner}, process ${current.pid}, started ${current.startedAt}) is changing this admin app. Wait for it to finish or stop it, then retry.`,
        );
      if (current?.pid === process.pid)
        throw new InstallerError(
          "install_in_progress",
          `Another installer (${current.owner}) in this process is changing this admin app. Retry when it finishes.`,
        );
      await rm(path, { force: true });
    }
  }
  throw new InstallerError("install_in_progress", "Could not lock the admin app; retry.");
}
