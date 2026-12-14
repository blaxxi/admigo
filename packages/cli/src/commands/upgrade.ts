import { readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative } from "node:path";
import { applyEdits, findNodeAtLocation, modify, parseTree } from "jsonc-parser";
import { isMap, parseDocument } from "yaml";
import type { Document } from "yaml";
import { x } from "tinyexec";
import { parse } from "semver";
import type { SemVer } from "semver";
import { InstallerError } from "../errors.js";
import { appDirectory, loadApp, loadInstallation } from "../config/load.js";
import { migrateApp } from "../config/migrations.js";
import { detectProject, exists, readJson } from "../project/detect.js";
import { runningDevServers } from "../project/dev-server.js";
import { installStep, runManager } from "../project/manager.js";
import { workspaceCovers } from "../project/workspace.js";
import { holdLaunchers, writeAfterExit } from "../project/launcher.js";
import type { DeferWrite } from "../project/launcher.js";
import type { Manager } from "../project/manager.js";
import { prompts } from "../interview/run.js";
import type { Prompter } from "../interview/run.js";
import { installSkill, projectSkillRoots } from "./integrations.js";
import { fileSpec, forgetLocked, localTarballs, tarballOf } from "../project/tarballs.js";
import { rangeOf } from "../version.js";
import { navigationLines, reviewNavigation, settleNavigation } from "../generation/navigation.js";
import type { NavigationChoice } from "../generation/navigation.js";
import type { LocalSpec, Tarball } from "../project/tarballs.js";

const GROUPS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
const PACKAGES = /^(?:@admigo\/[\w.-]+|create-admigo)$/;

export interface UpgradeOptions {
  readonly cwd?: string;
  readonly dir?: string;
  readonly to?: string;
  readonly from?: string;
  readonly yes?: boolean;
  readonly dryRun?: boolean;
  readonly navigation?: NavigationChoice;
}

export interface UpgradeIo {
  readonly log?: (message: string) => void;
  readonly execute?: typeof runManager;
  readonly latest?: (manager: Manager, cwd: string, tag: string) => Promise<string>;
  readonly prompt?: Prompter;
  readonly platform?: NodeJS.Platform;
  readonly deferWrite?: DeferWrite;
}

function parsed(version: string): SemVer | null {
  return parse(version.replace(/^[\^~=]+/, ""));
}

export function compareVersions(left: string, right: string): number {
  const a = parsed(left);
  const b = parsed(right);
  return a && b ? a.compare(b) : 0;
}

function viewCommand(manager: Manager, spec: string): [string, string[]] {
  if (manager === "pnpm") return ["pnpm", ["view", spec, "version"]];
  if (manager === "yarn@berry") return ["yarn", ["npm", "info", spec, "--fields", "version"]];
  if (manager === "yarn") return ["yarn", ["info", spec, "version", "--silent"]];
  return ["npm", ["view", spec, "version"]];
}

export async function registryVersion(manager: Manager, cwd: string, tag: string) {
  const [command, args] = viewCommand(manager, `@admigo/cli@${tag}`);
  let result: { stdout: string } | undefined;
  try {
    result = await x(command, args, {
      nodeOptions: { cwd, env: { ...process.env, npm_config_update_notifier: "false" } },
      timeout: 15000,
      throwOnError: true,
    });
  } catch {
    result = undefined;
  }
  const version = result?.stdout.match(/\d+\.\d+\.\d+(?:-[\w.-]+)?/g)?.at(-1);
  if (!version)
    throw new InstallerError(
      "registry_unavailable",
      "Could not read the newest Admigo version from the registry. Pass --to <version>.",
    );
  return version;
}

const OVERRIDE_KEY = /(?:^|[/>])(@admigo\/[\w.-]+|create-admigo)(?:@[^/>]*)?$/;

interface Entry {
  readonly path: readonly string[];
  readonly field: string;
  readonly name: string;
  readonly range: string;
}

interface Manifest {
  readonly path: string;
  readonly text: string;
  readonly entries: readonly Entry[];
}

function overrideEntries(value: unknown, path: readonly string[], field: string): Entry[] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]): Entry[] => {
    const name = OVERRIDE_KEY.exec(key)?.[1];
    if (name && typeof child === "string")
      return [{ path: [...path, key], field, name, range: child }];
    const self =
      typeof child === "object" && child !== null
        ? (child as Record<string, unknown>)["."]
        : undefined;
    if (name && typeof self === "string")
      return [{ path: [...path, key, "."], field, name, range: self }];
    return overrideEntries(child, [...path, key], field);
  });
}

async function manifestAt(path: string): Promise<Manifest | undefined> {
  if (!(await exists(path))) return undefined;
  const text = await readFile(path, "utf8");
  if (path.endsWith(".yaml")) {
    const document = parseDocument(text).toJS() as Record<string, unknown> | null;
    const entries = overrideEntries(document?.overrides, ["overrides"], "overrides");
    return entries.length ? { path, text, entries } : undefined;
  }
  const pkg = await readJson(path);
  const entries: Entry[] = [];
  for (const group of GROUPS)
    for (const [name, range] of Object.entries((pkg[group] ?? {}) as Record<string, unknown>))
      if (PACKAGES.test(name) && typeof range === "string" && !range.startsWith("workspace:"))
        entries.push({ path: [group, name], field: "", name, range });
  entries.push(
    ...overrideEntries(pkg.overrides, ["overrides"], "overrides"),
    ...overrideEntries(pkg.resolutions, ["resolutions"], "resolutions"),
    ...overrideEntries(
      (pkg.pnpm as Record<string, unknown> | undefined)?.overrides,
      ["pnpm", "overrides"],
      "pnpm.overrides",
    ),
  );
  return entries.length ? { path, text, entries } : undefined;
}

const LOCAL = /^(?:file|link|portal):/;

type Spec = (manifest: Manifest, entry: Entry) => string | undefined;

type PinSpec = (path: string, field: string, tarball: string) => string;

function pinSpecs(manager: Manager, directory: string): PinSpec {
  return (path, field, tarball) => {
    const base = dirname(path);
    const fromDependents =
      manager === "bun" || (field === "overrides" && path.endsWith("package.json"));
    return fileSpec(base, tarball, fromDependents && base !== directory);
  };
}

function specs(
  to: string,
  tarballs: ReadonlyMap<string, Tarball> | undefined,
  pinSpec: PinSpec,
): Spec {
  return (manifest, entry) => {
    const tarball = tarballs?.get(entry.name);
    if (tarball)
      return entry.field
        ? pinSpec(manifest.path, entry.field, tarball.path)
        : fileSpec(
            dirname(manifest.path),
            tarball.path,
            isAbsolute(entry.range.replace(LOCAL, "")),
          );
    if (!LOCAL.test(entry.range)) return rangeOf(to);
    if (tarballs) return entry.range;
    return entry.field ? undefined : rangeOf(to);
  };
}

function rewritten(manifest: Manifest, spec: Spec): string {
  if (manifest.path.endsWith(".yaml")) {
    const document = parseDocument(manifest.text);
    for (const entry of manifest.entries) {
      const next = spec(manifest, entry);
      if (next === undefined) deletedIn(document, entry.path);
      else document.setIn(entry.path, next);
    }
    return document.toString();
  }
  return manifest.entries.reduce((text, entry) => {
    const next = spec(manifest, entry);
    return next === undefined ? deleted(text, entry.path) : edited(text, entry.path, next);
  }, manifest.text);
}

function deletedIn(document: Document, path: readonly string[]): void {
  document.deleteIn(path);
  const parent = path.slice(0, -1);
  const node = parent.length ? document.getIn(parent) : undefined;
  if (isMap(node) && node.items.length === 0) deletedIn(document, parent);
}

function deleted(text: string, path: readonly string[]): string {
  const next = edited(text, path, undefined);
  const parent = path.slice(0, -1);
  const tree = parent.length ? parseTree(next) : undefined;
  const node = tree && findNodeAtLocation(tree, parent);
  return node?.type === "object" && !node.children?.length ? deleted(next, parent) : next;
}

function edited(text: string, path: readonly string[], value: string | undefined): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const indent = text.match(/\n([\t ]+)\S/)?.[1] ?? "  ";
  return applyEdits(
    text,
    modify(text, [...path], value, {
      formattingOptions: { insertSpaces: indent[0] !== "\t", tabSize: indent.length, eol },
    }),
  );
}

interface Pins {
  readonly path: string;
  readonly field: readonly string[];
}

function pinsOf(manager: Manager, root: string, directory: string, member: boolean): Pins {
  const base = member ? root : directory;
  if (manager === "pnpm") return { path: join(base, "pnpm-workspace.yaml"), field: ["overrides"] };
  return {
    path: join(base, "package.json"),
    field: [manager === "yarn" || manager === "yarn@berry" ? "resolutions" : "overrides"],
  };
}

interface Write {
  readonly before: string | undefined;
  readonly after: string;
}

async function unchanged(path: string): Promise<Write> {
  if (!(await exists(path))) return { before: undefined, after: "" };
  const text = await readFile(path, "utf8");
  return { before: text, after: text };
}

function pinned(
  text: string,
  pins: Pins,
  tarballs: ReadonlyMap<string, Tarball>,
  pinSpec: PinSpec,
): string {
  const added = [...tarballs.values()].map((tarball) => ({
    path: [...pins.field, tarball.name],
    spec: pinSpec(pins.path, pins.field.join("."), tarball.path),
  }));
  if (pins.path.endsWith(".yaml")) {
    const document = parseDocument(text);
    for (const { path, spec } of added) if (!document.hasIn(path)) document.setIn(path, spec);
    return document.toString();
  }
  return added.reduce((next, { path, spec }) => {
    const tree = parseTree(next);
    return tree && findNodeAtLocation(tree, path) ? next : edited(next, path, spec);
  }, text);
}

function localSpecs(manifests: readonly Manifest[], spec: Spec): LocalSpec[] {
  return manifests.flatMap((manifest) =>
    manifest.entries.flatMap((entry) =>
      [entry.range, spec(manifest, entry)]
        .filter((value): value is string => value?.startsWith("file:") === true)
        .map((value) => ({ name: entry.name, spec: value })),
    ),
  );
}

function planned(entry: Entry, next: string | undefined): string {
  if (next === undefined)
    return `${entry.range} dropped: the registry version replaces the local tarball`;
  if (next === entry.range)
    return `${next} ${next.startsWith("file:") ? "(local tarball, reinstalled)" : "(reinstalled)"}`;
  return LOCAL.test(entry.range) && !next.startsWith("file:")
    ? `${entry.range} -> ${next} (from the local tarball to the registry)`
    : `${entry.range} -> ${next}`;
}

function declaredVersion(range: string | undefined): string | undefined {
  if (range === undefined) return undefined;
  return LOCAL.test(range) ? tarballOf(range)?.version : range.replace(/^[\^~=]+/, "");
}

function targetVersion(
  options: UpgradeOptions,
  tarballs: ReadonlyMap<string, Tarball> | undefined,
) {
  if (options.to !== undefined && parsed(options.to) === null)
    throw new InstallerError(
      "invalid_version",
      `--to takes a version such as 1.2.0; pass --from ${options.to} to install local tarballs.`,
    );
  return options.to ?? tarballs?.values().next().value?.version;
}

export function changelogNotes(text: string, from: string, to: string): string[] {
  const lines: string[] = [];
  let include = false;
  for (const line of text.split(/\r?\n/)) {
    const heading = /^## (\S+)/.exec(line);
    if (heading) {
      const version = heading[1]!;
      include = compareVersions(version, from) > 0 && compareVersions(version, to) <= 0;
      if (include) lines.push(line);
      continue;
    }
    if (include && line.trim()) lines.push(line);
  }
  return lines;
}

async function notesFor(directories: readonly string[], from: string, to: string) {
  const notes: string[] = [];
  const seen = new Set<string>();
  let released = false;
  for (const directory of directories)
    for (const name of ["core", "ui", "cli", "mcp"]) {
      if (seen.has(name)) continue;
      const path = join(directory, "node_modules/@admigo", name, "CHANGELOG.md");
      if (!(await exists(path))) continue;
      seen.add(name);
      const text = await readFile(path, "utf8");
      released ||= text.split(/\r?\n/).some((line) => /^## (\S+)/.exec(line)?.[1] === to);
      const lines = changelogNotes(text, from, to);
      if (lines.length) notes.push(`@admigo/${name}:`, ...lines.map((line) => `  ${line}`));
    }
  const migrations = notes.filter((line) => /migrat|breaking|rename|removed/i.test(line));
  return { notes, migrations, released };
}

async function installedVersion(directory: string): Promise<string | undefined> {
  for (const name of ["core", "cli", "ui"]) {
    const path = join(directory, "node_modules/@admigo", name, "package.json");
    if (await exists(path)) {
      const version = (await readJson(path)).version;
      if (typeof version === "string") return version;
    }
  }
  return undefined;
}

async function skillDirectories(root: string): Promise<string[]> {
  const found: string[] = [];
  for (const base of projectSkillRoots())
    if (await exists(join(root, base, "admigo", "SKILL.md")))
      found.push(join(root, base, "admigo"));
  return found;
}

async function fixMenu(
  directory: string,
  options: UpgradeOptions,
  io: UpgradeIo,
  interactive: boolean,
): Promise<void> {
  const log = io.log ?? console.log;
  const app = await loadApp(directory).catch((error: unknown) => {
    log(
      `The menu was not checked: the admin config did not load (${error instanceof Error ? (error.message.split("\n")[0] ?? "") : String(error)}).`,
    );
    return undefined;
  });
  const review = app && (await reviewNavigation(directory, app.resolved.resources));
  if (review === undefined) return;
  const lines = navigationLines(review);
  if (lines.length > 0) log(lines.join("\n"));
  await settleNavigation(review, {
    log,
    ...(options.navigation && { choice: options.navigation }),
    ...(interactive && { prompt: io.prompt ?? prompts }),
    ...(options.dryRun && { dryRun: true }),
  });
}

async function manifestsAbove(
  directory: string,
): Promise<{ readonly manifests: Manifest[]; readonly repository: string }> {
  const paths = [join(directory, "package.json")];
  for (let path = dirname(directory); ; path = dirname(path)) {
    paths.push(join(path, "package.json"), join(path, "pnpm-workspace.yaml"));
    if ((await exists(join(path, ".git"))) || path === dirname(path) || path === homedir()) break;
  }
  const manifests = (await Promise.all([...new Set(paths)].map(manifestAt))).filter(
    (manifest): manifest is Manifest => manifest !== undefined,
  );
  return { manifests, repository: dirname(paths.at(-1)!) };
}

type InstallStepOf = ReturnType<typeof installStep>;

function installSteps(
  project: Parameters<typeof installStep>[0],
  directory: string,
  workspace: Parameters<typeof installStep>[2],
  pending: readonly Manifest[],
): InstallStepOf[] {
  const installs = new Map<string, InstallStepOf>();
  for (const manifest of pending) {
    const where = dirname(manifest.path);
    const step =
      where === directory ? installStep(project, directory, workspace) : { cwd: where, args: [] };
    installs.set(`${step.cwd}\u0000${step.args.join(" ")}`, step);
  }
  return [...installs.values()];
}

async function installAll(
  project: { readonly manager: Manager },
  steps: readonly InstallStepOf[],
  launchers: readonly string[],
  io: UpgradeIo & { readonly execute: typeof runManager },
): Promise<void> {
  const release = await holdLaunchers(
    [...launchers, ...steps.map((step) => step.cwd)],
    io.platform ?? process.platform,
    io.deferWrite ?? writeAfterExit,
  );
  let installed = false;
  try {
    for (const step of steps) await io.execute(project.manager, step.cwd, "install", step.args);
    installed = true;
  } finally {
    await release(installed);
  }
}

export async function upgrade(options: UpgradeOptions, io: UpgradeIo = {}) {
  const log = io.log ?? console.log;
  const directory = await appDirectory(options.cwd ?? process.cwd(), options.dir);
  const tarballs =
    options.from === undefined
      ? undefined
      : await localTarballs(options.from, options.cwd ?? process.cwd());
  const installation = await loadInstallation(directory);
  const project = await detectProject(directory);
  const workspace = (await workspaceCovers(project, directory)) ? "member" : installation.workspace;
  const { manifests, repository } = await manifestsAbove(directory);
  const from =
    (await installedVersion(directory)) ??
    declaredVersion(manifests[0]?.entries.find((entry) => !entry.field)?.range) ??
    "0.0.0";
  const tag = parsed(from)?.prerelease.length ? "beta" : "latest";
  const to =
    targetVersion(options, tarballs) ??
    (await (io.latest ?? registryVersion)(project.manager, directory, tag));
  const pinSpec = pinSpecs(project.manager, directory);
  const spec = specs(to, tarballs, pinSpec);
  const exact = options.to !== undefined && to !== from;
  const pending = manifests.filter(
    (manifest) =>
      exact ||
      manifest.entries.some((entry) => {
        const next = spec(manifest, entry);
        return next !== entry.range || next.startsWith("file:");
      }),
  );
  const interactive = !options.yes && Boolean(io.prompt || process.stdin.isTTY);
  if (!exact && compareVersions(to, from) <= 0 && pending.length === 0) {
    log(`Admigo is already on ${from}; nothing to upgrade.`);
    await fixMenu(directory, options, io, interactive);
    return { from, to, upgraded: false };
  }
  log(`Admigo ${from} -> ${to}`);
  if (exact && compareVersions(to, from) < 0)
    log(`${to} is older than the installed ${from}; installing it as --to asks.`);
  for (const manifest of pending)
    for (const entry of manifest.entries)
      log(
        `  ${relative(repository, manifest.path) || "package.json"}${entry.field && ` ${entry.field}`}: ${entry.name} ${planned(entry, spec(manifest, entry))}`,
      );
  const writes = new Map<string, Write>(
    pending.map((manifest) => [
      manifest.path,
      { before: manifest.text, after: rewritten(manifest, spec) },
    ]),
  );
  if (tarballs !== undefined) {
    const pins = pinsOf(project.manager, project.root, directory, workspace === "member");
    const current = writes.get(pins.path) ?? (await unchanged(pins.path));
    const after = pinned(current.after, pins, tarballs, pinSpec);
    if (after !== current.after) {
      writes.set(pins.path, { before: current.before, after });
      log(
        `  ${relative(repository, pins.path)} ${pins.field.join(".")}: every Admigo package -> its tarball, so the packages' own Admigo dependencies install from the tarballs too`,
      );
    }
  }
  if (options.dryRun) {
    log("Dry run: nothing changed. Migration notes print after the packages are installed.");
    await fixMenu(directory, options, io, interactive);
    return { from, to, upgraded: false };
  }
  if (
    !options.yes &&
    !(interactive && (await (io.prompt ?? prompts).confirm(`Upgrade Admigo to ${to}?`)))
  ) {
    log("Nothing changed. Run admigo upgrade --yes to apply.");
    return { from, to, upgraded: false };
  }
  const execute = io.execute ?? runManager;
  for (const [path, { after }] of writes) await writeFile(path, after);
  let restoreLocks = async () => {};
  try {
    restoreLocks = await forgetLocked(
      [directory, project.root, ...pending.map((manifest) => dirname(manifest.path))],
      localSpecs(pending, spec),
      project.manager === "yarn"
        ? async () =>
            (
              await execute(project.manager, project.root, "agent", ["cache", "dir"], {
                capture: true,
              })
            ).stdout.trim() || undefined
        : undefined,
    );
    await installAll(
      project,
      installSteps(project, directory, workspace, pending),
      [directory, project.root],
      { ...io, execute },
    );
  } catch (error) {
    for (const [path, { before }] of writes)
      await (before === undefined ? rm(path, { force: true }) : writeFile(path, before));
    await restoreLocks();
    log("Restored the package manifests and lockfiles after the install failed.");
    throw error;
  }
  for (const line of await migrateApp(directory)) log(`Migrated ${line}`);
  await fixMenu(directory, options, io, interactive);
  for (const skill of await skillDirectories(project.root)) {
    const result = await installSkill(
      { cwd: project.root, dir: skill, update: true },
      { log: () => {} },
    );
    log(
      result.skipped.length
        ? `Skills in ${relative(repository, skill)}: updated; kept your edits in ${result.skipped.join(", ")}`
        : `Skills in ${relative(repository, skill)}: updated`,
    );
  }
  await rm(join(directory, "node_modules/.vite"), { recursive: true, force: true });
  const { notes, migrations, released } = await notesFor([directory, repository], from, to);
  if (!released)
    log(
      `Release notes are not available for ${to}: its changelogs have no entry for it (a build from unreleased sources).`,
    );
  if (migrations.length)
    log(["Migration notes:", ...migrations.map((line) => `  ${line.trim()}`)].join("\n"));
  if (notes.length) log(["Changes since your version:", ...notes].join("\n"));
  log("Cleared the Vite dependency cache.");
  log("Run admigo validate and admigo doctor to check the app.");
  for (const port of await runningDevServers(directory))
    log(
      `A dev server is running on :${String(port)} and still serves the old packages; restart it.`,
    );
  log(
    "Restart your dev server: one started before the upgrade keeps serving the old packages until it restarts.",
  );
  return { from, to, upgraded: true };
}
