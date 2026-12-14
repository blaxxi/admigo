import type { ResolvedConfig } from "../config/types.js";
import type { FieldDef, ResourceDef, Roles } from "../model/index.js";

function admits(roles: Roles | undefined, role: string | undefined): boolean {
  return roles === undefined || (role !== undefined && roles.includes(role));
}

function scopedField(field: FieldDef, role: string | undefined): FieldDef | undefined {
  const { access, ...rest } = field;
  if (access === undefined) return field;
  if (!admits(access.read, role)) return undefined;
  return admits(access.update, role) ? rest : { ...rest, readOnly: true };
}

function scopedResource(def: ResourceDef, role: string | undefined): ResourceDef | undefined {
  const { access, ...rest } = def;
  if (!admits(access?.read, role)) return undefined;
  return {
    ...rest,
    fields: def.fields.flatMap((field) => scopedField(field, role) ?? []),
    operations: {
      ...def.operations,
      create: def.operations.create && admits(access?.create, role),
      update: def.operations.update && admits(access?.update, role),
      delete: def.operations.delete && admits(access?.delete, role),
    },
  };
}

export function hasAccessRules(config: Pick<ResolvedConfig, "resources">): boolean {
  return config.resources.some(
    (def) => def.access !== undefined || def.fields.some((field) => field.access !== undefined),
  );
}

export function scopedConfig<C extends ResolvedConfig>(config: C, role: string | undefined): C {
  const resources = config.resources.flatMap((def) => scopedResource(def, role) ?? []);
  const kept = new Map(resources.map((def) => [def.name, def]));
  const access = new Map(config.resources.map((def) => [def.name, def.access]));
  const actions = config.actions.filter(
    (action) =>
      action.resource === undefined ||
      (kept.has(action.resource) &&
        admits(access.get(action.resource)?.actions?.[action.operationId], role)),
  );
  return { ...config, resources, actions };
}
