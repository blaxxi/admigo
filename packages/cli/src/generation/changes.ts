import { InstallerError } from "../errors.js";
import { lstat, mkdir, rm, rmdir, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { createTwoFilesPatch } from "diff";
import { replaceGenerated } from "./write.js";
import { optionalText } from "../internal/files.js";

export interface FileChange {
  path: string;
  before: string | null;
  after: string;
  diff: string;
}
export type FileWriter = (path: string, text: string) => Promise<void>;

export async function assertRegularPath(path: string): Promise<void> {
  for (let current = resolve(path); ; current = dirname(current)) {
    const stat = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return undefined;
    });
    if (stat?.isSymbolicLink())
      throw new InstallerError("invalid_path", "Symbolic links are not writable targets");
    if (current === dirname(current)) return;
  }
}

export async function fileContent(path: string): Promise<string | null> {
  return (await optionalText(path)) ?? null;
}

export function collectChanges() {
  const changes: FileChange[] = [];
  const write: FileWriter = async (path, after) => {
    await assertRegularPath(path);
    const existing = changes.find((change) => change.path === path);
    const before = existing ? existing.before : await fileContent(path);
    const change = {
      path,
      before,
      after,
      diff: before === after ? "" : createTwoFilesPatch(path, path, before ?? "", after),
    };
    if (existing) Object.assign(existing, change);
    else changes.push(change);
  };
  return { changes, write };
}

export async function applyChanges(changes: readonly FileChange[]): Promise<void> {
  for (const change of changes) {
    await assertRegularPath(change.path);
    if ((await fileContent(change.path)) !== change.before)
      throw new InstallerError("plan_conflict", "Files changed after planning; create a new plan");
  }
  const applied: FileChange[] = [];
  const created = new Set<string>();
  try {
    for (const change of changes) {
      if (change.before === change.after) continue;
      await assertRegularPath(change.path);
      for (let path = dirname(change.path); ; path = dirname(path)) {
        const stat = await lstat(path).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
          return undefined;
        });
        if (stat) break;
        created.add(path);
      }
      await mkdir(dirname(change.path), { recursive: true });
      await assertRegularPath(change.path);
      if (change.before === null) await writeFile(change.path, change.after, { flag: "wx" });
      else await replaceGenerated(dirname(change.path), basename(change.path), change.after);
      applied.push(change);
    }
  } catch (error) {
    for (const change of applied.reverse()) {
      if (change.before === null) await rm(change.path);
      else await writeFile(change.path, change.before);
    }
    for (const path of [...created].sort((a, b) => b.length - a.length)) {
      const stat = await lstat(path).catch(() => undefined);
      if (stat?.isDirectory()) await rmdir(path);
    }
    throw error;
  }
}
