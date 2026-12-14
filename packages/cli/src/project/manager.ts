import { resolveCommand } from "package-manager-detector/commands";
import type { Agent, Command } from "package-manager-detector";
import { x } from "tinyexec";

export const managers = ["npm", "pnpm", "yarn", "yarn@berry", "bun"] as const;
export type Manager = (typeof managers)[number];

function focused(manager: Agent, name: string, args: string[]) {
  if (manager === "pnpm")
    return {
      command: "pnpm",
      args: ["install", "--no-frozen-lockfile", "--filter", `${name}...`, ...args],
    };
  if (manager === "npm") return { command: "npm", args: ["install", "--workspace", name, ...args] };
  if (manager === "yarn@berry")
    return { command: "yarn", args: ["workspaces", "focus", ...(name ? [name] : []), ...args] };
  return undefined;
}

export function commandFor(manager: Agent, command: Command, args: string[]) {
  const focus = command === "install" ? args.find((arg) => arg.startsWith("--focus=")) : undefined;
  if (focus) {
    const rest = args.filter((arg) => arg !== focus);
    const scoped = focused(manager, focus.slice("--focus=".length), rest);
    if (scoped) return scoped;
    args = rest;
  }
  if (manager === "yarn" && command === "execute-local")
    return { command: "yarn", args: ["run", ...args] };
  const installArgs =
    command === "install" && manager === "pnpm" ? ["--no-frozen-lockfile", ...args] : args;
  const resolved = resolveCommand(manager, command, installArgs);
  if (!resolved) throw new Error(`${manager} does not support ${command}`);
  return resolved;
}

export async function runManager(
  manager: Manager,
  cwd: string,
  command: Command,
  args: string[] = [],
  options: { capture?: boolean } = {},
) {
  const resolved = commandFor(manager, command, args);
  return x(resolved.command, resolved.args, {
    nodeOptions: {
      cwd,
      stdio: options.capture ? "pipe" : "inherit",
      env: {
        ...process.env,
        ...(command === "install" &&
          manager === "yarn@berry" && { YARN_ENABLE_IMMUTABLE_INSTALLS: "false" }),
      },
      ...(command === "execute-local" && {
        env: {
          ...process.env,
          npm_config_update_notifier: "false",
          npm_config_offline: "true",
          COREPACK_ENABLE_NETWORK: "0",
        },
      }),
    },
    throwOnError: true,
  });
}

export const APP_PACKAGE = "admigo-admin";

export function nextSteps(
  project: { root: string; manager: Manager; layout: string },
  directory: string,
  workspace: "member" | "standalone" | undefined,
  source: string,
  task: "dev" | "build",
): { cwd: string; command: string; args: string[] }[] {
  const installation = installStep(project, directory, workspace);
  return [
    { cwd: installation.cwd, ...commandFor(project.manager, "install", installation.args) },
    ...(source === "openapi"
      ? [
          { cwd: directory, ...commandFor(project.manager, "run", ["generate"]) },
          {
            cwd: directory,
            ...commandFor(project.manager, "execute-local", ["msw", "init", "public", "--save"]),
          },
        ]
      : []),
    { cwd: directory, ...commandFor(project.manager, "run", [task]) },
  ];
}

export function installStep(
  project: { root: string; manager: Manager; layout: string },
  directory: string,
  workspace: "member" | "standalone" | undefined,
) {
  if (project.layout === "workspace" && workspace === "member")
    return project.manager === "yarn@berry"
      ? { cwd: directory, args: ["--focus="] }
      : { cwd: project.root, args: [`--focus=${APP_PACKAGE}`] };
  return {
    cwd: directory,
    args:
      project.manager === "pnpm" && project.layout === "workspace" ? ["--ignore-workspace"] : [],
  };
}
