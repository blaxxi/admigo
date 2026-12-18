import { InstallerError } from "../errors.js";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import type { FileWriter } from "../generation/changes.js";
import { dirname, join, resolve } from "node:path";
import { defu } from "defu";
import { createJiti } from "jiti";
import { builders, generateCode, loadFile, parseModule } from "magicast";
import type { ProxifiedModule } from "magicast";
import { resolveConfig } from "@admigo/core";
import type { ConfigOverrides, GeneratedConfig, ResolvedConfig } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { createRestAdapter } from "@admigo/core/openapi";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import type { GraphqlAdapterOptions } from "@admigo/core/graphql";
import type { SourceAdapterOptions } from "../sources/adapters.js";
import type { PostgrestAdapterOptions } from "@admigo/core/postgrest";
import { answerIssues, installationSchema } from "../interview/state.js";
import type { Installation } from "../interview/state.js";
import type { Metadata, ReadPermission } from "../sources/load.js";
import { sourceAdapter } from "../sources/adapters.js";
import { apiUrl, isOriginPath, readOnlyFetch } from "../sources/network.js";
import { detectProject, exists } from "../project/detect.js";
import { replaceGenerated } from "../generation/write.js";
import { format } from "prettier";
import { formattingFor } from "../internal/files.js";
import type { SchemaChange } from "../generation/summary.js";

const CONFIG_FILE = "src/admin.config.ts";
const POLICY_FILE = "src/admin.policy.ts";
const GENERATED_FILE = "src/admin.generated.ts";
const LOCAL_ADMIN = "http://localhost";
const REGENERATE = "`admigo init --refresh --source <kind> --input <schema>`";

export function runtimeMetadata(metadata: Metadata): GeneratedConfig {
  return {
    ...metadata,
    resources: metadata.resources.map(({ source, ...resource }) => {
      if (!source)
        throw new InstallerError(
          "invalid_metadata",
          `${GENERATED_FILE}: resource "${resource.name}" has no source provenance. Regenerate the file with ${REGENERATE} instead of editing it by hand.`,
        );
      return resource;
    }),
  };
}

export async function appDirectory(cwd: string, dir?: string): Promise<string> {
  if (dir) return resolve(cwd, dir);
  for (let path = resolve(cwd); ; path = dirname(path)) {
    if (await exists(join(path, CONFIG_FILE))) return path;
    if ((await exists(join(path, ".git"))) || dirname(path) === path) break;
  }
  const project = await detectProject(cwd);
  const proposed = join(project.root, project.directory);
  if (await exists(join(proposed, CONFIG_FILE))) return proposed;
  throw new InstallerError(
    "config_not_found",
    "No admin.config.ts found. Run inside the generated app or pass --dir.",
  );
}

export interface LoadedConfig {
  readonly directory: string;
  readonly installation: unknown;
  readonly generated: Metadata;
  readonly overrides: ConfigOverrides;
  readonly userOverrides: ConfigOverrides;
  readonly restOptions: RestAdapterOptions | SourceAdapterOptions;
  resolved: ResolvedConfig;
}

export interface LoadedApp extends LoadedConfig {
  readonly installation: Installation;
}

function configModule(directory: string) {
  const jiti = createJiti(join(directory, "package.json"), { moduleCache: false, fsCache: false });
  return {
    jiti,
    config: jiti.import<{
      installation: unknown;
      overrides?: ConfigOverrides;
      restOptions?: RestAdapterOptions | SourceAdapterOptions;
    }>(join(directory, CONFIG_FILE)),
  };
}

export function parseInstallation(installation: unknown): Installation {
  if (installation === undefined)
    throw new InstallerError(
      "invalid_answers",
      `Saved installation answers are missing: ${CONFIG_FILE} has no \`export const installation\`. Write them from the backend schema with ${REGENERATE}.`,
    );
  const parsed = installationSchema.safeParse(installation);
  if (!parsed.success)
    throw new InstallerError(
      "invalid_answers",
      `Saved installation answers are invalid: ${answerIssues(parsed.error)}. Fix these fields in ${CONFIG_FILE} using the expected values shown, then rerun.`,
    );
  return parsed.data;
}

export async function loadInstallation(directory: string): Promise<Installation> {
  return parseInstallation((await configModule(directory).config).installation);
}

function isMetadata(value: unknown): value is Metadata {
  return (
    typeof value === "object" &&
    value !== null &&
    "dataSource" in value &&
    "resources" in value &&
    Array.isArray(value.resources)
  );
}

type ConfigParts = Omit<LoadedConfig, "resolved">;

export type RefreshBase = Omit<LoadedApp, "resolved">;

async function readParts(directory: string, fresh: boolean): Promise<ConfigParts> {
  const module = configModule(directory);
  const { jiti } = module;
  const config = await module.config;
  const { generated } = await jiti.import<{ generated: unknown }>(join(directory, GENERATED_FILE));
  if (!isMetadata(generated) && !fresh)
    throw new InstallerError(
      "invalid_metadata",
      `${GENERATED_FILE} does not export Admigo metadata (\`export const generated = { version, dataSource, resources, operations }\`). Regenerate it with ${REGENERATE}.`,
    );
  const { policy } = (await exists(join(directory, POLICY_FILE)))
    ? await jiti.import<{ policy: ConfigOverrides }>(join(directory, POLICY_FILE))
    : { policy: {} };
  return {
    directory,
    installation: config.installation,
    generated: isMetadata(generated)
      ? generated
      : { version: 1, dataSource: { kind: "rest", baseUrl: "/" }, resources: [], operations: [] },
    overrides: defu(config.overrides ?? {}, policy),
    userOverrides: config.overrides ?? {},
    restOptions: config.restOptions ?? {},
  };
}

export async function loadConfig(directory: string): Promise<LoadedConfig> {
  const parts = await readParts(directory, false);
  return { ...parts, resolved: resolveConfig(runtimeMetadata(parts.generated), parts.overrides) };
}

export async function loadRefreshable(
  directory: string,
  adopted: Installation | undefined,
): Promise<RefreshBase> {
  const parts = await readParts(directory, true);
  return {
    ...parts,
    installation:
      parts.installation === undefined && adopted !== undefined
        ? adopted
        : parseInstallation(parts.installation),
  };
}

export async function loadApp(directory: string): Promise<LoadedApp> {
  const config = await loadConfig(directory);
  return { ...config, installation: parseInstallation(config.installation) };
}

export async function adapterFor(
  app: LoadedConfig,
  permission: ReadPermission = {},
): Promise<DataAdapter> {
  const saved = installationSchema.safeParse(app.installation);
  const kind = saved.success ? saved.data.source.kind : app.resolved.dataSource.kind;
  const { baseUrl } = app.resolved.dataSource;
  const resolved = isOriginPath(baseUrl)
    ? {
        ...app.resolved,
        dataSource: {
          ...app.resolved.dataSource,
          baseUrl: apiUrl(baseUrl, saved.success ? saved.data.defaults.url : LOCAL_ADMIN).href,
        },
      }
    : app.resolved;
  const options = { ...app.restOptions, fetch: readOnlyFetch(permission) };
  if (kind === "postgrest")
    return sourceAdapter("postgrest").create(resolved, options as PostgrestAdapterOptions);
  if (kind === "graphql")
    return sourceAdapter("graphql").create(resolved, options as GraphqlAdapterOptions);
  return createRestAdapter(resolved, options as RestAdapterOptions);
}

export async function markStarShown(directory: string, writer?: FileWriter) {
  const module = await loadFile(join(directory, CONFIG_FILE));
  module.exports.installation.starHintShown = true;
  await replaceGenerated(
    directory,
    CONFIG_FILE,
    await formattedConfig(directory, generateCode(module.$ast).code),
    writer,
  );
}

type SavedDefault = "look" | "favicons";

export async function readSavedDefault(
  directory: string,
  key: SavedDefault,
): Promise<string | undefined> {
  const path = join(directory, CONFIG_FILE);
  if (!(await exists(path))) return undefined;
  const value: unknown = (await loadFile(path)).exports.installation?.defaults?.[key];
  return typeof value === "string" ? value : undefined;
}

export async function writeSavedDefault(directory: string, key: SavedDefault, value: string) {
  const module = await loadFile(join(directory, CONFIG_FILE));
  module.exports.installation.defaults[key] = value;
  await replaceGenerated(
    directory,
    CONFIG_FILE,
    await formattedConfig(directory, generateCode(module.$ast).code),
  );
}

type Editable = Record<string, unknown>;

function isEditable(value: unknown): value is Editable {
  return typeof value === "object" && value !== null;
}

function renameKey(record: unknown, from: string, to: string): boolean {
  if (!isEditable(record) || !(from in record) || to in record) return false;
  record[to] = record[from];
  delete record[from];
  return true;
}

function renameItems(list: unknown, from: string, to: string): boolean {
  if (!Array.isArray(list)) return false;
  let changed = false;
  for (let index = 0; index < list.length; index += 1)
    if (list[index] === from) {
      list[index] = to;
      changed = true;
    }
  return changed;
}

function renameFieldRefs(items: unknown, from: string, to: string): boolean {
  if (!Array.isArray(items)) return false;
  let changed = false;
  for (const item of items)
    if (isEditable(item) && item.field === from) {
      item.field = to;
      changed = true;
    }
  return changed;
}

export interface OverrideEdits {
  readonly change?: SchemaChange;
  readonly exclude?: readonly string[];
}

export function editOverrides(overrides: unknown, edits: OverrideEdits): boolean {
  if (!isEditable(overrides)) return false;
  let changed = false;
  if (edits.exclude?.length) {
    const exclude = Array.isArray(overrides.exclude) ? overrides.exclude : [];
    const missing = edits.exclude.filter((name) => !exclude.includes(name));
    if (missing.length) {
      overrides.exclude = [...exclude, ...missing];
      changed = true;
    }
  }
  const change = edits.change;
  if (!change) return changed;
  const resources = overrides.resources;
  if (!isEditable(resources)) return changed;
  for (const rename of change.resources.renamed) {
    changed = renameKey(resources, rename.from, rename.to) || changed;
    changed = renameItems(overrides.exclude, rename.from, rename.to) || changed;
    changed = renameItems(overrides.order, rename.from, rename.to) || changed;
  }
  for (const [name, fields] of Object.entries(change.fields)) {
    const entry = resources[name];
    if (!isEditable(entry)) continue;
    for (const { from, to } of fields.renamed) {
      changed = renameKey(entry.fields, from, to) || changed;
      changed = renameItems(entry.hiddenFields, from, to) || changed;
      if (Array.isArray(entry.views))
        for (const view of entry.views) {
          if (!isEditable(view)) continue;
          changed = renameItems(view.columns, from, to) || changed;
          if (isEditable(view.query)) {
            changed = renameFieldRefs(view.query.sort, from, to) || changed;
            changed = renameFieldRefs(view.query.filters, from, to) || changed;
          }
        }
    }
  }
  return changed;
}

async function formattedConfig(directory: string, code: string): Promise<string> {
  const path = join(directory, CONFIG_FILE);
  const options = await formattingFor(path);
  return format(code, { ...options, filepath: path });
}

function withKeys(module: ProxifiedModule, name: string, keys: readonly string[]) {
  const target = module.exports[name];
  const missing = keys.filter((key) => target[key] === undefined);
  if (missing.length === 0) return module;
  for (const key of missing) target[key] = builders.raw("null");
  return parseModule(generateCode(module.$ast).code);
}

export async function writeInstallation(
  directory: string,
  installation: unknown,
  adapterOptions?: SourceAdapterOptions,
  writer?: FileWriter,
  edits: OverrideEdits = {},
): Promise<string> {
  let module = await loadFile(join(directory, CONFIG_FILE));
  let changed = false;
  if (edits.change || edits.exclude?.length) {
    try {
      changed = editOverrides(module.exports.overrides, edits);
    } catch {
      changed = false;
    }
  }
  const saved: unknown =
    module.exports.installation === undefined
      ? undefined
      : JSON.parse(JSON.stringify(module.exports.installation));
  if (!isDeepStrictEqual(saved, installation)) {
    module.exports.installation = builders.raw(JSON.stringify(installation));
    changed = true;
  }
  if (adapterOptions) {
    const previous = module.exports.restOptions as SourceAdapterOptions | undefined;
    const next = {
      ...previous,
      ...adapterOptions,
      ...("resources" in adapterOptions &&
        adapterOptions.resources && {
          resources: Object.fromEntries(
            Object.entries(adapterOptions.resources).map(([name, options]) => [
              name,
              {
                ...(previous && "resources" in previous ? previous.resources?.[name] : {}),
                ...options,
              },
            ]),
          ),
        }),
    };
    if (JSON.stringify(previous) !== JSON.stringify(next)) {
      if (!previous) module.exports.restOptions = builders.raw(JSON.stringify(next));
      else {
        module = withKeys(module, "restOptions", Object.keys(next));
        for (const [key, value] of Object.entries(next))
          if (JSON.stringify(previous[key as keyof SourceAdapterOptions]) !== JSON.stringify(value))
            module.exports.restOptions[key] = builders.raw(JSON.stringify(value));
      }
      changed = true;
    }
  }
  if (!changed) {
    if (writer)
      await writer(
        join(directory, CONFIG_FILE),
        await readFile(join(directory, CONFIG_FILE), "utf8"),
      );
    return "";
  }
  return replaceGenerated(
    directory,
    CONFIG_FILE,
    await formattedConfig(directory, generateCode(module.$ast).code),
    writer,
  );
}

export async function savedReadPermission(
  directory: string,
  permission: ReadPermission,
): Promise<ReadPermission> {
  const module = await loadFile(join(directory, CONFIG_FILE));
  const saved = parseInstallation(
    module.exports.installation === undefined
      ? undefined
      : JSON.parse(JSON.stringify(module.exports.installation)),
  );
  return {
    ...permission,
    environment: permission.environment === "production" ? "production" : saved.environment,
    nonProductionOrigin:
      saved.nonProductionOrigin === apiUrl(saved.source.baseUrl, saved.defaults.url).origin
        ? saved.nonProductionOrigin
        : undefined,
  };
}
