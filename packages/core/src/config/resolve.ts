import { union } from "es-toolkit/array";
import { omit } from "es-toolkit/object";
import { listedFields, wholeFields } from "./whole-fields.js";
import { resolveActions } from "./actions.js";
import type {
  DocumentDef,
  OperationDef,
  FieldDef,
  RelationDef,
  RelationSettings,
  ResourceDef,
} from "../model/index.js";
import { nativeBulkOperationIds } from "../operations/native-bulk.js";
import { withoutUndefined } from "../internal/defined.js";
import { AdminError } from "../errors.js";
import { parseConfigOverrides, parseGeneratedConfig } from "./parse.js";
import { isManualResource } from "./schema.js";
import { dataSourceProblem } from "./data-source.js";
import { refineField } from "./semantics.js";
import type { ResolvedOperationId, ResolvedResourceName } from "./names.js";
import type {
  ConfigOverrides,
  DataSource,
  DataSourceOverride,
  DocumentOverride,
  FieldOverride,
  ManualResource,
  ResolvedConfig,
  ResourceOverride,
} from "./types.js";
import type { FieldSurface, ResourceListing } from "../model/resource.js";
import { labelFromName } from "../primitives/name.js";
import { ownEntry } from "../internal/own-entry.js";

function ownResourceOverride(
  overrides: ConfigOverrides["resources"],
  name: string,
): ResourceOverride | undefined {
  const entry = ownEntry(overrides, name);
  return entry === undefined || isManualResource(entry) ? undefined : entry;
}

function applyRelations(
  relations: readonly RelationDef[],
  excluded: ReadonlySet<string>,
  overrides: ResourceOverride["relations"],
): RelationDef[] {
  return relations
    .filter((r) => !excluded.has(r.resource))
    .filter((r) => ownEntry(overrides, r.name)?.hidden !== true)
    .map((r) => {
      const entry = ownEntry(overrides, r.name);
      return {
        ...r,
        ...(entry?.label !== undefined && { label: entry.label }),
        ...(entry?.columns !== undefined && { columns: entry.columns }),
        ...(entry?.showEmpty !== undefined && { showEmpty: entry.showEmpty }),
        ...(entry?.filters !== undefined && { filters: entry.filters }),
        ...(entry?.search !== undefined && { search: entry.search }),
        ...(entry?.inline !== undefined && { inline: entry.inline }),
        ...(entry?.pageSize !== undefined && { pageSize: entry.pageSize }),
        ...(entry?.moreLabel !== undefined && { moreLabel: entry.moreLabel }),
        ...(entry?.summary !== undefined && { summary: entry.summary }),
        ...(entry?.empty !== undefined && { empty: entry.empty }),
        ...(entry?.param !== undefined && { param: entry.param }),
        ...(entry?.url !== undefined && { url: entry.url }),
      };
    });
}

function undeclaredSettings(
  relations: readonly RelationDef[],
  overrides: ResourceOverride["relations"],
): Readonly<Record<string, RelationSettings>> | undefined {
  const declared = new Set(relations.map((relation) => relation.name));
  const settings = Object.entries(overrides ?? {}).flatMap(([name, entry]) => {
    if (declared.has(name) || entry === undefined) return [];
    const rest = omit(entry, ["hidden"]);
    return Object.keys(rest).length === 0 ? [] : [[name, rest] as const];
  });
  return settings.length === 0 ? undefined : Object.fromEntries(settings);
}

const PATH_SEPARATOR = ".";
const ITEMS_SEGMENT = "[]";

function pathOf(name: string): readonly string[] {
  return name
    .split(PATH_SEPARATOR)
    .flatMap((part) =>
      part.endsWith(ITEMS_SEGMENT) ? [part.slice(0, -ITEMS_SEGMENT.length), ITEMS_SEGMENT] : [part],
    );
}

function withoutPath(field: FieldDef, path: readonly string[]): FieldDef {
  const [head, ...rest] = path;
  if (head === undefined) return field;
  const prune = (children: readonly FieldDef[]) =>
    rest.length === 0
      ? children.filter((child) => child.name !== head)
      : children.map((child) => (child.name === head ? withoutPath(child, rest) : child));
  const items = field.items;
  return {
    ...field,
    ...(field.fields !== undefined && { fields: prune(field.fields) }),
    ...(items?.fields !== undefined && { items: { ...items, fields: prune(items.fields) } }),
  };
}

function atPath(field: FieldDef, path: readonly string[], entry: FieldOverride): FieldDef {
  const [head, ...rest] = path;
  if (head === undefined) return overridden(field, entry);
  if (head === ITEMS_SEGMENT)
    return field.items === undefined
      ? field
      : { ...field, items: atPath(field.items, rest, entry) };
  const reach = (children: readonly FieldDef[]) =>
    rest.length === 0 && entry.type !== undefined && !children.some((child) => child.name === head)
      ? [...children, addedField(head, entry, entry.type)]
      : children.map((child) => (child.name === head ? atPath(child, rest, entry) : child));
  const items = field.items;
  return {
    ...field,
    ...(field.fields !== undefined && { fields: reach(field.fields) }),
    ...(items?.fields !== undefined && { items: { ...items, fields: reach(items.fields) } }),
  };
}

function nestedOverrides(
  field: FieldDef,
  overrides: Readonly<Record<string, FieldOverride>> | undefined,
): FieldDef {
  return Object.entries(overrides ?? {})
    .map(([name, entry]) => [pathOf(name), entry] as const)
    .filter(([[head, ...rest]]) => head === field.name && rest.length > 0)
    .reduce((current, [[, ...rest], entry]) => atPath(current, rest, entry), field);
}

function overridden(field: FieldDef, entry: FieldOverride | undefined): FieldDef {
  if (entry === undefined) return field;
  const { relation, ...rest } = entry;
  const merged: FieldDef = {
    ...field,
    ...withoutUndefined(rest),
    ...(rest.invert === true &&
      rest.default === undefined &&
      typeof field.default === "boolean" && { default: !field.default }),
    name: field.name,
  };
  if (relation === null) {
    const { relation: _dropped, ...plain } = merged;
    void _dropped;
    return plain;
  }
  return relation === undefined ? merged : { ...merged, relation };
}

const DERIVED_ABSENT: readonly FieldSurface[] = ["create", "update"];

function addedFields(
  fields: readonly FieldDef[],
  overrides: ResourceOverride["fields"],
): FieldDef[] {
  const known = new Set(fields.map((field) => field.name));
  return Object.entries(overrides ?? {}).flatMap(([name, entry]) => {
    if (
      known.has(name) ||
      entry.type === undefined ||
      name.includes(PATH_SEPARATOR) ||
      name.endsWith(ITEMS_SEGMENT)
    )
      return [];
    return [addedField(name, entry, entry.type)];
  });
}

function addedField(name: string, entry: FieldOverride, type: FieldDef["type"]): FieldDef {
  const { relation, ...rest } = entry;
  return {
    name,
    label: labelFromName(name),
    nullable: true,
    readOnly: true,
    required: false,
    ...withoutUndefined(rest),
    ...(entry.derive !== undefined && {
      absentFrom: union(DERIVED_ABSENT, entry.absentFrom ?? []),
      sortable: false,
    }),
    type,
    ...(relation !== null && relation !== undefined && { relation }),
  };
}

function mergedListing(
  generated: ResourceListing | undefined,
  override: ResourceOverride["listing"],
): ResourceListing | undefined {
  if (override === undefined) return generated;
  const { unset = [], ...keys } = override;
  return omit({ ...generated, ...keys }, unset);
}

function withSourcedMeta(
  listing: ResourceListing | undefined,
  fields: readonly FieldDef[],
): ResourceListing | undefined {
  const paths = fields.flatMap((field) =>
    field.options?.kind === "meta" ? [field.options.path] : [],
  );
  if (paths.length === 0) return listing;
  return {
    ...listing,
    meta: { ...Object.fromEntries(paths.map((path) => [path, path])), ...listing?.meta },
  };
}

function applyResource(
  resource: ResourceDef,
  o: ResourceOverride | undefined,
  excluded: ReadonlySet<string>,
): ResourceDef {
  const hiddenNames = o?.hiddenFields ?? [];
  const hidden = new Set(hiddenNames.filter((name) => !name.includes(PATH_SEPARATOR)));
  const nested = hiddenNames
    .filter((name) => name.includes(PATH_SEPARATOR))
    .map((name) => name.split(PATH_SEPARATOR));
  const kept = resource.fields
    .filter((f) => !hidden.has(f.name))
    .map(refineField)
    .map((f) => nestedOverrides(overridden(f, ownEntry(o?.fields, f.name)), o?.fields))
    .map((f) =>
      nested
        .filter(([head]) => head === f.name)
        .reduce((field, [, ...rest]) => withoutPath(field, rest), f),
    );
  const merged = [...kept, ...addedFields(resource.fields, o?.fields)];
  const relations = applyRelations(resource.relations ?? [], excluded, o?.relations);
  const relationSettings = undeclaredSettings(resource.relations ?? [], o?.relations);
  const hiddenPaths = [...new Set([...(resource.hiddenPaths ?? []), ...hiddenNames])];
  const hiddenRelations = Object.entries(o?.relations ?? {})
    .filter(([, entry]) => entry?.hidden === true)
    .map(([relation]) => relation);
  const shown = new Set(relations.map((relation) => relation.name));
  const hiddenOwnRelations = (resource.relations ?? [])
    .filter((relation) => !excluded.has(relation.resource) && !shown.has(relation.name))
    .map((relation) => relation.name);
  const { listing: _generated, ...base } = resource;
  const listing = mergedListing(_generated, o?.listing);
  const whole = listing?.paginated === false ? wholeFields(merged) : merged;
  const fields =
    listing?.filterList === undefined ? whole : listedFields(whole, listing.filterList.fields);
  const read = withSourcedMeta(listing, fields);
  return {
    ...base,
    ...(read !== undefined && Object.keys(read).length > 0 && { listing: read }),
    ...(resource.relations !== undefined && { relations }),
    ...(hiddenPaths.length > 0 && { hiddenPaths }),
    ...(hiddenRelations.length > 0 && { hiddenRelations }),
    ...(hiddenOwnRelations.length > 0 && { hiddenOwnRelations }),
    ...(relationSettings !== undefined && { relationSettings }),
    ...(o?.label !== undefined && { label: o.label }),
    ...(o?.kind !== undefined && { kind: o.kind }),
    ...(o?.role !== undefined && { role: o.role }),
    ...(o?.parent !== undefined && { parent: o.parent }),
    ...(o?.access !== undefined && { access: o.access }),
    ...(o?.idField !== undefined && { idField: o.idField }),
    ...(o?.titleField !== undefined && { titleField: o.titleField }),
    ...(o?.imageField !== undefined && { imageField: o.imageField }),
    ...(o?.links !== undefined && { links: o.links }),
    ...(o?.empty !== undefined && { empty: o.empty }),
    ...(o?.noun !== undefined && { noun: o.noun }),
    ...(o?.url !== undefined && { url: o.url }),
    ...(o?.description !== undefined && { description: o.description }),
    ...(o?.search !== undefined && { search: o.search }),
    ...(o?.globalSearch !== undefined && { globalSearch: o.globalSearch }),
    ...(o?.views !== undefined && { views: o.views }),
    ...(o?.validation !== undefined && { validation: o.validation }),
    ...(o?.bulk !== undefined && { bulk: { ...resource.bulk, ...withoutUndefined(o.bulk) } }),
    ...(o?.writes !== undefined && { writes: o.writes }),
    ...(o?.confirmDelete !== undefined && { confirmDelete: o.confirmDelete }),
    ...(o?.refresh !== undefined && { refresh: o.refresh }),
    ...(o?.reorder !== undefined && { reorder: o.reorder }),
    operations: {
      ...resource.operations,
      ...withoutUndefined(o?.operations ?? {}),
      ...(o?.writes?.create !== undefined && { create: true }),
      ...(o?.writes?.update !== undefined && { update: true }),
    },
    fields,
  };
}

function applyOperations(
  operations: readonly OperationDef[],
  excluded: Set<string>,
  overrides: ConfigOverrides["operations"],
): readonly OperationDef[] {
  return operations
    .filter((o) => o.resource === undefined || !excluded.has(o.resource))
    .filter((o) => ownEntry(overrides, o.id)?.hidden !== true)
    .map((o) => {
      const override = ownEntry(overrides, o.id);
      return {
        ...o,
        ...(override?.label !== undefined && { label: override.label }),
        ...(override?.resource !== undefined && { resource: override.resource }),
        ...(override?.scope !== undefined && { scope: override.scope }),
        ...(override?.validation !== undefined && { validation: override.validation }),
        ...(override?.errors !== undefined && { errors: override.errors }),
        ...(override?.input !== undefined && { input: override.input }),
        ...(override?.refetchAfter !== undefined && { refetchAfter: override.refetchAfter }),
        ...(override?.form?.submitWhen !== undefined && { submitWhen: override.form.submitWhen }),
        ...(override?.form?.dirtyHint !== undefined && { dirtyHint: override.form.dirtyHint }),
        ...(override?.form?.errorSummary !== undefined && {
          errorSummary: override.form.errorSummary,
        }),
        ...(override?.form?.sections !== undefined && { sections: override.form.sections }),
        ...(override?.form?.width !== undefined && { formWidth: override.form.width }),
        ...(override?.confirm !== undefined && { confirm: override.confirm }),
        ...(override?.acknowledge !== undefined && {
          acknowledge:
            typeof override.acknowledge === "string"
              ? { label: override.acknowledge }
              : override.acknowledge,
        }),
        ...(override?.fields !== undefined &&
          o.params.some((param) => ownEntry(override.fields, param.name) !== undefined) && {
            params: o.params.map((param) => {
              const own = ownEntry(override.fields, param.name);
              return own === undefined ? param : { ...param, field: overridden(param.field, own) };
            }),
          }),
        ...(o.body !== undefined &&
          (override?.fields !== undefined || override?.form?.order !== undefined) && {
            body: overriddenBody(o.body, override.fields ?? {}, override.form?.order ?? []),
          }),
      };
    });
}

type OperationBody = NonNullable<OperationDef["body"]>;

function overriddenFields(
  fields: readonly FieldDef[],
  overrides: Readonly<Record<string, FieldOverride>>,
): readonly FieldDef[] {
  return fields.map((field) =>
    nestedOverrides(overridden(field, ownEntry(overrides, field.name)), overrides),
  );
}

function inOrder(fields: readonly FieldDef[], order: readonly string[]): readonly FieldDef[] {
  const rank = (field: FieldDef) => {
    const index = order.indexOf(field.name);
    return index === -1 ? order.length : index;
  };
  return fields.toSorted((a, b) => rank(a) - rank(b));
}

function withFormCopy(field: FieldDef, entry: FieldOverride | undefined): FieldDef {
  if (entry?.label === undefined && entry?.description === undefined) return field;
  const form = {
    ...field.surfaces?.form,
    ...(entry.label !== undefined && { label: entry.label }),
    ...(entry.description !== undefined && { description: entry.description }),
  };
  return { ...field, surfaces: { ...field.surfaces, form } };
}

function overriddenBody(
  body: OperationBody,
  overrides: Readonly<Record<string, FieldOverride>>,
  order: readonly string[],
): OperationBody {
  const shaped = (fields: readonly FieldDef[]) =>
    inOrder(
      overriddenFields(fields, overrides).map((field) =>
        withFormCopy(field, ownEntry(overrides, field.name)),
      ),
      order,
    );
  return {
    ...body,
    fields: shaped(body.fields),
    fieldsByContentType: Object.fromEntries(
      Object.entries(body.fieldsByContentType).map(([type, fields]) => [type, shaped(fields)]),
    ),
  };
}

function actionOperations(
  resources: readonly ResourceDef[],
  operations: readonly OperationDef[],
): readonly OperationDef[] {
  const native = nativeBulkOperationIds(resources, operations);
  return operations.filter((operation) => !native.has(operation.id));
}

function itemOperationIds(resources: readonly ResourceDef[]): ReadonlySet<string> {
  return new Set(
    resources.flatMap((resource) =>
      resource.fields.flatMap((field) => {
        const wired = field.itemOperations;
        return wired === undefined
          ? []
          : [wired.create, wired.update, wired.delete].filter((id) => id !== undefined);
      }),
    ),
  );
}

function toResourceDef(name: string, entry: ManualResource): ResourceDef {
  return {
    name,
    origin: "manual",
    label: entry.label,
    path: entry.path,
    idField: entry.idField,
    ...(entry.key !== undefined && { key: entry.key }),
    ...(entry.titleField !== undefined && { titleField: entry.titleField }),
    ...(entry.role !== undefined && { role: entry.role }),
    ...(entry.parent !== undefined && { parent: entry.parent }),
    ...(entry.imageField !== undefined && { imageField: entry.imageField }),
    ...(entry.links !== undefined && { links: entry.links }),
    ...(entry.empty !== undefined && { empty: entry.empty }),
    ...(entry.noun !== undefined && { noun: entry.noun }),
    ...(entry.description !== undefined && { description: entry.description }),
    fields: entry.fields,
    operations: entry.operations,
    ...(entry.relations !== undefined && { relations: entry.relations }),
    ...(entry.bulk !== undefined && { bulk: entry.bulk }),
    ...(entry.globalSearch !== undefined && { globalSearch: entry.globalSearch }),
    ...(entry.views !== undefined && { views: entry.views }),
    ...(entry.validation !== undefined && { validation: entry.validation }),
    ...(entry.writes !== undefined && { writes: entry.writes }),
    ...(entry.confirmDelete !== undefined && { confirmDelete: entry.confirmDelete }),
    ...(entry.refresh !== undefined && { refresh: entry.refresh }),
    ...(entry.reorder !== undefined && { reorder: entry.reorder }),
  };
}

function manualResources(
  kept: readonly ResourceDef[],
  overrides: ConfigOverrides["resources"],
  excluded: ReadonlySet<string>,
): ResourceDef[] {
  const existing = new Set(kept.map((r) => r.name));
  return Object.entries(overrides ?? {})
    .filter(([name, entry]) => isManualResource(entry) && !existing.has(name))
    .flatMap(([name, entry]) =>
      isManualResource(entry)
        ? [
            applyResource(
              toResourceDef(name, entry),
              entry.hiddenFields === undefined ? undefined : { hiddenFields: entry.hiddenFields },
              excluded,
            ),
          ]
        : [],
    );
}

function resolveDocument(
  name: string,
  generated: DocumentDef | undefined,
  override: DocumentOverride | undefined,
  known: ReadonlySet<string>,
): DocumentDef | undefined {
  const read = override?.read ?? generated?.read;
  if (read === undefined) {
    throw new AdminError("server", `Document "${name}" names no read operation`);
  }
  if (!known.has(read)) {
    if (generated !== undefined && override?.read === undefined) return undefined;
    throw new AdminError("server", `Document "${name}" reads an unknown operation: ${read}`);
  }
  const write = override?.write ?? generated?.write;
  const itemPath = override?.itemPath ?? generated?.itemPath;
  return {
    name,
    label: override?.label ?? generated?.label ?? labelFromName(name),
    read,
    ...(write !== undefined && known.has(write) && { write }),
    actions: (override?.actions ?? generated?.actions ?? []).filter((id) => known.has(id)),
    ...(itemPath !== undefined && { itemPath }),
  };
}

function resolveDocuments(
  generated: readonly DocumentDef[],
  overrides: ConfigOverrides["documents"],
  operations: readonly OperationDef[],
  excluded: ReadonlySet<string>,
): readonly DocumentDef[] {
  const known = new Set(operations.map((operation) => operation.id));
  const names = [
    ...generated.map((document) => document.name),
    ...Object.keys(overrides ?? {}).filter((name) => !generated.some((d) => d.name === name)),
  ];
  return names
    .filter((name) => !excluded.has(name))
    .flatMap((name) => {
      const document = resolveDocument(
        name,
        generated.find((candidate) => candidate.name === name),
        ownEntry(overrides, name),
        known,
      );
      return document === undefined ? [] : [document];
    });
}

function resolveDataSource(generated: DataSource, override: DataSourceOverride): DataSource {
  const kind = override.kind ?? generated.kind;
  const inheritedSpecUrl = kind === generated.kind ? generated.specUrl : undefined;
  const specUrl = override.specUrl ?? inheritedSpecUrl;
  const source: DataSource = {
    kind,
    baseUrl: override.baseUrl ?? generated.baseUrl,
    ...(specUrl !== undefined && { specUrl }),
  };
  const problem = dataSourceProblem(source);
  if (problem !== undefined) throw new AdminError("server", problem);
  return source;
}

function ordered(resources: readonly ResourceDef[], order: readonly string[]): ResourceDef[] {
  const byName = new Map(resources.map((r) => [r.name, r]));
  const unknown = order.filter((name) => !byName.has(name));
  if (unknown.length > 0) {
    throw new AdminError(
      "server",
      `Order names unknown or excluded resources: ${unknown.join(", ")}`,
    );
  }
  const listed = new Set(order);
  return [
    ...order.flatMap((name) => byName.get(name) ?? []),
    ...resources.filter((r) => !listed.has(r.name)),
  ];
}

type OrderOf<O, N> = O extends { readonly order?: readonly (infer E)[] }
  ? string extends E
    ? unknown
    : { readonly order?: readonly N[] }
  : unknown;

export function resolveConfig<const G, const O = ConfigOverrides>(
  generated: G,
  overrides?: O & OrderOf<O, ResolvedResourceName<G, O>>,
): ResolvedConfig<ResolvedResourceName<G, O>, ResolvedOperationId<G, O>>;
export function resolveConfig(
  generatedInput: unknown,
  overridesInput: unknown = {},
): ResolvedConfig {
  const generated = parseGeneratedConfig(generatedInput);
  const overrides = parseConfigOverrides(overridesInput);
  const excluded = new Set(overrides.exclude ?? []);
  const dsOverrides = overrides.dataSource ?? {};
  const generatedResources = generated.resources
    .filter((r) => !excluded.has(r.name))
    .map((r) => applyResource(r, ownResourceOverride(overrides.resources, r.name), excluded));
  const resources = ordered(
    [...generatedResources, ...manualResources(generatedResources, overrides.resources, excluded)],
    overrides.order ?? [],
  );
  const operations = applyOperations(generated.operations, excluded, overrides.operations);
  const documents = resolveDocuments(
    generated.documents ?? [],
    overrides.documents,
    operations,
    excluded,
  );
  return structuredClone({
    ...generated,
    dataSource: {
      ...resolveDataSource(generated.dataSource, withoutUndefined(dsOverrides)),
    },
    resources,
    operations,
    actions: resolveActions(
      actionOperations(resources, operations),
      overrides.operations,
      new Map(resources.map((resource) => [resource.name, resource.path])),
      new Set(documents.flatMap((document) => document.actions)),
      itemOperationIds(resources),
    ),
    documents,
  });
}
