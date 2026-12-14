import type {
  FieldDef,
  FieldType,
  RelationDef,
  ResourceDef,
  ResourceParent,
  ResourceRole,
} from "../model/index.js";
import { nameWords, resourceFor } from "../primitives/name.js";

export interface ResourceStructure {
  readonly role: ResourceRole;
  readonly parent?: ResourceParent;
  readonly reason: string;
  readonly note?: string;
}

const LABEL_NAMES: ReadonlySet<string> = new Set(["label", "name", "key", "metric", "title"]);
const VALUE_NAMES: ReadonlySet<string> = new Set(["value", "count", "amount", "total", "number"]);
const NAMED: ReadonlySet<string> = new Set([
  "name",
  "label",
  "title",
  "provider",
  "service",
  "source",
]);
const STATE_NAMES: ReadonlySet<string> = new Set(["state", "status", "health"]);
const USAGE_WORDS: ReadonlySet<string> = new Set([
  "today",
  "daily",
  "hourly",
  "cap",
  "quota",
  "usage",
  "limit",
]);
const WINDOW = /(?<!\d)\d+(?:h|d|w|m|min)$/i;
const SYNC_WORDS: ReadonlySet<string> = new Set([
  "fetched",
  "scraped",
  "imported",
  "synced",
  "refreshed",
  "crawled",
  "updated",
  "update",
]);
const CREATED_WORDS: ReadonlySet<string> = new Set([
  "created",
  "inserted",
  "sent",
  "published",
  "occurred",
  "placed",
  "submitted",
]);
const NUMERIC: ReadonlySet<FieldType> = new Set(["integer", "number", "money"]);
const TEMPORAL: ReadonlySet<FieldType> = new Set(["date", "datetime"]);
const PLAIN: ReadonlySet<FieldType> = new Set([
  "string",
  "text",
  "enum",
  "boolean",
  "integer",
  "number",
  "money",
]);
const KEY_NAMES: ReadonlySet<string> = new Set([
  "title",
  "name",
  "slug",
  "code",
  "key",
  "handle",
  "username",
  "email",
]);
const IDENTIFIER_KEYS: ReadonlySet<string> = new Set([
  "slug",
  "code",
  "key",
  "handle",
  "username",
  "email",
]);
const TEXT_KEYS: ReadonlySet<FieldType> = new Set(["string", "email"]);
const TENANT_SHARE = 0.5;
const TENANT_MIN = 3;
const AGGREGATE_MAX_FIELDS = 6;

function ownFields(def: ResourceDef): readonly FieldDef[] {
  return def.fields.filter(
    (field) => field.name !== def.idField && !(def.key ?? []).includes(field.name),
  );
}

function belongsToTarget(field: FieldDef): string | undefined {
  const relation = field.relation;
  return relation !== undefined && "resource" in relation && relation.kind === "belongsTo"
    ? relation.resource
    : undefined;
}

function isReadOnly(def: ResourceDef): boolean {
  const { create, update, delete: remove } = def.operations;
  return !create && !update && !remove;
}

function hasWord(field: FieldDef, words: ReadonlySet<string>): boolean {
  return nameWords(field.name).some((word) => words.has(word));
}

function pathOwner(def: ResourceDef, all: readonly ResourceDef[]): ResourceDef | undefined {
  return all
    .filter((other) => other !== def && def.path.startsWith(`${other.path}/{`))
    .toSorted((left, right) => right.path.length - left.path.length)[0];
}

function relationTo(owner: ResourceDef, def: ResourceDef): RelationDef | undefined {
  return owner.relations?.find((relation) => relation.resource === def.name);
}

function nestedParent(owner: ResourceDef, def: ResourceDef): ResourceParent {
  const key = relationTo(owner, def)?.foreignKey;
  const field = def.fields.find((candidate) => candidate.name === key);
  return field === undefined || field.name === def.idField
    ? { resource: owner.name }
    : { resource: owner.name, field: field.name };
}

function tenants(all: readonly ResourceDef[]): ReadonlySet<string> {
  const owners = new Map<string, number>();
  for (const def of all) {
    const targets = new Set(def.fields.flatMap((field) => belongsToTarget(field) ?? []));
    for (const target of targets) owners.set(target, (owners.get(target) ?? 0) + 1);
  }
  const threshold = Math.max(TENANT_MIN, (all.length - 1) * TENANT_SHARE);
  return new Set([...owners].filter(([, count]) => count >= threshold).map(([name]) => name));
}

interface Candidate {
  readonly parent: ResourceParent;
  readonly required: boolean;
}

function listedBy(
  def: ResourceDef,
  all: readonly ResourceDef[],
  skipped: ReadonlySet<string>,
): ResourceParent | undefined {
  const candidates = all.flatMap((owner): readonly Candidate[] => {
    if (owner === def || skipped.has(owner.name)) return [];
    const key = relationTo(owner, def)?.foreignKey;
    const field = def.fields.find((candidate) => candidate.name === key);
    if (field === undefined || belongsToTarget(field) !== owner.name) return [];
    return [{ parent: { resource: owner.name, field: field.name }, required: field.required }];
  });
  const required = candidates.filter((candidate) => candidate.required);
  const pool = required.length > 0 ? required : candidates;
  return pool.length === 1 ? pool[0]?.parent : undefined;
}

function keyOf(owner: ResourceDef, word: string): FieldDef | undefined {
  const key = owner.fields.find(
    (field) => field.name !== owner.idField && field.name.toLowerCase() === word,
  );
  return key !== undefined &&
    TEXT_KEYS.has(key.type) &&
    (KEY_NAMES.has(word) || owner.titleField === key.name)
    ? key
    : undefined;
}

interface Placement {
  readonly parent?: ResourceParent;
  readonly note?: string;
}

function unproven(owner: ResourceDef, link: ResourceParent): string {
  const key = String(link.key);
  return `linked to ${owner.name} by ${String(link.field)} = ${key}, but ${owner.name}.${key} is not declared unique, so it is not nested: rows of two ${owner.name} with the same ${key} would mix. Set \`fields.${key}.unique: true\` on ${owner.name} when it never repeats, or link it by id with \`parent: { resource: "${owner.name}", field: "<field that holds the id>" }\``;
}

function keyedBy(
  def: ResourceDef,
  all: readonly ResourceDef[],
  skipped: ReadonlySet<string>,
): Placement {
  const owners = all.filter((owner) => owner !== def && !skipped.has(owner.name));
  const names = owners.map((owner) => owner.name);
  const links = def.fields.flatMap((field) => {
    const words = nameWords(field.name);
    const word = words.at(-1);
    if (word === undefined || words.length < 2 || !TEXT_KEYS.has(field.type)) return [];
    if (field.name === def.idField || belongsToTarget(field) !== undefined) return [];
    const name = resourceFor(words.slice(0, -1).join("-"), names);
    const owner = owners.find((candidate) => candidate.name === name);
    const key = owner === undefined ? undefined : keyOf(owner, word);
    return owner === undefined || key === undefined
      ? []
      : [
          {
            owner,
            parent: { resource: owner.name, field: field.name, key: key.name },
            proven: key.unique === true || IDENTIFIER_KEYS.has(word),
          },
        ];
  });
  const [link] = links;
  if (link === undefined || links.length > 1) return {};
  return link.proven ? { parent: link.parent } : { note: unproven(link.owner, link.parent) };
}

function placement(
  def: ResourceDef,
  owner: ResourceDef | undefined,
  all: readonly ResourceDef[],
  skipped: ReadonlySet<string>,
): Placement {
  if (def.parent !== undefined) return { parent: def.parent };
  if (owner !== undefined) return { parent: nestedParent(owner, def) };
  const listed = listedBy(def, all, skipped);
  return listed === undefined ? keyedBy(def, all, skipped) : { parent: listed };
}

function hasQueues(def: ResourceDef): boolean {
  return def.views?.some((view) => view.query.filters.length > 0) === true;
}

function isKeyValue(def: ResourceDef): boolean {
  const fields = ownFields(def);
  return (
    fields.length === 2 &&
    fields.some((field) => LABEL_NAMES.has(field.name.toLowerCase())) &&
    fields.some((field) => VALUE_NAMES.has(field.name.toLowerCase()))
  );
}

function isAggregate(def: ResourceDef): boolean {
  const fields = ownFields(def);
  return (
    fields.length <= AGGREGATE_MAX_FIELDS &&
    fields.every((field) => PLAIN.has(field.type) && belongsToTarget(field) === undefined) &&
    fields.some((field) => NUMERIC.has(field.type)) &&
    !fields.some((field) => NAMED.has(field.name.toLowerCase()))
  );
}

function isMonitor(def: ResourceDef): boolean {
  const fields = ownFields(def);
  const named = fields.some((field) => NAMED.has(field.name.toLowerCase()));
  const fixed = def.fields.find((field) => field.name === def.idField)?.type === "enum";
  const usage = fields.some(
    (field) => NUMERIC.has(field.type) && (hasWord(field, USAGE_WORDS) || WINDOW.test(field.name)),
  );
  const stateful = fields.some(
    (field) => field.type === "enum" && STATE_NAMES.has(field.name.toLowerCase()),
  );
  return (usage && (named || fixed)) || (fixed && stateful);
}

function isReference(def: ResourceDef): boolean {
  const temporal = def.fields.filter((field) => TEMPORAL.has(field.type));
  return (
    def.fields.every((field) => belongsToTarget(field) === undefined) &&
    temporal.some((field) => hasWord(field, SYNC_WORDS)) &&
    !temporal.some((field) => hasWord(field, CREATED_WORDS))
  );
}

function inferredRole(
  def: ResourceDef,
  nested: boolean,
  parent: ResourceParent | undefined,
): { readonly role: ResourceRole; readonly reason: string } {
  if (nested) return { role: "child", reason: `nested path ${def.path}` };
  if (def.kind === "report") return { role: "stats", reason: "report resource" };
  const listOnly = isReadOnly(def) && !def.operations.get;
  if (!listOnly) return { role: "entity", reason: "records open or change" };
  if (parent !== undefined && hasQueues(def))
    return {
      role: "entity",
      reason: `rows worked in saved views, also listed by ${parent.resource}`,
    };
  if (parent?.key !== undefined)
    return {
      role: "child",
      reason: `read-only rows linked to ${parent.resource} by ${String(parent.field)} = ${parent.key}`,
    };
  if (parent !== undefined)
    return { role: "child", reason: `read-only rows listed by ${parent.resource}` };
  if (isKeyValue(def)) return { role: "stats", reason: "label and value rows" };
  if (isMonitor(def)) return { role: "monitor", reason: "read-only rows with usage or state" };
  if (isAggregate(def)) return { role: "stats", reason: "read-only breakdown rows" };
  if (isReference(def)) return { role: "reference", reason: "read-only imported rows" };
  return { role: "entity", reason: "read-only named records" };
}

export function resourceStructure(
  resources: readonly ResourceDef[],
): Readonly<Record<string, ResourceStructure>> {
  const skipped = tenants(resources);
  return Object.fromEntries(
    resources.map((def): [string, ResourceStructure] => {
      const owner = pathOwner(def, resources);
      const { parent, note } = placement(def, owner, resources, skipped);
      const inferred = inferredRole(def, owner !== undefined, parent);
      const role = def.role ?? inferred.role;
      const reason = def.role === undefined ? inferred.reason : "role set in config";
      return [
        def.name,
        {
          role,
          ...(parent !== undefined && { parent }),
          reason,
          ...(note !== undefined && { note }),
        },
      ];
    }),
  );
}

function childRelations(
  def: ResourceDef,
  children: readonly ResourceDef[],
): readonly RelationDef[] {
  const listed = def.relations ?? [];
  return children.flatMap((child): readonly RelationDef[] => {
    const key = child.parent?.resource === def.name ? child.parent.field : undefined;
    const known =
      key !== undefined &&
      child.fields.some((field) => field.name === key) &&
      !listed.some((relation) => relation.resource === child.name || relation.name === child.name);
    return known
      ? [
          {
            name: child.name,
            label: child.label,
            resource: child.name,
            foreignKey: key,
            kind: "hasMany",
          },
        ]
      : [];
  });
}

export function withStructure<D extends ResourceDef>(resources: readonly D[]): readonly D[] {
  const structure = resourceStructure(resources);
  const placed = resources.map((def) => {
    const found = structure[def.name];
    return found === undefined
      ? def
      : { ...def, role: found.role, ...(found.parent !== undefined && { parent: found.parent }) };
  });
  return placed.map((def) => {
    const added = childRelations(def, placed);
    return added.length === 0 ? def : { ...def, relations: [...(def.relations ?? []), ...added] };
  });
}
