import type { GeneratedConfig } from "../config/types.js";
import type { ResourceDef } from "../model/index.js";
import { identifier } from "./keys.js";
import type { PostgrestAdapterOptions, TenantMapping } from "./types.js";
import { unsupported } from "../internal/unsupported.js";

export interface TenantJoin {
  readonly alias: string;
  readonly embed: string;
  readonly field: string;
}

function mapping(resource: ResourceDef, opts: PostgrestAdapterOptions): TenantMapping | undefined {
  const scope = opts.scope;
  return scope?.kind === "filter" ? scope.resources?.[resource.name] : undefined;
}

function linked(named: TenantMapping | undefined): named is { readonly through: string } {
  return typeof named === "object" && named !== null;
}

export function scopeField(
  resource: ResourceDef,
  opts: PostgrestAdapterOptions,
): string | undefined {
  const scope = opts.scope;
  if (scope?.kind !== "filter") return undefined;
  const named = mapping(resource, opts);
  if (named === null || linked(named)) return undefined;
  return identifier(named ?? scope.field);
}

export function knowsTenantField(resource: ResourceDef, opts: PostgrestAdapterOptions): boolean {
  const named = mapping(resource, opts);
  const field = scopeField(resource, opts);
  return (
    field === undefined ||
    typeof named === "string" ||
    resource.fields.some((candidate) => candidate.name === field)
  );
}

function tenantJoins(
  resources: readonly ResourceDef[],
  opts: PostgrestAdapterOptions,
): ReadonlyMap<string, TenantJoin> {
  const byName = new Map(resources.map((resource) => [resource.name, resource]));
  const joins = new Map<string, TenantJoin>();
  for (const resource of resources) {
    const named = mapping(resource, opts);
    if (!linked(named)) continue;
    const through = byName.get(named.through);
    if (through === undefined)
      unsupported(`Unknown linking resource in tenant scope: ${named.through}`);
    const field = scopeField(through, opts);
    if (field === undefined)
      unsupported(`Linking resource ${through.name} has no tenant column in tenant scope`);
    const embed = identifier(through.path.replace(/^\//, ""));
    joins.set(resource.name, { alias: identifier(`${embed}_tenant`), embed, field });
  }
  return joins;
}

export function validateScope(
  config: Pick<GeneratedConfig, "resources" | "operations">,
  opts: PostgrestAdapterOptions,
): ReadonlyMap<string, TenantJoin> {
  const scope = opts.scope;
  if (scope?.kind !== "filter") return new Map();
  const resources = new Set(config.resources.map((resource) => resource.name));
  for (const name of Object.keys(scope.resources ?? {})) {
    if (!resources.has(name)) unsupported(`Unknown resource in tenant scope: ${name}`);
  }
  for (const [name, argument] of Object.entries(scope.rpc ?? {})) {
    if (argument === undefined) continue;
    const operation = config.operations.find(
      (operation) => operation.id === name && operation.path.startsWith("/rpc/"),
    );
    if (!operation) unsupported(`Unknown RPC in tenant scope: ${name}`);
    if (argument === null) continue;
    identifier(argument);
    if (!operation.body?.fields.some((field) => field.name === argument))
      unsupported(`Tenant argument ${argument} is missing from RPC ${name}`);
  }
  for (const resource of config.resources) {
    const field = scopeField(resource, opts);
    if (field !== undefined && !knowsTenantField(resource, opts))
      unsupported(`Tenant field ${field} is missing from ${resource.name}`);
  }
  return tenantJoins(config.resources, opts);
}
