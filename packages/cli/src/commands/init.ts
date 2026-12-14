import { relative, resolve } from "node:path";
import { realpath } from "node:fs/promises";
import { collectChanges } from "../generation/changes.js";
import type { FileChange } from "../generation/changes.js";
import { detectProject } from "../project/detect.js";
import { runManager } from "../project/manager.js";
import { standaloneDirectory } from "../project/workspace.js";
import { acquireInstallLock } from "../project/lock.js";
import { installationSchema } from "../interview/state.js";
import type { Installation, SourceKind } from "../interview/state.js";
import type { SourceResult } from "../sources/load.js";
import { appDirectory } from "../config/load.js";
import type { Prompter } from "../interview/run.js";
import { draftInit } from "./init/draft.js";
import type { InitContext } from "./init/draft.js";
import { writeDraft } from "./init/write.js";
import { applyDraft } from "./init/apply.js";
import { selectedRecipe } from "./init/source.js";
import { workspaceMode } from "./init/workspace.js";
import type { NavigationChoice } from "../generation/navigation.js";

export { proposedSource } from "./init/source.js";
export { starHint } from "./init/apply.js";

export interface InitOptions {
  cwd?: string;
  dir?: string;
  source?: SourceKind;
  input?: string;
  baseUrl?: string;
  yes?: boolean;
  refresh?: boolean;
  dryRun?: boolean;
  install?: boolean;
  registerWorkspace?: boolean;
  workspace?: "member" | "standalone";
  starHint?: boolean;
  allowRead?: boolean;
  allowProduction?: boolean;
  environment?: Installation["environment"];
  recipe?: string;
  preset?: string;
  from?: string;
  tarballs?: string;
  accent?: string;
  shell?: string;
  scheme?: string;
  signIn?: string;
  format?: string;
  favicons?: string;
  answers?: Partial<Installation>;
  navigation?: NavigationChoice;
}

export interface InitIO {
  log?: (message: string) => void;
  prompt?: Prompter;
  execute?: typeof runManager;
  plan?: boolean;
  checkSource?: (source: Installation["source"], root: string) => Promise<void>;
}
export interface InitResult {
  directory: string;
  state: Installation;
  generated: SourceResult["generated"];
  summary?: string[];
  applied?: boolean;
}
export interface PlannedInitResult extends InitResult {
  changes: FileChange[];
  kept: string[];
}

export function init(options: InitOptions, io: InitIO & { plan: true }): Promise<PlannedInitResult>;
export function init(options: InitOptions, io?: InitIO): Promise<InitResult | PlannedInitResult>;
export async function init(options: InitOptions, io: InitIO = {}) {
  const originalCwd = resolve(options.cwd ?? process.cwd());
  const cwd = io.plan ? await realpath(originalCwd) : originalCwd;
  const selectedDir = options.dir
    ? resolve(cwd, relative(originalCwd, resolve(originalCwd, options.dir)))
    : undefined;
  const project = await detectProject(cwd);
  const recipe = await selectedRecipe(options, io, cwd, project.root);
  if (
    recipe?.adminDirectory &&
    project.layout !== "workspace" &&
    project.backend === project.root &&
    project.directory === "admin"
  )
    project.directory = recipe.adminDirectory;
  const workspace = options.refresh
    ? undefined
    : await workspaceMode(options, io, project, selectedDir);
  const directory = options.refresh
    ? await appDirectory(cwd, selectedDir)
    : selectedDir
      ? selectedDir
      : workspace === "standalone"
        ? await standaloneDirectory(project)
        : resolve(project.root, project.directory);
  const owner = options.refresh ? "admigo init --refresh" : "admigo init";
  const releases = [await acquireInstallLock(directory, owner)];
  const context: InitContext = {
    options,
    io,
    cwd,
    log: io.log ?? console.log,
    execute: io.execute ?? runManager,
    project,
    workspace,
    recipe,
    lock: async (path) => {
      releases.push(await acquireInstallLock(path, owner));
    },
  };
  try {
    const draft = await draftInit(context, directory);
    if (!io.plan) return await applyDraft(context, draft);
    const captured = collectChanges();
    await writeDraft(context, draft, {
      writer: captured.write,
      edits: { change: draft.review?.change },
    });
    return {
      directory: draft.directory,
      state: installationSchema.parse(draft.state),
      generated: draft.result.generated,
      changes: captured.changes,
      kept: draft.keep,
      ...(draft.review && { summary: draft.review.lines }),
    };
  } finally {
    for (const release of releases.reverse()) await release();
  }
}
