import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { glob } from "tinyglobby";
import { z } from "zod";
import { commandFor } from "../project/manager.js";
import { detectProject, exists } from "../project/detect.js";
import {
  applyChanges,
  assertRegularPath,
  collectChanges,
  fileContent,
} from "../generation/changes.js";
import { updateConfig } from "../integrations/config.js";
import { appDirectory } from "../config/load.js";

export const clients = ["claude-code", "cursor", "vscode", "codex", "windsurf"] as const;
export const clientSchema = z.enum(clients);
type Client = z.infer<typeof clientSchema>;
type Options = { cwd?: string; client?: Client; config?: string; dryRun?: boolean };
const settings: Record<
  Client,
  { path: string; key: string; skills: string; root: "cwd" | "workspace" | "home" }
> = {
  "claude-code": { path: ".mcp.json", key: "mcpServers", skills: ".claude/skills", root: "cwd" },
  cursor: {
    path: ".cursor/mcp.json",
    key: "mcpServers",
    skills: ".cursor/skills",
    root: "workspace",
  },
  vscode: { path: ".vscode/mcp.json", key: "servers", skills: ".github/skills", root: "workspace" },
  codex: { path: ".codex/config.toml", key: "mcp_servers", skills: ".agents/skills", root: "home" },
  windsurf: {
    path: ".codeium/windsurf/mcp_config.json",
    key: "mcpServers",
    skills: ".windsurf/skills",
    root: "home",
  },
};
const projectClients = clients.filter((client) => settings[client].root !== "home");

export function projectSkillRoots(): string[] {
  return [
    ...new Set([...projectClients.map((client) => settings[client].skills), ".agents/skills"]),
  ];
}

function configPath(root: string, client: Client) {
  const { path, root: base } = settings[client];
  return join(base === "home" ? homedir() : root, path);
}

export async function installMcp(options: Options, io: { log?: (text: string) => void } = {}) {
  const root = await realpath(options.cwd ?? process.cwd());
  let client = options.client;
  if (!client) {
    const detected: Client[] = [];
    for (const candidate of projectClients)
      if (await exists(configPath(root, candidate))) detected.push(candidate);
    if (detected.length !== 1)
      throw new Error(
        `Choose --client ${clients.join("|")}; no unambiguous client configuration was found`,
      );
    client = detected[0]!;
  }
  const path = resolve(root, options.config ?? configPath(root, client));
  await assertRegularPath(path);
  const project = await detectProject(root);
  const { key, root: base } = settings[client];
  const location = { cwd: ".", workspace: "${workspaceFolder}", home: root }[base];
  const app = await appDirectory(root).catch(() => undefined);
  const appPath = app && app !== root ? relative(root, app).replaceAll("\\", "/") : undefined;
  const prefix = !appPath
    ? location
    : base === "home"
      ? app!
      : location === "."
        ? appPath
        : `${location}/${appPath}`;
  const target =
    !appPath || project.manager === "npm" || base !== "cwd"
      ? location
      : relative(app!, root).replaceAll("\\", "/");
  const command = commandFor(project.manager, "execute-local", ["admigo-mcp", "--cwd", target]);
  const cwdFlag =
    project.manager === "npm" ? "--prefix" : project.manager === "pnpm" ? "--dir" : "--cwd";
  const server = {
    command: command.command,
    args:
      project.manager === "bun"
        ? ["run", "--cwd", prefix, "--no-install", "--silent", "admigo-mcp", "--cwd", target]
        : [cwdFlag, prefix, ...command.args],
    env: {
      npm_config_offline: "true",
      npm_config_yes: "false",
      npm_config_update_notifier: "false",
      COREPACK_ENABLE_NETWORK: "0",
    },
    ...(client === "vscode" && { type: "stdio" }),
  };
  const before = await fileContent(path);
  const name =
    base === "home"
      ? `admigo-${basename(root).replace(/[^a-zA-Z0-9_-]/g, "-")}-${createHash("sha256").update(root).digest("hex").slice(0, 12)}`
      : "admigo";
  const after = updateConfig(before ?? "", key, server, extname(path), name);
  const plan = collectChanges();
  await plan.write(path, after);
  const diff = plan.changes[0]!.diff;
  const log = io.log ?? console.log;
  log(`MCP configuration: ${path}`);
  log(diff || "MCP configuration unchanged");
  if (!options.dryRun) await applyChanges(plan.changes);
  return { path, diff };
}

const SKILL_MANIFEST = ".admigo-skill.json";

function digest(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

async function installedDigests(target: string): Promise<Record<string, string> | undefined> {
  const text = await fileContent(join(target, SKILL_MANIFEST));
  if (text === null) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null
      ? (value as { files?: Record<string, string> }).files
      : undefined;
  } catch {
    return undefined;
  }
}

export async function installSkill(
  options: { cwd?: string; dir?: string; client?: Client; dryRun?: boolean; update?: boolean },
  io: { log?: (text: string) => void } = {},
) {
  const root = await realpath(options.cwd ?? process.cwd());
  let client = options.client;
  if (!client && !options.dir) {
    const detected: Client[] = [];
    for (const candidate of projectClients)
      if (await exists(configPath(root, candidate))) detected.push(candidate);
    if (detected.length > 1)
      throw new Error(
        "Multiple project clients found; choose --client or --dir for skill installation.",
      );
    client = detected[0];
  }
  const directory = resolve(
    root,
    options.dir ?? join(client ? settings[client].skills : ".agents/skills", "admigo"),
  );
  const plan = collectChanges();
  const skipped: string[] = [];
  for (const name of ["admigo", "admigo-customize"]) {
    const target = name === "admigo" ? directory : join(dirname(directory), name);
    let source = fileURLToPath(new URL(`../skills/${name}`, import.meta.url));
    if (!(await exists(source)))
      source = fileURLToPath(new URL(`../../skills/${name}`, import.meta.url));
    const paths = await glob("**/*.md", { cwd: source });
    if (!paths.includes("SKILL.md")) throw new Error(`Packaged ${name} skill is missing`);
    const recorded = await installedDigests(target);
    const files: Record<string, string> = {};
    for (const file of paths.sort()) {
      const path = join(target, file);
      await assertRegularPath(path);
      const after = await readFile(join(source, file), "utf8");
      const before = await fileContent(path);
      if (before !== null && before !== after) {
        const untouched = recorded?.[file] === digest(before);
        if (!options.update)
          throw new Error(
            "Skill contains customized files; choose another --dir or reconcile the changes manually",
          );
        if (!untouched) {
          skipped.push(join(target, file));
          files[file] = recorded?.[file] ?? digest(before);
          continue;
        }
      }
      files[file] = digest(after);
      await plan.write(path, after);
    }
    await plan.write(join(target, SKILL_MANIFEST), `${JSON.stringify({ files }, null, 2)}\n`);
  }
  if (!options.dryRun) await applyChanges(plan.changes);
  const diff = plan.changes
    .filter((change) => !change.path.endsWith(SKILL_MANIFEST))
    .map((change) => change.diff)
    .filter(Boolean)
    .join("\n");
  (io.log ?? console.log)(diff || "Skill unchanged");
  if (skipped.length)
    (io.log ?? console.log)(`Kept your edited skill files: ${skipped.join(", ")}`);
  return { directory, diff, skipped };
}
