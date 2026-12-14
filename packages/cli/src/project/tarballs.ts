import { createHash } from "node:crypto";
import { readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { applyEdits, modify, parse } from "jsonc-parser";
import { InstallerError } from "../errors.js";
import { exists } from "./detect.js";

const TARBALL = /^(?:admigo-(.+?)|(create-admigo))-(\d+\.\d+\.\d+(?:-[\w.-]+)?)\.tgz$/;
const NPM_LOCKS = ["package-lock.json", "npm-shrinkwrap.json"];

export interface Tarball {
  readonly name: string;
  readonly version: string;
  readonly path: string;
}

export interface LocalSpec {
  readonly name: string;
  readonly spec: string;
}

export function tarballOf(file: string): Omit<Tarball, "path"> | undefined {
  const match = TARBALL.exec(basename(file));
  if (!match) return undefined;
  return { name: match[2] ?? `@admigo/${match[1]}`, version: match[3]! };
}

export function fileSpec(from: string, tarball: string, absolute: boolean): string {
  if (absolute) return `file:${tarball.replaceAll("\\", "/")}`;
  const path = relative(from, tarball).replaceAll("\\", "/");
  return `file:${path.startsWith(".") ? path : `./${path}`}`;
}

async function tarballFiles(from: string, cwd: string): Promise<string[]> {
  const files: string[] = [];
  for (const part of from.split(",").map((item) => item.trim())) {
    if (!part) continue;
    const path = resolve(cwd, part);
    if (!(await exists(path)))
      throw new InstallerError("invalid_path", `No tarball or folder at ${part}.`);
    if ((await stat(path)).isDirectory())
      files.push(
        ...(await readdir(path))
          .filter((file) => file.endsWith(".tgz"))
          .map((file) => join(path, file)),
      );
    else files.push(path);
  }
  return files;
}

export async function localTarballs(from: string, cwd: string): Promise<Map<string, Tarball>> {
  const found = new Map<string, Tarball>();
  for (const path of await tarballFiles(from, cwd)) {
    const tarball = tarballOf(path);
    if (tarball) found.set(tarball.name, { ...tarball, path });
  }
  if (found.size === 0)
    throw new InstallerError(
      "invalid_path",
      `No Admigo tarballs (admigo-<name>-<version>.tgz) in ${from}. Pack them with pnpm pack or npm pack.`,
    );
  const versions = [...new Set([...found.values()].map((tarball) => tarball.version))];
  if (versions.length > 1)
    throw new InstallerError(
      "invalid_path",
      `The tarballs in ${from} have different versions (${versions.join(", ")}). Pack every Admigo package from one build.`,
    );
  return found;
}

function installedKey(key: string, name: string): boolean {
  return key === `node_modules/${name}` || key.endsWith(`/node_modules/${name}`);
}

function withoutNpm(text: string, names: ReadonlySet<string>): string | undefined {
  const lock = JSON.parse(text) as {
    packages?: Record<string, unknown>;
    dependencies?: Record<string, unknown>;
  };
  let changed = false;
  for (const key of Object.keys(lock.packages ?? {}))
    if ([...names].some((name) => installedKey(key, name))) {
      delete lock.packages![key];
      changed = true;
    }
  for (const name of names)
    if (lock.dependencies && name in lock.dependencies) {
      delete lock.dependencies[name];
      changed = true;
    }
  return changed ? `${JSON.stringify(lock, null, 2)}\n` : undefined;
}

function withoutBun(text: string, names: ReadonlySet<string>): string | undefined {
  const packages = (parse(text, [], { allowTrailingComma: true }) as { packages?: object })
    .packages;
  const keys = Object.keys(packages ?? {}).filter((key) =>
    [...names].some((name) => key === name || key.endsWith(`/${name}`)),
  );
  let next = text;
  for (const key of keys) next = applyEdits(next, modify(next, ["packages", key], undefined, {}));
  return keys.length ? next : undefined;
}

function descriptors(header: string): string[] {
  return header
    .replace(/:\s*$/, "")
    .split(",")
    .map((item) => item.trim().replace(/^"|"$/g, ""));
}

function withoutYarnClassic(text: string, names: ReadonlySet<string>): string | undefined {
  if (!/^# yarn lockfile v1$/m.test(text)) return undefined;
  const blocks = text.split(/\n\n/);
  const kept = blocks.filter((block) => {
    const header = block.split("\n").find((line) => line && !line.startsWith("#"));
    if (header === undefined || /^\s/.test(header)) return true;
    return !descriptors(header).some((item) =>
      [...names].some((name) => item.startsWith(`${name}@`)),
    );
  });
  return kept.length === blocks.length ? undefined : kept.join("\n\n");
}

const LOCKS: readonly (readonly [
  string,
  (text: string, names: ReadonlySet<string>) => string | undefined,
])[] = [
  ...NPM_LOCKS.map((file) => [file, withoutNpm] as const),
  ["bun.lock", withoutBun],
  ["yarn.lock", withoutYarnClassic],
];

export async function forgetLocked(
  directories: readonly string[],
  specs: readonly LocalSpec[],
  yarnCache: (() => Promise<string | undefined>) | undefined,
): Promise<() => Promise<void>> {
  const originals: [string, string][] = [];
  const names = new Set(specs.map((spec) => spec.name));
  if (names.size === 0) return async () => {};
  for (const directory of new Set(directories))
    for (const [file, without] of LOCKS) {
      const path = join(directory, file);
      if (!(await exists(path))) continue;
      const text = await readFile(path, "utf8");
      const next = without(text, names);
      if (next === undefined) continue;
      originals.push([path, text]);
      await writeFile(path, next);
    }
  const cache = await yarnCache?.();
  if (cache)
    for (const { spec } of specs)
      await rm(join(cache, ".tmp", createHash("md5").update(spec).digest("hex")), {
        recursive: true,
        force: true,
      });
  return async () => {
    for (const [path, text] of originals) await writeFile(path, text);
  };
}
