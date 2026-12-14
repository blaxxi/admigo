import { isMembershipOp } from "../model/index.js";
import type { FieldDef, Filter, RelationDef, ResourceDef } from "../model/index.js";
import { identifier, quoted } from "./keys.js";
import { unsupported } from "../internal/unsupported.js";

export type ResourceLookup = (name: string) => ResourceDef | undefined;

export interface Joins {
  readonly lookup: ResourceLookup;
  readonly resources: readonly ResourceDef[];
  readonly tenant?: (junction: ResourceDef) => readonly [string, string] | undefined;
  readonly columns?: boolean;
}

interface Join {
  readonly alias: string;
  readonly inner: boolean;
  readonly filters: readonly (readonly [string, string])[];
}

const MATCH = "_match";

interface Link {
  readonly junction: ResourceDef;
  readonly column: string;
}

function pointsTo(field: FieldDef, resource: string): boolean {
  return (
    field.relation !== undefined &&
    "resource" in field.relation &&
    field.relation.resource === resource
  );
}

function declaredJunction(r: ResourceDef, field: string): RelationDef | undefined {
  const relations = (r.relations ?? []).filter(
    (relation) =>
      relation.kind === "manyToMany" &&
      relation.through !== undefined &&
      (relation.name === field || relation.resource === field),
  );
  const named = relations.find((relation) => relation.name === field);
  return named ?? (relations.length === 1 ? relations[0] : undefined);
}

function declaredLink(r: ResourceDef, relation: RelationDef, joins: Joins): Link | undefined {
  const junction = joins.lookup(relation.through ?? "");
  if (junction === undefined) return undefined;
  const linked = junction.fields.find(
    (field) => field.name !== relation.foreignKey && pointsTo(field, relation.resource),
  );
  const reverse = joins
    .lookup(relation.resource)
    ?.relations?.find(
      (candidate) =>
        candidate.kind === "manyToMany" &&
        candidate.through === relation.through &&
        candidate.resource === r.name,
    );
  const column = linked?.name ?? reverse?.foreignKey;
  return column === undefined ? undefined : { junction, column };
}

function inferredLink(r: ResourceDef, field: FieldDef, joins: Joins): Link | undefined {
  const item = field.items?.relation;
  const target = item !== undefined && "resource" in item ? item.resource : field.name;
  if (target === r.name) return undefined;
  const junctions = joins.resources.filter(
    (candidate) =>
      candidate.name !== r.name &&
      candidate.fields.some((own) => pointsTo(own, r.name)) &&
      candidate.fields.some((own) => pointsTo(own, target)),
  );
  const [junction] = junctions;
  const column = junction?.fields.find((own) => pointsTo(own, target))?.name;
  return junctions.length === 1 && junction !== undefined && column !== undefined
    ? { junction, column }
    : undefined;
}

function linkOf(r: ResourceDef, name: string, joins: Joins): Link | undefined {
  const field = r.fields.find((candidate) => candidate.name === name);
  if (field?.type !== "list") return undefined;
  const relation = declaredJunction(r, name);
  return relation === undefined ? inferredLink(r, field, joins) : declaredLink(r, relation, joins);
}

function literal(id: unknown): string {
  return typeof id === "string" ? id : quoted(id);
}

function members(filter: Filter): readonly unknown[] {
  if (!Array.isArray(filter.value) || filter.value.length === 0)
    unsupported(`The ${filter.op} operator needs a nonempty array`);
  return filter.value;
}

function joinsFor(filter: Filter, index: number, column: string, base: string): Join[] {
  const ids = members(filter);
  const alias = `${base}${MATCH}${index}`;
  const all = `in.(${ids.map(quoted).join(",")})`;
  switch (filter.op) {
    case "hasAny":
      return [{ alias, inner: true, filters: [[`${alias}.${column}`, all]] }];
    case "hasNone":
      return [
        {
          alias,
          inner: false,
          filters: [
            [`${alias}.${column}`, all],
            [alias, "is.null"],
          ],
        },
      ];
    default:
      return ids.map((id, position) => ({
        alias: `${alias}_${position}`,
        inner: true,
        filters: [[`${alias}_${position}.${column}`, `eq.${literal(id)}`]],
      }));
  }
}

export function isMembership(filter: Filter): boolean {
  return isMembershipOp(filter.op);
}

export function canJoin(r: ResourceDef, joins: Joins): boolean {
  return r.fields.some((field) => linkOf(r, field.name, joins) !== undefined);
}

export function appendMemberships(
  r: ResourceDef,
  filters: readonly Filter[],
  params: URLSearchParams,
  joins: Joins | undefined,
): void {
  const embeds: string[] = [];
  filters.forEach((filter, index) => {
    if (!isMembership(filter)) return;
    if (joins === undefined) unsupported(`Membership filters are not supported here`);
    const link = linkOf(r, filter.field, joins);
    if (link === undefined)
      unsupported(`No junction links ${r.name}.${filter.field} to its records`);
    const column = identifier(link.column);
    const name = identifier(link.junction.name);
    const junction = link.junction;
    const tenant = joins.tenant?.(junction);
    for (const join of joinsFor(filter, index, column, name)) {
      const shape = joins.columns === true ? `(${column})` : "()";
      embeds.push(`${join.alias}:${name}${join.inner ? "!inner" : ""}${shape}`);
      if (tenant !== undefined) params.append(`${join.alias}.${tenant[0]}`, `eq.${tenant[1]}`);
      for (const [key, value] of join.filters) params.append(key, value);
    }
  });
  if (embeds.length > 0) params.set("select", embeds.join(","));
}

export function withSelect(params: URLSearchParams, select: string): URLSearchParams {
  const embeds = params.get("select");
  params.set("select", embeds === null ? select : `${select},${embeds}`);
  return params;
}
