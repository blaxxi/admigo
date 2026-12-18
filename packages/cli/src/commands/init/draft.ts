import { join, relative, resolve } from "node:path";
import { resolveConfig } from "@admigo/core";
import type { ResourceDef } from "@admigo/core";
import { InstallerError } from "../../errors.js";
import type { Project } from "../../project/detect.js";
import type { runManager } from "../../project/manager.js";
import { workspaceCovers } from "../../project/workspace.js";
import { interview, prompts } from "../../interview/run.js";
import { defaults } from "../../interview/state.js";
import type { Installation } from "../../interview/state.js";
import { chooseFormat } from "../../interview/format.js";
import { chooseFavicons } from "../../interview/favicons.js";
import { loadSource, schemaSnapshot } from "../../sources/load.js";
import type { SourceResult } from "../../sources/load.js";
import { loadRecipe } from "../../sources/recipes/load.js";
import type { Recipe } from "../../sources/recipes/types.js";
import { apiUrl, checkedBaseUrl, isLocalUrl } from "../../sources/network.js";
import { deletePolicy, sensitiveMatches } from "../../generation/render.js";
import { schemaChange, staleReferences, summaryLines } from "../../generation/summary.js";
import {
  appSources,
  navigationGaps,
  navigationLines,
  reviewNavigation,
} from "../../generation/navigation.js";
import type { NavigationReview } from "../../generation/navigation.js";
import { assertEmpty } from "../../generation/write.js";
import { proposedAuth } from "../../generation/auth.js";
import { loadRefreshable, runtimeMetadata } from "../../config/load.js";
import type { RefreshBase } from "../../config/load.js";
import { DEFAULT_LOOK } from "../../theme/look.js";
import type { Look, MatchedSite } from "../../theme/look.js";
import { isInside } from "../../internal/files.js";
import { chooseLook, refreshSite } from "./look.js";
import { suggestedStructure } from "../../generation/suggest.js";
import {
  doubledBase,
  isRemote,
  localBackend,
  proposedSource,
  sourceInput,
  sourceRootOf,
} from "./source.js";
import { assertStandalone, membership } from "./workspace.js";
import type { InitIO, InitOptions } from "../init.js";

export interface InitContext {
  readonly options: InitOptions;
  readonly io: InitIO;
  readonly cwd: string;
  readonly log: (message: string) => void;
  readonly execute: typeof runManager;
  readonly project: Project;
  readonly workspace: Installation["workspace"];
  readonly lock: (directory: string) => Promise<void>;
  readonly recipe: Recipe | undefined;
}

export interface RefreshReview {
  readonly change: ReturnType<typeof schemaChange>;
  readonly lines: string[];
  readonly navigation?: NavigationReview;
}

export interface Draft {
  readonly directory: string;
  readonly keep: string[];
  readonly previous: RefreshBase | undefined;
  readonly adopted: boolean;
  readonly state: Installation;
  readonly source: Installation["source"];
  readonly result: SourceResult;
  readonly recipe: Recipe | undefined;
  readonly look: Look;
  readonly site: MatchedSite | undefined;
  readonly exclude: string[];
  readonly review: RefreshReview | undefined;
  readonly interactive: boolean;
}

type SourceOptions = NonNullable<Parameters<typeof loadSource>[1]>;

interface Proposal {
  readonly directory: string;
  readonly keep: string[];
  readonly previous: RefreshBase | undefined;
  readonly adopted: boolean;
  readonly proposal: Installation;
  readonly sourceRoot: string;
  readonly source: Installation["source"];
  readonly recipe: Recipe | undefined;
  readonly sourceOptions: SourceOptions;
  readonly preview: SourceResult | undefined;
}

interface Answers extends Proposal {
  readonly state: Installation;
  readonly chosenUrl: boolean;
  readonly dropped: string[];
  readonly look: Look | undefined;
  readonly site: MatchedSite | undefined;
}

export async function draftInit(context: InitContext, directory: string): Promise<Draft> {
  return loaded(context, await answered(context, await proposed(context, directory)));
}

function keptInputs(options: InitOptions, cwd: string, target: string): string[] {
  return [options.input && !isRemote(options.input) && resolve(cwd, options.input)]
    .filter((path): path is string => Boolean(path))
    .filter((path) => path !== target && isInside(target, path));
}

async function proposed(context: InitContext, directory: string): Promise<Proposal> {
  const { options, cwd, log, project } = context;
  const keep = keptInputs(options, cwd, directory);
  if (!options.refresh) await assertEmpty(directory, keep);
  const fresh = () =>
    defaults(
      isInside(project.root, directory) ? relative(project.root, directory) || "." : ".",
      options.baseUrl ?? "http://localhost:8000",
    );
  const adoptable =
    options.source === undefined
      ? undefined
      : { ...fresh(), source: { ...fresh().source, kind: options.source } };
  const previous = options.refresh ? await loadRefreshable(directory, adoptable) : undefined;
  const adopted = previous !== undefined && previous.installation === adoptable;
  const proposal = previous ? structuredClone(previous.installation) : fresh();
  const sourceRoot = previous ? sourceRootOf(directory, proposal.directory) : project.root;
  if (!previous && !options.source) proposal.source = await proposedSource(project, log);
  const source = {
    ...proposal.source,
    ...(options.source && { kind: options.source }),
    ...(options.input && { input: sourceInput(cwd, options.input) }),
    ...(options.baseUrl && { baseUrl: options.baseUrl }),
    ...(options.recipe && { recipe: options.recipe }),
  };
  if (previous && source.kind !== previous.installation.source.kind)
    throw new InstallerError(
      "source_conflict",
      "Changing source kind requires a new --dir; refresh preserves the existing adapter integration",
    );
  if (
    !options.baseUrl &&
    !previous &&
    ["postgrest", "graphql"].includes(source.kind) &&
    source.input &&
    isRemote(source.input) &&
    isLocalUrl(source.input)
  )
    source.baseUrl = source.input;
  checkedBaseUrl(source.baseUrl);
  proposal.source = source;
  if (options.environment) proposal.environment = options.environment;
  await context.io.checkSource?.(source, sourceRoot);
  const recipe =
    context.recipe ??
    (source.recipe === undefined ? undefined : await loadRecipe(sourceRoot, source.recipe));
  const sourceOptions = {
    root: sourceRoot,
    preferSchemaUrl: !options.baseUrl && !previous,
    mapping:
      previous && "mapping" in previous.restOptions
        ? previous.restOptions.mapping
        : recipe?.mapping,
    recipe,
  };
  const preview =
    !source.input || !isRemote(source.input) ? await loadSource(source, sourceOptions) : undefined;
  if (preview) {
    proposal.defaults.resources = preview.generated.resources.map((resource) => resource.name);
    if (!previous && preview.document !== undefined && options.answers?.auth === undefined) {
      const signIn = proposedAuth(preview.document, preview.generated, recipe?.auth);
      proposal.auth = signIn.auth;
      if (signIn.note !== undefined) log(signIn.note);
    }
    proposal.source.baseUrl = preview.generated.dataSource.baseUrl;
    if (preview.declaredServers?.length)
      log(
        `Schema servers: ${preview.declaredServers.join(", ")}. Development default: ${proposal.source.baseUrl}. Use --base-url to select a different server.`,
      );
  }
  return {
    directory,
    keep,
    previous,
    adopted,
    proposal,
    sourceRoot,
    source,
    recipe,
    sourceOptions,
    preview,
  };
}

async function answered(context: InitContext, proposal: Proposal): Promise<Answers> {
  const { options, io, cwd, log, project } = context;
  const { previous, source } = proposal;
  const suggested = proposal.proposal;
  let { directory, keep } = proposal;
  const asked: Installation = {
    ...suggested,
    ...options.answers,
    source: suggested.source,
    directory: suggested.directory,
    version: 1,
    starHintShown: suggested.starHintShown,
    nonProductionOrigin: suggested.nonProductionOrigin,
  };
  const state = await interview(asked, {
    yes: options.yes,
    saved: Boolean(previous),
    ...(io.prompt && { prompt: io.prompt }),
  });
  if (!previous && state.directory !== suggested.directory) {
    directory = resolve(project.root, state.directory);
    state.directory = isInside(project.root, directory)
      ? relative(project.root, directory).replaceAll("\\", "/") || "."
      : ".";
    if (context.workspace === "standalone")
      await assertStandalone(project, await membership(project, directory));
    await context.lock(directory);
    keep = keptInputs(options, cwd, directory);
    await assertEmpty(directory, keep);
  }
  const chosenUrl = !previous && state.source.baseUrl !== suggested.source.baseUrl;
  if (chosenUrl) {
    checkedBaseUrl(state.source.baseUrl);
    source.baseUrl = state.source.baseUrl;
  }
  const dropped = previous
    ? []
    : asked.defaults.resources.filter((name) => !state.defaults.resources.includes(name));
  if (context.workspace) state.workspace = context.workspace;
  else if (previous && !state.workspace && project.layout === "workspace")
    state.workspace = (await workspaceCovers(project, directory)) ? "member" : "standalone";
  state.sensitiveFields = [
    ...new Set([
      ...defaults(state.directory, state.source.baseUrl).sensitiveFields,
      ...state.sensitiveFields,
    ]),
  ];
  if (
    state.environment === "production" ||
    state.nonProductionOrigin !== apiUrl(state.source.baseUrl, state.defaults.url).origin
  )
    delete state.nonProductionOrigin;
  const look = previous
    ? undefined
    : await chooseLook(
        { ...options, yes: options.yes || Boolean(io.plan) },
        io.prompt,
        state.defaults.look,
        { root: project.root, directory, cwd, log },
      );
  if (look) state.defaults.look = look.scheme;
  const site =
    previous && options.from !== undefined
      ? await refreshSite(options, { cwd, directory, log })
      : undefined;
  if (!previous) {
    const unattended = options.yes || Boolean(io.plan);
    const format = await chooseFormat(
      { yes: unattended, ...(options.format && { format: options.format }) },
      io.prompt,
    );
    if (format !== "browser") state.defaults.format = format;
    state.defaults.favicons = await chooseFavicons(
      {
        yes: unattended,
        ...(options.favicons !== undefined && { favicons: options.favicons }),
        ...(state.defaults.favicons !== undefined && { current: state.defaults.favicons }),
      },
      io.prompt,
    );
  }
  return { ...proposal, directory, keep, state, chosenUrl, dropped, look, site };
}

async function loaded(context: InitContext, answers: Answers): Promise<Draft> {
  const { options, io, log } = context;
  const { previous, state, source, sourceOptions, preview, chosenUrl, directory } = answers;
  const permission = {
    environment: state.environment,
    nonProductionOrigin: state.nonProductionOrigin,
    allowRead: options.allowRead || (!options.yes && !options.refresh && state.liveRead),
    allowProduction:
      options.allowProduction ||
      (!options.yes && !options.refresh && state.environment === "production" && state.liveRead),
  };
  const interactive = !options.yes && !io.plan && Boolean(io.prompt || process.stdin.isTTY);
  let result =
    (!chosenUrl && preview) ||
    (await loadSource(source, {
      ...sourceOptions,
      ...(chosenUrl && { preferSchemaUrl: false }),
      permission,
    }));
  const backend =
    !previous && !options.baseUrl && !chosenUrl
      ? await localBackend(
          result.generated.dataSource.baseUrl,
          permission,
          interactive ? (io.prompt ?? prompts) : undefined,
          log,
        )
      : undefined;
  if (backend) {
    source.baseUrl = backend;
    result = await loadSource(source, { ...sourceOptions, preferSchemaUrl: false, permission });
  }
  state.source.baseUrl = result.generated.dataSource.baseUrl;
  if (
    !previous &&
    !preview &&
    result.document !== undefined &&
    options.answers?.auth === undefined &&
    state.auth === answers.proposal.auth
  ) {
    const signIn = proposedAuth(result.document, result.generated, answers.recipe?.auth);
    if (signIn.auth !== state.auth && signIn.note === undefined)
      log(`Sign-in: the schema declares ${signIn.auth}, so the admin signs in with it.`);
    state.auth = signIn.auth;
    if (signIn.note !== undefined) log(signIn.note);
  }
  if (state.nonProductionOrigin !== apiUrl(state.source.baseUrl, state.defaults.url).origin)
    delete state.nonProductionOrigin;
  const resolved =
    previous && resolveConfig(runtimeMetadata(result.generated), previous.overrides).resources;
  reportSource(state, result, log, { serversUnreported: preview === undefined, resolved });
  if (result.collection) state.source.collection = result.collection;
  const names = result.generated.resources.map((resource) => resource.name);
  const exclude = answers.dropped.filter((name) => names.includes(name));
  state.defaults.resources = names.filter((name) => !exclude.includes(name));
  keepInputsRelative(state, source, answers.sourceRoot, directory, result, log);
  const review =
    previous &&
    resolved &&
    (await reviewRefresh(directory, previous, { generated: result.generated, resolved }));
  if (review) {
    log(
      `Source schema: ${state.source.input ?? state.source.kind}${result.document ? `; the app's ${schemaSnapshot(state.source.kind, result.document).file} is a generated snapshot of it, so edit the source, not the copy` : ""}.`,
    );
    for (const line of review.lines) log(line);
  }
  return {
    directory,
    keep: answers.keep,
    previous,
    adopted: answers.adopted,
    state,
    source,
    result,
    recipe: answers.recipe,
    look: answers.look ?? DEFAULT_LOOK,
    site: answers.site,
    exclude,
    review: review || undefined,
    interactive,
  };
}

function reportSource(
  state: Installation,
  result: SourceResult,
  log: (message: string) => void,
  context: { readonly serversUnreported: boolean; readonly resolved?: readonly ResourceDef[] },
) {
  const { serversUnreported, resolved } = context;
  for (const warning of result.warnings) log(warning);
  const doubled = doubledBase(state.source.baseUrl, result.generated.resources);
  if (doubled !== undefined) log(doubled);
  const hiding = sensitiveMatches(state, result.generated);
  if (hiding.length > 0) log(`Sensitive fields hidden: ${hiding.join(", ")}.`);
  log(deletePolicy(state));
  const reports = result.generated.resources.filter((resource) => resource.kind === "report");
  if (reports.length > 0)
    log(
      `Report data, kept out of navigation for custom pages and dashboards: ${reports.map((resource) => resource.name).join(", ")}.`,
    );
  for (const note of suggestedStructure(result.generated, resolved).notes) log(note);
  if (serversUnreported && result.declaredServers?.length)
    log(
      `Schema servers: ${result.declaredServers.join(", ")}. Development default: ${state.source.baseUrl}.`,
    );
}

function keepInputsRelative(
  state: Installation,
  source: Installation["source"],
  sourceRoot: string,
  directory: string,
  result: SourceResult,
  log: (message: string) => void,
) {
  if (source.input && !isRemote(source.input)) {
    const input = resolve(sourceRoot, source.input);
    if (isInside(sourceRoot, input) && isInside(sourceRoot, directory))
      state.source.input = relative(sourceRoot, input).replaceAll("\\", "/") || ".";
    else if (result.document) {
      const { file } = schemaSnapshot(state.source.kind, result.document);
      log(
        `Local schema lies outside the project; refresh will use the app's ${file} snapshot. Pass --input to import a newer schema.`,
      );
      state.source.input = isInside(sourceRoot, directory)
        ? relative(sourceRoot, join(directory, file)).replaceAll("\\", "/")
        : file;
    } else
      throw new InstallerError(
        "invalid_path",
        "Local code and recipe inputs must be inside the project; choose a project directory with --cwd.",
      );
  }
  if (state.source.recipe && /[\\/]/.test(state.source.recipe)) {
    const recipe = resolve(sourceRoot, state.source.recipe);
    if (!isInside(sourceRoot, recipe))
      throw new InstallerError("invalid_path", "Recipe modules must be inside the project.");
    state.source.recipe = `./${relative(sourceRoot, recipe).replaceAll("\\", "/")}`;
  }
}

async function reviewRefresh(
  directory: string,
  previous: RefreshBase,
  next: {
    readonly generated: SourceResult["generated"];
    readonly resolved: readonly ResourceDef[];
  },
): Promise<RefreshReview> {
  const { generated, resolved } = next;
  const sources = await appSources(directory);
  const change = schemaChange(previous.generated, generated);
  const stale = staleReferences(change, previous.userOverrides, sources);
  const gaps = navigationGaps({ operations: generated.operations, resources: resolved }, sources);
  const navigation = await reviewNavigation(directory, resolved);
  return {
    change,
    lines: [
      ...summaryLines(change, stale, gaps),
      ...(navigation === undefined ? [] : navigationLines(navigation)),
    ],
    ...(navigation && { navigation }),
  };
}
