import { isRecord } from "@admigo/core/primitives";
import { isDeepStrictEqual } from "node:util";
import type { ConfigOverrides, FieldDef, OperationDef, ResourceDef } from "@admigo/core";

type ResourceOverride = Exclude<
  NonNullable<ConfigOverrides["resources"]>[string],
  { readonly path: string }
>;
import type { Metadata } from "../sources/load.js";
import type { NavigationGap } from "./navigation.js";
import { counted } from "../internal/text.js";

export interface Rename {
  readonly from: string;
  readonly to: string;
}

export interface FieldChange {
  readonly added: string[];
  readonly removed: string[];
  readonly renamed: Rename[];
}

export interface SchemaChange {
  readonly resources: { added: string[]; removed: string[]; renamed: Rename[] };
  readonly fields: Record<string, FieldChange>;
  readonly contract: Record<string, string[]>;
  readonly metadata: string[];
}

export interface SourceText {
  readonly path: string;
  readonly text: string;
}

function tokens(name: string): Set<string> {
  return new Set(
    name
      .replace(/([a-z])([A-Z])/g, "$1_$2")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token && token !== "id"),
  );
}

function similar(left: string, right: string): boolean {
  if (left.includes(right) || right.includes(left)) return true;
  const a = tokens(left);
  return [...tokens(right)].some((token) => a.has(token));
}

function neighbors(fields: readonly FieldDef[], name: string) {
  const index = fields.findIndex((field) => field.name === name);
  return [fields[index - 1]?.name, fields[index + 1]?.name];
}

function pairFields(before: readonly FieldDef[], after: readonly FieldDef[]): FieldChange {
  const old = new Set(before.map((field) => field.name));
  const current = new Set(after.map((field) => field.name));
  const removed = before.filter((field) => !current.has(field.name));
  const added = after.filter((field) => !old.has(field.name));
  const candidates: { from: FieldDef; to: FieldDef; score: number }[] = [];
  for (const from of removed)
    for (const to of added) {
      if (from.type !== to.type || (from.format ?? "") !== (to.format ?? "")) continue;
      const [beforeLeft, beforeRight] = neighbors(before, from.name);
      const [afterLeft, afterRight] = neighbors(after, to.name);
      const score =
        (beforeLeft !== undefined && beforeLeft === afterLeft ? 2 : 0) +
        (beforeRight !== undefined && beforeRight === afterRight ? 2 : 0) +
        (from.description && from.description === to.description ? 3 : 0) +
        (similar(from.name, to.name) ? 2 : 0);
      if (score >= 2) candidates.push({ from, to, score });
    }
  const renamed: Rename[] = [];
  const used = new Set<string>();
  for (const candidate of candidates.sort((a, b) => b.score - a.score))
    if (!used.has(candidate.from.name) && !used.has(candidate.to.name)) {
      used.add(candidate.from.name).add(candidate.to.name);
      renamed.push({ from: candidate.from.name, to: candidate.to.name });
    }
  return {
    added: added.filter((field) => !used.has(field.name)).map((field) => field.name),
    removed: removed.filter((field) => !used.has(field.name)).map((field) => field.name),
    renamed,
  };
}

function signed(before: readonly string[], after: readonly string[]): string[] {
  return [
    ...after.filter((item) => !before.includes(item)).map((item) => `+${item}`),
    ...before.filter((item) => !after.includes(item)).map((item) => `-${item}`),
  ];
}

function enumChanges(before: readonly FieldDef[], after: readonly FieldDef[]): string[] {
  const previous = new Map(before.map((field) => [field.name, field]));
  return after.flatMap((field) => {
    const old = previous.get(field.name);
    if (!old || (!old.enumValues && !field.enumValues)) return [];
    const change = signed((old.enumValues ?? []).map(String), (field.enumValues ?? []).map(String));
    return change.length ? [`${field.name} values ${change.join(", ")}`] : [];
  });
}

function operationChanges(before: OperationDef, after: OperationDef): string[] {
  const names = (params: OperationDef["params"]) => params.map((param) => param.name);
  const params = signed(names(before.params), names(after.params));
  const body = signed(
    (before.body?.fields ?? []).map((field) => field.name),
    (after.body?.fields ?? []).map((field) => field.name),
  );
  return [
    ...(params.length ? [`params ${params.join(", ")}`] : []),
    ...enumChanges(
      before.params.map((param) => ({ ...param.field, name: param.name })),
      after.params.map((param) => ({ ...param.field, name: param.name })),
    ),
    ...(body.length ? [`body ${body.join(", ")}`] : []),
    ...enumChanges(before.body?.fields ?? [], after.body?.fields ?? []),
  ];
}

function contractChanges(before: Metadata, after: Metadata): Record<string, string[]> {
  const contract: Record<string, string[]> = {};
  const previous = new Map(before.resources.map((resource) => [resource.name, resource]));
  for (const resource of after.resources) {
    const old = previous.get(resource.name);
    const change = old ? enumChanges(old.fields, resource.fields) : [];
    if (change.length) contract[resource.name] = change;
  }
  const kept = new Set(
    after.resources
      .filter((resource) => previous.has(resource.name))
      .map((resource) => resource.name),
  );
  const relevant = (operation: OperationDef) =>
    operation.resource === undefined || kept.has(operation.resource);
  const operations = new Map(before.operations.map((operation) => [operation.id, operation]));
  const label = (operation: OperationDef) =>
    `${operation.id} (${operation.method.toUpperCase()} ${operation.path})`;
  for (const operation of after.operations) {
    if (!relevant(operation)) continue;
    const old = operations.get(operation.id);
    const change = old ? operationChanges(old, operation) : ["added"];
    if (change.length) contract[label(operation)] = change;
  }
  const current = new Set(after.operations.map((operation) => operation.id));
  for (const operation of before.operations)
    if (!current.has(operation.id) && relevant(operation)) contract[label(operation)] = ["removed"];
  return contract;
}

type Difference = "added" | "removed" | "changed";

function differences(
  before: unknown,
  after: unknown,
  path: string,
  out: Map<string, Difference>,
): Map<string, Difference> {
  if (isDeepStrictEqual(before, after)) return out;
  if ((isRecord(before) || before === undefined) && (isRecord(after) || after === undefined)) {
    const left = before ?? {};
    const right = after ?? {};
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)]))
      differences(left[key], right[key], path ? `${path}.${key}` : key, out);
    return out;
  }
  out.set(path, before === undefined ? "added" : after === undefined ? "removed" : "changed");
  return out;
}

function metadataChanges(before: Metadata, after: Metadata): string[] {
  const tally = new Map<string, { resources: Set<string>; fields: number; operations: number }>();
  const note = (
    found: Map<string, Difference>,
    prefix: string,
    resource: string | undefined,
    unit: "resources" | "fields" | "operations",
  ) => {
    for (const [path, kind] of found) {
      const key = `${prefix}${path} ${kind}`;
      const entry = tally.get(key) ?? { resources: new Set(), fields: 0, operations: 0 };
      if (resource !== undefined) entry.resources.add(resource);
      if (unit !== "resources") entry[unit] += 1;
      tally.set(key, entry);
    }
  };
  const previous = new Map(before.resources.map((resource) => [resource.name, resource]));
  for (const resource of after.resources) {
    const old = previous.get(resource.name);
    if (!old) continue;
    note(
      differences({ ...old, fields: undefined }, { ...resource, fields: undefined }, "", new Map()),
      "",
      resource.name,
      "resources",
    );
    const known = new Map(old.fields.map((field) => [field.name, field]));
    for (const field of resource.fields) {
      const was = known.get(field.name);
      if (!was) continue;
      const found = differences(was, field, "", new Map());
      found.delete("enumValues");
      note(found, "fields.", resource.name, "fields");
    }
  }
  const operations = new Map(before.operations.map((operation) => [operation.id, operation]));
  for (const operation of after.operations) {
    const old = operations.get(operation.id);
    if (!old) continue;
    const contract = { params: undefined, body: undefined };
    note(
      differences({ ...old, ...contract }, { ...operation, ...contract }, "", new Map()),
      "operations.",
      undefined,
      "operations",
    );
  }
  return [...tally]
    .map(([key, entry]) => {
      const [path, kind] = key.split(" ");
      const where = entry.operations
        ? counted(entry.operations, "operation")
        : entry.fields
          ? `${counted(entry.fields, "field")} in ${counted(entry.resources.size, "resource")}`
          : counted(entry.resources.size, "resource");
      return {
        text: `${path} ${kind} on ${where}`,
        weight: entry.fields || entry.operations || entry.resources.size,
      };
    })
    .sort((a, b) => b.weight - a.weight || a.text.localeCompare(b.text))
    .map((entry) => entry.text);
}

function sameResource(left: ResourceDef, right: ResourceDef): boolean {
  if (left.path === right.path) return true;
  const a = new Set(left.fields.map((field) => field.name));
  const b = right.fields.map((field) => field.name);
  const shared = b.filter((name) => a.has(name)).length;
  return shared / new Set([...a, ...b]).size >= 0.8;
}

export function schemaChange(before: Metadata, after: Metadata): SchemaChange {
  const previous = new Map(before.resources.map((resource) => [resource.name, resource]));
  const current = new Map(after.resources.map((resource) => [resource.name, resource]));
  let added = after.resources.filter((resource) => !previous.has(resource.name));
  const removed = before.resources.filter((resource) => !current.has(resource.name));
  const renamed: Rename[] = [];
  const fields: Record<string, FieldChange> = {};
  for (const resource of removed) {
    const match = added.find((candidate) => sameResource(resource, candidate));
    if (!match) continue;
    renamed.push({ from: resource.name, to: match.name });
    added = added.filter((candidate) => candidate !== match);
    const change = pairFields(resource.fields, match.fields);
    if (change.added.length || change.removed.length || change.renamed.length)
      fields[match.name] = change;
  }
  for (const resource of after.resources) {
    const old = previous.get(resource.name);
    if (!old) continue;
    const change = pairFields(old.fields, resource.fields);
    if (change.added.length || change.removed.length || change.renamed.length)
      fields[resource.name] = change;
  }
  return {
    resources: {
      added: added.map((resource) => resource.name),
      removed: removed
        .filter((resource) => !renamed.some((rename) => rename.from === resource.name))
        .map((resource) => resource.name),
      renamed,
    },
    fields,
    contract: contractChanges(before, after),
    metadata: metadataChanges(before, after),
  };
}

function viewFields(override: ResourceOverride, id: string): string[] {
  const view = override.views?.find((candidate) => candidate.id === id);
  if (!view) return [];
  return [
    ...(view.columns ?? []),
    ...view.query.sort.map((sort) => sort.field),
    ...view.query.filters.map((filter) => filter.field),
  ];
}

function fieldFate(change: SchemaChange, resource: string, field: string) {
  const fields = change.fields[resource];
  const rename = fields?.renamed.find((candidate) => candidate.from === field);
  if (rename) return { renamed: rename.to };
  if (fields?.removed.includes(field)) return { removed: true };
  return undefined;
}

function resourceName(change: SchemaChange, name: string): string {
  return change.resources.renamed.find((rename) => rename.from === name)?.to ?? name;
}

export function staleReferences(
  change: SchemaChange,
  overrides: ConfigOverrides,
  sources: readonly SourceText[],
): string[] {
  const lines: string[] = [];
  for (const [name, entry] of Object.entries(overrides.resources ?? {})) {
    if (change.resources.removed.includes(name)) {
      lines.push(`${name}: resource removed; delete its overrides`);
      continue;
    }
    const rename = change.resources.renamed.find((candidate) => candidate.from === name);
    if (rename) lines.push(`${name}: renamed to ${rename.to}; overrides will move`);
    if (!entry || "path" in entry) continue;
    const current = resourceName(change, name);
    for (const field of Object.keys(entry.fields ?? {})) {
      const fate = fieldFate(change, current, field);
      if (fate?.renamed)
        lines.push(`${name}.fields.${field}: renamed to ${fate.renamed}; will be rewritten`);
      else if (fate?.removed)
        lines.push(`${name}.fields.${field}: field removed; delete this override`);
    }
    for (const field of entry.hiddenFields ?? []) {
      const fate = fieldFate(change, current, field);
      if (fate?.renamed)
        lines.push(`${name}.hiddenFields: ${field} renamed to ${fate.renamed}; will be rewritten`);
      else if (fate?.removed) lines.push(`${name}.hiddenFields: ${field} was removed`);
    }
    for (const view of entry.views ?? [])
      for (const field of new Set(viewFields(entry, view.id))) {
        const fate = fieldFate(change, current, field);
        if (fate?.renamed)
          lines.push(
            `${name}.views.${view.id}: uses ${field}, renamed to ${fate.renamed}; will be rewritten`,
          );
        else if (fate?.removed)
          lines.push(`${name}.views.${view.id}: uses ${field}, which was removed; edit the view`);
      }
  }
  for (const [resource, fields] of Object.entries(change.fields))
    for (const source of sources) {
      for (const rename of fields.renamed)
        if (source.text.includes(`"${rename.from}"`) || source.text.includes(`'${rename.from}'`))
          lines.push(
            `${source.path}: mentions "${rename.from}" (renamed to ${rename.to}); update it by hand`,
          );
      for (const field of fields.removed)
        if (source.text.includes(`"${field}"`) || source.text.includes(`'${field}'`))
          lines.push(`${source.path}: mentions "${field}" (removed from ${resource}); update it`);
    }
  return lines;
}

const METADATA_SHOWN = 6;

export function summaryLines(
  change: SchemaChange,
  stale: readonly string[],
  gaps: readonly NavigationGap[],
): string[] {
  const lines: string[] = [];
  for (const name of change.resources.added) lines.push(`+ resource ${name}`);
  for (const name of change.resources.removed) lines.push(`- resource ${name}`);
  for (const rename of change.resources.renamed)
    lines.push(`resource ${rename.from} -> ${rename.to} (likely rename)`);
  for (const [resource, fields] of Object.entries(change.fields).sort(([a], [b]) =>
    a.localeCompare(b),
  ))
    lines.push(
      `${resource}: ${[
        ...fields.added.map((name) => `+${name}`),
        ...fields.removed.map((name) => `-${name}`),
        ...fields.renamed.map((rename) => `${rename.from} -> ${rename.to}`),
      ].join(", ")}`,
    );
  for (const [key, changes] of Object.entries(change.contract))
    lines.push(`${key}: ${changes.join("; ")}`);
  const shown = change.metadata.slice(0, METADATA_SHOWN).join(", ");
  const more = change.metadata.length - METADATA_SHOWN;
  const metadata = `${shown}${more > 0 ? ` and ${more} more` : ""}.`;
  if (lines.length && change.metadata.length)
    lines.push(`Regenerated metadata also differs: ${metadata}`);
  if (!lines.length)
    lines.push(
      change.metadata.length
        ? `Schema unchanged, but regenerated metadata differs (applying rewrites src/admin.generated.ts): ${metadata}`
        : "Schema unchanged: same resources, fields, params and bodies.",
    );
  if (stale.length) lines.push("Affected overrides and code:", ...stale.map((line) => `  ${line}`));
  const missing = gaps.filter((gap) => "resource" in gap);
  if (missing.length)
    lines.push(
      "Not in display.navigation (shown ungrouped):",
      ...missing.map(
        (gap) =>
          `  ${gap.resource} (${gap.file})${gap.group ? `; suggested group: ${gap.group}` : ""}`,
      ),
    );
  for (const gap of gaps)
    if ("runtime" in gap)
      lines.push(
        `display.navigation in ${gap.file} is built at runtime; resources it leaves out are not checked.`,
      );
  return lines;
}
