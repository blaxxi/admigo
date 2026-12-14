import { readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { parseDocument, isSeq, isScalar } from "yaml";
import picomatch from "picomatch";
import { applyEdits, modify } from "jsonc-parser";
import { createTwoFilesPatch } from "diff";
import type { FileWriter } from "../generation/changes.js";
import type { Project } from "./detect.js";
import { exists, readJson } from "./detect.js";
import { isInside } from "../internal/files.js";

async function workspacePatterns(project: Project): Promise<string[]> {
  const yaml = join(project.root, "pnpm-workspace.yaml");
  if (await exists(yaml)) {
    const packages: unknown = (
      parseDocument(await readFile(yaml, "utf8")).toJSON() as {
        packages?: unknown;
      }
    )?.packages;
    return Array.isArray(packages) ? packages.filter((item) => typeof item === "string") : [];
  }
  if (!(await exists(join(project.root, "package.json")))) return [];
  const workspaces = (await readJson(join(project.root, "package.json"))).workspaces;
  const patterns = Array.isArray(workspaces)
    ? workspaces
    : (workspaces as { packages?: unknown } | undefined)?.packages;
  return Array.isArray(patterns) ? patterns.filter((item) => typeof item === "string") : [];
}

export async function coveringPattern(
  project: Project,
  directory: string,
): Promise<string | undefined> {
  if (project.layout !== "workspace") return undefined;
  const path = relative(project.root, directory).replaceAll("\\", "/");
  if (!path || !isInside(project.root, directory)) return undefined;
  const patterns = await workspacePatterns(project);
  if (patterns.some((pattern) => pattern.startsWith("!") && picomatch(pattern.slice(1))(path)))
    return undefined;
  return patterns.find((pattern) => !pattern.startsWith("!") && picomatch(pattern)(path));
}

export async function workspaceCovers(project: Project, directory: string): Promise<boolean> {
  return (await coveringPattern(project, directory)) !== undefined;
}

export async function standaloneDirectory(project: Project): Promise<string> {
  for (let index = 0; ; index += 1) {
    const candidate =
      index === 0 ? "admin" : index === 1 ? "admigo-admin" : `admigo-admin-${index}`;
    const path = join(project.root, candidate);
    if (await workspaceCovers(project, path)) continue;
    if ((await exists(path)) && !(await exists(join(path, "src/admin.config.ts")))) continue;
    return path;
  }
}

export async function registerWorkspace(
  project: Project,
  directory: string,
  io: {
    confirm?: (message: string) => Promise<boolean>;
    log?: (message: string) => void;
    writer?: FileWriter;
  } = {},
): Promise<(() => Promise<void>) | false | undefined> {
  if (project.layout !== "workspace") return;
  const path = relative(project.root, directory).replaceAll("\\", "/");
  if (!path || !isInside(project.root, directory)) return;
  const yaml = join(project.root, "pnpm-workspace.yaml");
  const file = (await exists(yaml)) ? yaml : join(project.root, "package.json");
  const before = await readFile(file, "utf8");
  const indent = before.match(/\n([\t ]+)\S/)?.[1] ?? "  ";
  let after: string;
  const covered = (patterns: unknown[]) => {
    if (!patterns.every((value): value is string => typeof value === "string"))
      throw new Error("Expected workspace patterns to be strings");
    return (
      patterns.some((pattern) => !pattern.startsWith("!") && picomatch(pattern)(path)) &&
      !patterns.some((pattern) => pattern.startsWith("!") && picomatch(pattern.slice(1))(path))
    );
  };
  if (file === yaml) {
    const document = parseDocument(before);
    if (document.errors.length) throw new Error("Invalid pnpm-workspace.yaml; workspace unchanged");
    const packages: unknown = (document.toJSON() as { packages?: unknown }).packages;
    if (!Array.isArray(packages)) throw new Error("Expected packages array in pnpm-workspace.yaml");
    if (covered(packages)) return;
    if (
      packages.some(
        (pattern: string) => pattern.startsWith("!") && picomatch(pattern.slice(1))(path),
      )
    )
      throw new Error(
        "Admin directory is excluded by a workspace pattern; choose --dir outside that exclusion",
      );
    const sequence = document.get("packages", true);
    if (!isSeq(sequence) || !sequence.range)
      throw new Error("Expected a literal workspace packages sequence");
    const eol = before.includes("\r\n") ? "\r\n" : "\n";
    if (sequence.flow) {
      const end = sequence.range[1] - 1;
      const last = sequence.items.at(-1);
      const tail = isScalar(last) && last.range ? before.slice(last.range[1], end) : "";
      const separator = sequence.items.length && !/^\s*,/.test(tail) ? ", " : " ";
      after = `${before.slice(0, end)}${separator}${JSON.stringify(path)}${before.slice(end)}`;
    } else {
      const end = sequence.range[2];
      const lineStart = before.lastIndexOf("\n", sequence.range[0]) + 1;
      const spacing = before.slice(lineStart, sequence.range[0]);
      after = `${before.slice(0, end)}${before[end - 1] === "\n" ? "" : eol}${spacing}- ${JSON.stringify(path)}${eol}${before.slice(end)}`;
    }
  } else {
    const pkg = await readJson(file);
    const workspaces = pkg.workspaces;
    if (!workspaces) return;
    const key = Array.isArray(workspaces) ? ["workspaces"] : ["workspaces", "packages"];
    const patterns = Array.isArray(workspaces)
      ? workspaces
      : (workspaces as { packages?: unknown }).packages;
    if (!Array.isArray(patterns)) throw new Error("Expected workspace array in package.json");
    if (covered(patterns)) return;
    if (
      patterns.some(
        (pattern: string) => pattern.startsWith("!") && picomatch(pattern.slice(1))(path),
      )
    )
      throw new Error(
        "Admin directory is excluded by a workspace pattern; choose --dir outside that exclusion",
      );
    after = applyEdits(
      before,
      modify(before, [...key, -1], path, {
        formattingOptions: {
          insertSpaces: indent[0] !== "\t",
          tabSize: indent.length,
          eol: before.includes("\r\n") ? "\r\n" : "\n",
        },
      }),
    );
  }
  const label = relative(project.root, file);
  (io.log ?? console.log)(createTwoFilesPatch(label, label, before, after));
  if (!io.confirm || !(await io.confirm(`Apply this change to ${label}?`))) {
    (io.log ?? console.log)(
      `Workspace unchanged. Register ${path} manually before installing in this workspace.`,
    );
    return false;
  }
  if (io.writer) {
    await io.writer(file, after);
    return;
  }
  await writeFile(file, after);
  return async () => {
    await writeFile(file, before);
  };
}
