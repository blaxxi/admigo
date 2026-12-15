import { randomUUID, createHash } from "node:crypto";
import { readdir } from "node:fs/promises";
import { basename, isAbsolute, relative, resolve } from "node:path";
import { acquireInstallLock, applyChanges, InstallerError } from "@admigo/cli/operations";
import type { FileChange } from "@admigo/cli/operations";

const PLAN_LIFETIME_MS = 60 * 60 * 1000;

export class Plans {
  private entries = new Map<
    string,
    {
      expires: number;
      changes: FileChange[];
      directory: string;
      fresh: boolean;
      bytes: number;
      kept: string[];
      metadata?: unknown;
    }
  >();
  private applying = false;

  add(
    changes: FileChange[],
    directory: string,
    fresh: boolean,
    kept: string[] = [],
    metadata?: unknown,
  ) {
    for (const [id, entry] of this.entries)
      if (entry.expires <= Date.now()) this.entries.delete(id);
    const bytes = changes.reduce(
      (sum, change) => sum + 2 * (change.after.length + (change.before?.length ?? 0)),
      0,
    );
    const retained = [...this.entries.values()].reduce((sum, entry) => sum + entry.bytes, 0);
    if (this.entries.size >= 4 || retained + bytes > 32 * 1024 * 1024)
      throw new InstallerError(
        "plan_capacity",
        "Pending plans exceed the session limit (four plans, 32 MiB). Apply a pending plan or restart the session.",
      );
    const planId = randomUUID();
    const expires = Date.now() + PLAN_LIFETIME_MS;
    this.entries.set(planId, {
      expires,
      changes: changes.map((change) => ({
        ...change,
        diff: change.before === change.after ? "" : "changed",
      })),
      directory,
      fresh,
      bytes,
      kept,
      metadata,
    });
    return { planId, expiresAt: new Date(expires).toISOString() };
  }

  metadata(id: string): unknown {
    const entry = this.entries.get(id);
    if (!entry || entry.expires <= Date.now())
      throw new InstallerError("plan_conflict", "Invalid or expired plan");
    return entry.metadata;
  }

  read(id: string, path: string, offset: number, root: string) {
    const entry = this.entries.get(id);
    if (!entry || entry.expires <= Date.now())
      throw new InstallerError("plan_conflict", "Invalid or expired plan");
    const candidates = isAbsolute(path)
      ? [path]
      : [resolve(root, path), resolve(entry.directory, path)];
    const file = entry.changes.find((change) => candidates.includes(change.path));
    if (!file) {
      const listed = entry.changes
        .filter((change) => change.diff)
        .map((change) => relative(root, change.path).replaceAll("\\", "/"));
      throw new InstallerError(
        "invalid_path",
        `File is not part of this plan. Pass a path relative to the project, for example ${listed.slice(0, 40).join(", ")}${listed.length > 40 ? ", ..." : ""}.`,
      );
    }
    const text = file.after.slice(offset, offset + 8192);
    return {
      text,
      nextOffset: offset + text.length,
      done: offset + text.length >= file.after.length,
    };
  }

  async apply(id: string) {
    if (this.applying)
      throw new InstallerError(
        "plan_busy",
        "Another plan is being applied; retry this plan when it finishes.",
      );
    const entry = this.entries.get(id);
    this.entries.delete(id);
    if (!entry || entry.expires <= Date.now())
      throw new InstallerError("plan_conflict", "Invalid or expired plan");
    this.applying = true;
    const release = await acquireInstallLock(entry.directory, "admigo-mcp apply").catch(
      (error: unknown) => {
        this.applying = false;
        throw error;
      },
    );
    try {
      if (entry.fresh) {
        const files = await readdir(entry.directory).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
          return [];
        });
        const kept = new Set(entry.kept.map((path) => basename(path)));
        if (files.some((file) => !kept.has(file)))
          throw new InstallerError(
            "plan_conflict",
            "Files changed after planning; create a new plan",
          );
      }
      await applyChanges(entry.changes);
      return {
        directory: entry.directory,
        files: entry.changes.filter((change) => change.diff).map((change) => change.path),
      };
    } finally {
      await release();
      this.applying = false;
    }
  }
}

export function summarizeChanges(changes: FileChange[]) {
  let remaining = 8192;
  return changes
    .filter((change) => change.before !== change.after)
    .map((change) => {
      const generated = /(?:openapi\.json|admin\.generated\.ts|admin\.policy\.ts)$/.test(
        change.path,
      );
      const bytes = Buffer.byteLength(change.after);
      const diffBytes = Buffer.byteLength(change.diff);
      const include = !generated && diffBytes <= 4096 && diffBytes <= remaining;
      if (include) remaining -= diffBytes;
      return {
        path: change.path,
        bytes,
        sha256: createHash("sha256").update(change.after).digest("hex"),
        generated,
        ...(include
          ? { diff: change.diff }
          : {
              summary: `${generated ? "Generated content" : "Large change"}; use read_plan_file with this path to inspect before applying.`,
            }),
      };
    });
}
