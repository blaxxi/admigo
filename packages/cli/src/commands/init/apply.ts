import { dirname, join } from "node:path";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { glob } from "tinyglobby";
import { validateConfig } from "@admigo/core";
import { InstallerError } from "../../errors.js";
import { exists } from "../../project/detect.js";
import { installStep, nextSteps } from "../../project/manager.js";
import { prompts } from "../../interview/run.js";
import { installationSchema } from "../../interview/state.js";
import { backendSetting } from "../../generation/render.js";
import { adapterFor, loadApp, markStarShown, runtimeMetadata } from "../../config/load.js";
import type { OverrideEdits } from "../../config/load.js";
import { writeDraft } from "./write.js";
import type { Draft, InitContext, RefreshReview } from "./draft.js";
import type { InitResult } from "../init.js";

export const starHint =
  "If Admigo saved you time, a star helps others find it: https://github.com/blaxxi/admigo";

const LOCKFILES = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"];
const REFRESHED_FILES = [
  "package.json",
  "src/admin.config.ts",
  "src/admin.generated.ts",
  "src/admin.policy.ts",
  "openapi.json",
  "schema.graphql",
  "schema.json",
  "orval.config.ts",
];

interface Decision {
  readonly install: boolean;
  readonly edits: OverrideEdits;
}

export async function applyDraft(context: InitContext, draft: Draft): Promise<InitResult> {
  const { previous, review } = draft;
  if (previous === undefined || review === undefined)
    return applied(context, draft, {
      install: context.options.install !== false,
      edits: { exclude: [] },
    });
  const decision = await refreshDecision(context, draft.interactive, review);
  if (decision === undefined)
    return {
      directory: draft.directory,
      state: installationSchema.parse(previous.installation),
      generated: previous.generated,
      summary: review.lines,
      applied: false,
    };
  return applied(context, draft, decision);
}

async function applied(
  context: InitContext,
  draft: Draft,
  decision: Decision,
): Promise<InitResult> {
  const install = await written(context, draft, decision);
  await finish(context, draft, install);
  return {
    directory: draft.directory,
    state: installationSchema.parse(draft.state),
    generated: draft.result.generated,
    ...(draft.review && { summary: draft.review.lines, applied: true }),
  };
}

async function refreshDecision(
  context: InitContext,
  interactive: boolean,
  review: RefreshReview,
): Promise<Decision | undefined> {
  const { options, io, log } = context;
  const ask = (message: string) => (io.prompt ?? prompts).confirm(message);
  if (options.dryRun) {
    log("Dry run: nothing written.");
    return undefined;
  }
  if (!options.yes && !(interactive && (await ask("Apply these changes?")))) {
    log("Nothing written. Review the summary above, then run init --refresh --yes to apply it.");
    return undefined;
  }
  const exclude: string[] = [];
  if (interactive)
    for (const name of review.change.resources.added)
      if (!(await ask(`Add the new resource ${name} to the admin?`))) exclude.push(name);
  const renames = [
    ...review.change.resources.renamed.map((rename) => `resource ${rename.from} -> ${rename.to}`),
    ...Object.entries(review.change.fields).flatMap(([name, fields]) =>
      fields.renamed.map((rename) => `${name}.${rename.from} -> ${rename.to}`),
    ),
  ];
  const rewrite =
    renames.length > 0 &&
    (!interactive || (await ask(`Treat ${renames.join(", ")} as renames and rewrite overrides?`)));
  const install =
    options.install === true ||
    (options.install === undefined &&
      interactive &&
      (await ask("Install dependencies and regenerate API types now?")));
  return { install, edits: { exclude, ...(rewrite && { change: review.change }) } };
}

async function checkpoint(paths: string[], trees: string[] = []) {
  for (const tree of trees)
    if (await exists(tree))
      paths.push(...(await glob("**/*", { cwd: tree, absolute: true, dot: true })));
  const saved = await Promise.all(
    [...new Set(paths)].map(async (path) => ({
      path,
      content: (await exists(path)) ? await readFile(path) : undefined,
    })),
  );
  return async () => {
    for (const tree of trees) await rm(tree, { recursive: true, force: true });
    for (const { path, content } of saved)
      if (content) {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, content);
      } else await rm(path, { force: true });
  };
}

async function written(context: InitContext, draft: Draft, decision: Decision): Promise<boolean> {
  const { log, execute, project } = context;
  const { directory, previous, source, state } = draft;
  let install = decision.install;
  const existed = await exists(directory);
  const restore = await checkpoint(
    [
      ...draft.keep,
      ...LOCKFILES.flatMap((name) => [join(project.root, name), join(directory, name)]),
      ...(previous ? REFRESHED_FILES.map((name) => join(directory, name)) : []),
    ],
    previous ? [join(directory, "src/shared/api"), join(directory, "public")] : [],
  );
  const installation = installStep(project, directory, state.workspace);
  let undoWorkspace: (() => Promise<void>) | undefined;
  try {
    const registration = await writeDraft(context, draft, { edits: decision.edits });
    if (registration === false) {
      install = false;
      log(
        "Installation deferred. Run init --refresh --register-workspace to confirm registration and install this app.",
      );
    } else undoWorkspace = registration;
    if (install) {
      await execute(project.manager, installation.cwd, "install", installation.args);
      if (source.kind === "openapi") {
        await execute(project.manager, directory, "run", ["generate"]);
        await execute(project.manager, directory, "execute-local", [
          "msw",
          "init",
          "public",
          "--save",
        ]);
      }
    }
  } catch (error) {
    await undoWorkspace?.();
    if (!previous) {
      await rm(directory, { recursive: true, force: true });
      if (existed) await mkdir(directory);
    }
    await restore();
    log(
      `Rolled back ${previous ? "metadata changes" : "created app files"} and workspace manifests after failure. ${previous ? "Rerun init --refresh" : "Rerun init with the same options"}; use --no-install to inspect files before installing.`,
    );
    throw error;
  }
  return install;
}

async function finish(context: InitContext, draft: Draft, install: boolean) {
  const { options, log, project } = context;
  const { directory, previous, state } = draft;
  log(`${previous ? "Refreshed" : "Created"} ${directory} (${project.layout}, ${project.manager})`);
  if (!previous) log(backendSetting(state));
  if (!install)
    log(
      `Next steps:\n${nextSteps(project, directory, state.workspace, draft.source.kind, "dev")
        .map(({ cwd, command, args }) => `in ${cwd}: ${[command, ...args].join(" ")}`)
        .join("\n")}`,
    );
  const showStar =
    install &&
    !options.yes &&
    !options.refresh &&
    options.starHint !== false &&
    Boolean(process.stdout.isTTY) &&
    (!process.env.CI || process.env.CI === "false") &&
    !state.starHintShown;
  if (showStar) {
    await markStarShown(directory);
    log(starHint);
  }
  if (previous) await assertOverridesMatch(directory, log);
}

async function assertOverridesMatch(directory: string, log: (message: string) => void) {
  const app = await loadApp(directory);
  const issues = validateConfig(app.resolved, {
    adapter: await adapterFor(app),
    overrides: app.overrides,
    generated: runtimeMetadata(app.generated),
  })
    .filter((issue) =>
      /^override\.|\.unknown(?:Field|Column|SortField|FilterField)$/.test(issue.code),
    )
    .map((issue) => `${issue.code}: ${issue.path}: ${issue.message}`);
  if (issues.length === 0) return;
  for (const issue of issues) log(issue);
  throw new InstallerError(
    "validation_failed",
    `Refreshed, but ${issues.length} settings in admin.config.ts no longer match the schema. Fix them and run admigo validate.`,
    { diagnostics: issues },
  );
}
