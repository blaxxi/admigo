import { InstallerError } from "../errors.js";
import { readFile } from "node:fs/promises";
import type { FileWriter } from "../generation/changes.js";
import { dirname, join, resolve } from "node:path";
import { defu } from "defu";
import { createJiti } from "jiti";
import { generateCode, loadFile } from "magicast";
import { resolveConfig } from "@admigo/core";
import type { ConfigOverrides, GeneratedConfig, ResolvedConfig } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { createRestAdapter } from "@admigo/core/openapi";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import type { GraphqlAdapterOptions } from "@admigo/core/graphql";
import type { SourceAdapterOptions } from "../sources/adapters.js";
import type { PostgrestAdapterOptions } from "@admigo/core/postgrest";
import { installationSchema } from "../interview/state.js";
import type { Installation } from "../interview/state.js";
import type { Metadata, ReadPermission } from "../sources/load.js";
import { sourceAdapter } from "../sources/adapters.js";
import { apiUrl, readOnlyFetch } from "../sources/network.js";
import { detectProject, exists } from "../project/detect.js";
import { replaceGenerated } from "../generation/write.js";
import { format, resolveConfig as resolvePrettier } from "prettier";
import type { SchemaChange } from "../generation/summary.js";

export function runtimeMetadata(metadata: Metadata): GeneratedConfig {
  return {
    ...metadata,
    resources: metadata.resources.map(({ source, ...resource }) => {
      if (!source) throw new Error(`Missing provenance for ${resource.name}`);
      return resource;
    }),
  };
}

export async function appDirectory(cwd: string, dir?: string): Promise<string> {
  if (dir) return resolve(cwd, dir);
  for (let path = resolve(cwd); ; path = dirname(path)) {
    if (await exists(join(path, "src/admin.config.ts"))) return path;
    if ((await exists(join(path, ".git"))) || dirname(path) === path) break;
  }
  const project = await detectProject(cwd);
  const proposed = join(project.root, project.directory);
  if (await exists(join(proposed, "src/admin.config.ts"))) return proposed;
  throw new InstallerError(
    "config_not_found",
    "No admin.config.ts found. Run inside the generated app or pass --dir.",
  );
}

export interface LoadedApp {
  readonly directory: string;
  readonly installation: Installation;
  readonly generated: Metadata;
  readonly overrides: ConfigOverrides;
  readonly userOverrides: ConfigOverrides;
  readonly restOptions: RestAdapterOptions | SourceAdapterOptions;
  resolved: ResolvedConfig;
}

function configModule(directory: string) {
  const jiti = createJiti(join(directory, "package.json"), { moduleCache: false, fsCache: false });
  return {
    jiti,
    config: jiti.import<{
      installation: unknown;
      overrides?: ConfigOverrides;
      restOptions?: RestAdapterOptions | SourceAdapterOptions;
    }>(join(directory, "src/admin.config.ts")),
  };
}

function parsedInstallation(installation: unknown): Installation {
  const parsed = installationSchema.safeParse(installation);
  if (!parsed.success)
    throw new InstallerError(
      "invalid_answers",
      "Saved installation answers are invalid. Review admin.config.ts.",
    );
  return parsed.data;
}

export async function loadInstallation(directory: string): Promise<Installation> {
  return parsedInstallation((await configModule(directory).config).installation);
}

export async function loadApp(directory: string): Promise<LoadedApp> {
  const module = configModule(directory);
  const { jiti } = module;
  const config = await module.config;
  const { generated } = await jiti.import<{ generated: Metadata }>(
    join(directory, "src/admin.generated.ts"),
  );
  const installation = parsedInstallation(config.installation);
  const { policy } = await jiti.import<{ policy: ConfigOverrides }>(
    join(directory, "src/admin.policy.ts"),
  );
  const overrides = defu(config.overrides ?? {}, policy);
  return {
    directory,
    installation,
    generated,
    overrides,
    userOverrides: config.overrides ?? {},
    restOptions: config.restOptions ?? {},
    resolved: resolveConfig(runtimeMetadata(generated), overrides),
  };
}

export async function adapterFor(
  app: LoadedApp,
  permission: ReadPermission = {},
): Promise<DataAdapter> {
  const kind = app.installation.source.kind;
  const options = { ...app.restOptions, fetch: readOnlyFetch(permission) };
  if (kind === "postgrest")
    return sourceAdapter(kind).create(app.resolved, options as PostgrestAdapterOptions);
  if (kind === "graphql")
    return sourceAdapter(kind).create(app.resolved, options as GraphqlAdapterOptions);
  return createRestAdapter(app.resolved, options as RestAdapterOptions);
}

export async function markStarShown(directory: string, writer?: FileWriter) {
  const module = await loadFile(join(directory, "src/admin.config.ts"));
  module.exports.installation.starHintShown = true;
  await replaceGenerated(
    directory,
    "src/admin.config.ts",
    await formattedConfig(directory, generateCode(module.$ast).code),
    writer,
  );
}

type SavedDefault = "look" | "favicons";

export async function readSavedDefault(
  directory: string,
  key: SavedDefault,
): Promise<string | undefined> {
  const path = join(directory, "src/admin.config.ts");
  if (!(await exists(path))) return undefined;
  const value: unknown = (await loadFile(path)).exports.installation?.defaults?.[key];
  return typeof value === "string" ? value : undefined;
}

export async function writeSavedDefault(directory: string, key: SavedDefault, value: string) {
  const module = await loadFile(join(directory, "src/admin.config.ts"));
  module.exports.installation.defaults[key] = value;
  await replaceGenerated(
    directory,
    "src/admin.config.ts",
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
  const path = join(directory, "src/admin.config.ts");
  const options = (await resolvePrettier(path)) ?? {};
  return format(code, { ...options, filepath: path });
}

export async function writeInstallation(
  directory: string,
  installation: unknown,
  adapterOptions?: SourceAdapterOptions,
  writer?: FileWriter,
  edits: OverrideEdits = {},
): Promise<string> {
  const module = await loadFile(join(directory, "src/admin.config.ts"));
  let changed = false;
  if (edits.change || edits.exclude?.length) {
    try {
      changed = editOverrides(module.exports.overrides, edits);
    } catch {
      changed = false;
    }
  }
  if (JSON.stringify(module.exports.installation) !== JSON.stringify(installation)) {
    module.exports.installation = installation;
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
      if (!previous) module.exports.restOptions = next;
      else
        for (const [key, value] of Object.entries(next))
          if (JSON.stringify(previous[key as keyof SourceAdapterOptions]) !== JSON.stringify(value))
            module.exports.restOptions[key] = value;
      changed = true;
    }
  }
  if (!changed) {
    if (writer)
      await writer(
        join(directory, "src/admin.config.ts"),
        await readFile(join(directory, "src/admin.config.ts"), "utf8"),
      );
    return "";
  }
  return replaceGenerated(
    directory,
    "src/admin.config.ts",
    await formattedConfig(directory, generateCode(module.$ast).code),
    writer,
  );
}

export async function savedReadPermission(
  directory: string,
  permission: ReadPermission,
): Promise<ReadPermission> {
  const module = await loadFile(join(directory, "src/admin.config.ts"));
  const result = installationSchema.safeParse(
    JSON.parse(JSON.stringify(module.exports.installation)),
  );
  if (!result.success)
    throw new InstallerError(
      "invalid_answers",
      "Saved installation answers are invalid. Review admin.config.ts.",
    );
  const saved = result.data;
  return {
    ...permission,
    environment: permission.environment === "production" ? "production" : saved.environment,
    nonProductionOrigin:
      saved.nonProductionOrigin === apiUrl(saved.source.baseUrl, saved.defaults.url).origin
        ? saved.nonProductionOrigin
        : undefined,
  };
}
