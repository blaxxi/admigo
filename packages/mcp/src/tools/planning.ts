import { resolve } from "node:path";
import { z } from "zod";
import {
  commandFor,
  describeMetadata,
  detectProject,
  init,
  InstallerError,
  loadApp,
  nextSteps,
  recipeNames,
} from "@admigo/cli/operations";
import type { InitOptions } from "@admigo/cli/operations";
import * as schemas from "../schemas.js";
import { localPath } from "../paths.js";
import { summarizeChanges } from "../plans.js";
import { LOCAL_READ } from "../session.js";
import type { Session } from "../session.js";

const RESOURCE_LIMIT = 100;
const NAME_LIMIT = 80;
const LOG_LIMIT = 40;
const LOG_LENGTH = 500;
const SUMMARY_LIMIT = 200;

export function planningTools(session: Session): void {
  const { root, plans, tool, app } = session;
  tool(
    "plan",
    "Prepare installer changes; set refresh to update an existing app. Show changes to the user before apply, including the warnings that explain each resource role, parent, title field and related-list page size the plan writes. When the refresh summary says display.navigation breaks the menu rules, plan again with navigation: rewrite (or drop) and show the user the diff of that file. No packages are installed.",
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    schemas.planning,
    schemas.plan,
    (args) => plan(session, args),
  );
  tool(
    "read_plan_file",
    "Inspect a planned file before apply, in chunks of up to 8192 characters. The path may be absolute or relative to the project or the app directory. Offsets count UTF-16 code units.",
    LOCAL_READ,
    z.strictObject({
      planId: z.string(),
      path: z.string(),
      offset: z.number().int().nonnegative().default(0),
    }),
    z.object({ text: z.string(), nextOffset: z.number(), done: z.boolean() }),
    async ({ planId, path, offset }) => plans.read(planId, path, offset, root),
  );
  tool(
    "describe_resources",
    "List resources, or show one resource's fields, relations and operations with their params, from a pending plan (planId) or the installed app. Use instead of reading admin.generated.ts.",
    LOCAL_READ,
    schemas.location.extend({ planId: z.string().optional(), resource: z.string().optional() }),
    schemas.description,
    async ({ dir, planId, resource }) => {
      const metadata = planId ? plans.metadata(planId) : (await loadApp(await app(dir))).resolved;
      return schemas.description.parse(
        describeMetadata(metadata as Parameters<typeof describeMetadata>[0], resource),
      );
    },
  );
  tool(
    "apply",
    "Apply a reviewed, one-use plan from this session. Rejects expired plans and changed files.",
    { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    z.strictObject({ planId: z.string() }),
    z.object({ directory: z.string(), files: z.array(z.string()) }),
    ({ planId }) => plans.apply(planId),
  );
}

async function plan(
  { root, plans, app, siteSource }: Session,
  args: z.output<typeof schemas.planning>,
) {
  const { refresh } = args;
  const dir = refresh ? await app(args.dir) : args.dir && (await localPath(root, args.dir));
  if (!refresh && !args.answers)
    throw new InstallerError("answers_required", "Installation answers are required");
  const logs: string[] = [];
  const { look, ...rest } = args;
  const site = look === undefined ? undefined : await siteSource(look.from);
  const options: InitOptions = {
    ...rest,
    cwd: root,
    dir,
    yes: true,
    refresh,
    install: false,
    starHint: false,
    allowRead: site?.allowRead ?? false,
    allowProduction: false,
    ...(site && { from: site.from }),
  };
  const result = await init(options, {
    plan: true,
    log: (text) => {
      if (logs.length < LOG_LIMIT)
        logs.push(
          text.length > LOG_LENGTH ? "Large change omitted; inspect the planned files." : text,
        );
    },
    checkSource: async (source, sourceRoot) => {
      await localPath(root, sourceRoot);
      if (source.input) {
        if (/^[a-z][a-z0-9+.-]*:\/\//i.test(source.input))
          throw new InstallerError("invalid_path", "Use a local source snapshot");
        await localPath(root, resolve(sourceRoot, source.input));
      }
      if (source.recipe && !recipeNames.some((recipe) => recipe === source.recipe))
        throw new InstallerError("invalid_path", "Use a local source snapshot");
    },
  });
  for (const change of result.changes) await localPath(root, change.path);
  const project = await detectProject(root);
  const { resources } = result.generated;
  return {
    ...plans.add(result.changes, result.directory, !refresh, result.kept, result.generated),
    directory: result.directory,
    resources: resources
      .slice(0, RESOURCE_LIMIT)
      .map((resource) => resource.name.slice(0, NAME_LIMIT)),
    resourceCount: resources.length,
    resourcesTruncated:
      resources.length > RESOURCE_LIMIT ||
      resources.some((resource) => resource.name.length > NAME_LIMIT),
    installationPath: resolve(result.directory, "src/admin.config.ts"),
    changes: summarizeChanges(result.changes),
    warnings: logs,
    ...(result.summary && { summary: result.summary.slice(0, SUMMARY_LIMIT) }),
    nextSteps: nextSteps(
      project,
      result.directory,
      result.state.workspace,
      result.state.source.kind,
      "build",
    ).map(({ cwd, command, args }) => `in ${cwd}: ${[command, ...args].join(" ")}`),
    optionalSteps: [
      commandFor(project.manager, "add", ["-D", "playwright", "@axe-core/playwright"]),
      commandFor(project.manager, "execute-local", ["playwright", "install", "chromium"]),
    ].map((command) => [command.command, ...command.args].join(" ")),
  };
}
