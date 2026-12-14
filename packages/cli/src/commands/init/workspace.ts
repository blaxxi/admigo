import { relative } from "node:path";
import { InstallerError } from "../../errors.js";
import type { Project } from "../../project/detect.js";
import { coveringPattern, standaloneDirectory } from "../../project/workspace.js";
import { prompts } from "../../interview/run.js";
import type { Installation } from "../../interview/state.js";
import type { InitIO, InitOptions } from "../init.js";

export async function membership(project: Project, directory: string): Promise<string | undefined> {
  const pattern = await coveringPattern(project, directory);
  return pattern === undefined
    ? undefined
    : `${relative(project.root, directory).replaceAll("\\", "/")} is matched by the workspace pattern ${JSON.stringify(pattern)}`;
}

export async function assertStandalone(
  project: Project,
  covered: string | undefined,
): Promise<void> {
  if (covered === undefined) return;
  const outside = relative(project.root, await standaloneDirectory(project)).replaceAll("\\", "/");
  throw new InstallerError(
    "workspace_conflict",
    `${covered}, so it can only install as a workspace member. Choose a folder outside the workspace patterns (--dir ${outside}) or pass --workspace member.`,
  );
}

export async function workspaceMode(
  options: InitOptions,
  io: InitIO,
  project: Project,
  selected: string | undefined,
): Promise<Installation["workspace"]> {
  if (project.layout !== "workspace") return undefined;
  const covered = selected === undefined ? undefined : await membership(project, selected);
  if (options.workspace === "standalone") await assertStandalone(project, covered);
  if (options.workspace) return options.workspace;
  if (covered !== undefined) {
    (io.log ?? console.log)(
      `${covered}, so it installs as a workspace member. Choose a folder outside the workspace patterns for a standalone app.`,
    );
    return "member";
  }
  const fallback =
    project.manager === "yarn" || project.manager === "bun" ? "standalone" : "member";
  if (options.yes || io.plan || (!io.prompt && !process.stdin.isTTY)) return fallback;
  const answer = await (io.prompt ?? prompts).select(
    "This repository is a workspace. How should the admin app install?",
    [
      {
        value: "member",
        label: "As a workspace package; installs only the admin's own dependencies",
      },
      {
        value: "standalone",
        label: "Standalone with its own lockfile, outside the workspace globs",
      },
    ],
    fallback,
  );
  return answer === "standalone" ? "standalone" : "member";
}
