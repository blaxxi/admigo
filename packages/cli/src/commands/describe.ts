import type { FieldDef, GeneratedConfig, OperationDef, ResourceDef } from "@admigo/core";
import { appDirectory, loadApp } from "../config/load.js";
import { InstallerError } from "../errors.js";
import { z } from "zod";

export interface FieldSummary {
  readonly name: string;
  readonly type: string;
  readonly format?: string;
  readonly required: boolean;
  readonly readOnly: boolean;
  readonly writeOnly?: boolean;
  readonly enum?: readonly string[];
  readonly relation?: string;
  readonly fields?: readonly string[];
}

export interface OperationSummary {
  readonly id: string;
  readonly method: string;
  readonly path: string;
  readonly scope: string;
  readonly crud?: string;
  readonly label: string;
  readonly params: readonly { name: string; in: string; required: boolean; type: string }[];
  readonly body?: readonly string[];
}

export interface ResourceBrief {
  readonly name: string;
  readonly label: string;
  readonly path: string;
  readonly idField: string;
  readonly fields: number;
  readonly crud: readonly string[];
  readonly off?: readonly string[];
  readonly operations: number;
}

export interface ResourceDetail extends Omit<ResourceBrief, "fields" | "operations"> {
  readonly fields: readonly FieldSummary[];
  readonly relations: readonly { name: string; resource: string; kind: string }[];
  readonly operations: readonly OperationSummary[];
}

export interface Description {
  readonly resources: readonly ResourceBrief[];
  readonly resource?: ResourceDetail;
}

const briefSchema = z.object({
  name: z.string(),
  label: z.string(),
  path: z.string(),
  idField: z.string(),
  fields: z.number(),
  crud: z.array(z.string()),
  off: z.array(z.string()).optional(),
  operations: z.number(),
});

export const descriptionSchema = z.object({
  resources: z.array(briefSchema),
  resource: briefSchema
    .omit({ fields: true, operations: true })
    .extend({
      fields: z.array(
        z.object({
          name: z.string(),
          type: z.string(),
          format: z.string().optional(),
          required: z.boolean(),
          readOnly: z.boolean(),
          writeOnly: z.boolean().optional(),
          enum: z.array(z.string()).optional(),
          relation: z.string().optional(),
          fields: z.array(z.string()).optional(),
        }),
      ),
      relations: z.array(z.object({ name: z.string(), resource: z.string(), kind: z.string() })),
      operations: z.array(
        z.object({
          id: z.string(),
          method: z.string(),
          path: z.string(),
          scope: z.string(),
          crud: z.string().optional(),
          label: z.string(),
          params: z.array(
            z.object({ name: z.string(), in: z.string(), required: z.boolean(), type: z.string() }),
          ),
          body: z.array(z.string()).optional(),
        }),
      ),
    })
    .optional(),
}) satisfies z.ZodType<Description>;

type Metadata = Pick<GeneratedConfig, "resources" | "operations">;

function fieldSummary(field: FieldDef): FieldSummary {
  const nested = field.fields ?? field.items?.fields;
  return {
    name: field.name,
    type: field.type,
    ...(field.format !== undefined && { format: field.format }),
    required: field.required,
    readOnly: field.readOnly,
    ...(field.writeOnly === true && { writeOnly: true }),
    ...(field.enumValues !== undefined && {
      enum: field.enumValues.map((value) => String(value)),
    }),
    ...(field.relation !== undefined && {
      relation:
        "resource" in field.relation
          ? field.relation.resource
          : Object.values(field.relation.polymorphic.resources).join(" | "),
    }),
    ...(nested !== undefined && { fields: nested.map((child) => child.name) }),
  };
}

function operationSummary(operation: OperationDef): OperationSummary {
  return {
    id: operation.id,
    method: operation.method.toUpperCase(),
    path: operation.path,
    scope: operation.scope,
    ...(operation.crud !== undefined && { crud: operation.crud }),
    label: operation.label,
    params: operation.params.map((param) => ({
      name: param.name,
      in: param.in,
      required: param.required,
      type: param.field.type,
    })),
    ...(operation.body !== undefined && {
      body: operation.body.fields.map((field) => field.name),
    }),
  };
}

function crudOf(resource: ResourceDef): string[] {
  return Object.entries(resource.operations)
    .filter(([, enabled]) => enabled)
    .map(([name]) => name);
}

function offOf(resource: ResourceDef, operations: readonly OperationDef[]) {
  const enabled = new Set(crudOf(resource));
  const off = [
    ...new Set(
      operations
        .filter((operation) => operation.resource === resource.name && operation.crud)
        .map((operation) => operation.crud!)
        .filter((crud) => !enabled.has(crud)),
    ),
  ];
  return off.length ? { off } : {};
}

function brief(resource: ResourceDef, operations: readonly OperationDef[]): ResourceBrief {
  return {
    name: resource.name,
    label: resource.label,
    path: resource.path,
    idField: resource.idField,
    fields: resource.fields.length,
    crud: crudOf(resource),
    ...offOf(resource, operations),
    operations: operations.filter((operation) => operation.resource === resource.name).length,
  };
}

function distance(left: string, right: string): number {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const current = row[j]!;
      row[j] = Math.min(
        row[j]! + 1,
        row[j - 1]! + 1,
        previous + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
      previous = current;
    }
  }
  return row[right.length]!;
}

export function describeMetadata(metadata: Metadata, resource?: string): Description {
  const resources = metadata.resources.map((item) => brief(item, metadata.operations));
  if (resource === undefined) return { resources };
  const found = metadata.resources.find((item) => item.name === resource);
  if (!found) {
    const close = metadata.resources
      .map((item) => item.name)
      .sort((a, b) => distance(a, resource) - distance(b, resource))
      .slice(0, 5);
    throw new InstallerError(
      "unknown_resource",
      `No resource named ${resource}. Closest: ${close.join(", ") || "none"}.`,
    );
  }
  return {
    resources,
    resource: {
      name: found.name,
      label: found.label,
      path: found.path,
      idField: found.idField,
      crud: crudOf(found),
      ...offOf(found, metadata.operations),
      fields: found.fields.map(fieldSummary),
      relations: (found.relations ?? []).map((relation) => ({
        name: relation.name,
        resource: relation.resource,
        kind: relation.kind,
      })),
      operations: metadata.operations
        .filter((operation) => operation.resource === found.name)
        .map(operationSummary),
    },
  };
}

function fieldLine(field: FieldSummary): string {
  const flags = [
    field.required && "required",
    field.readOnly && "read-only",
    field.writeOnly && "write-only",
  ].filter(Boolean);
  return `  ${field.name}: ${field.type}${field.format ? ` (${field.format})` : ""}${field.relation ? ` -> ${field.relation}` : ""}${field.enum ? ` [${field.enum.join(" | ")}]` : ""}${flags.length ? ` ${flags.join(", ")}` : ""}`;
}

function crudText(resource: Pick<ResourceBrief, "crud" | "off">) {
  return `${resource.crud.join(",")}${resource.off ? `; turned off: ${resource.off.join(",")}` : ""}`;
}

export function descriptionLines(description: Description): string[] {
  const detail = description.resource;
  if (!detail)
    return description.resources.map(
      (resource) =>
        `${resource.name} ${resource.path} id=${resource.idField} fields=${resource.fields} ${crudText(resource)}${resource.operations ? ` operations=${resource.operations}` : ""}`,
    );
  return [
    `${detail.name} (${detail.label}) ${detail.path} id=${detail.idField} ${crudText(detail)}`,
    "Fields:",
    ...detail.fields.map(fieldLine),
    ...(detail.relations.length
      ? [
          "Relations:",
          ...detail.relations.map(
            (relation) => `  ${relation.name} -> ${relation.resource} (${relation.kind})`,
          ),
        ]
      : []),
    "Operations:",
    ...detail.operations.map(
      (operation) =>
        `  ${operation.method} ${operation.path} ${operation.id}${operation.crud ? ` [${operation.crud}]` : ""}${operation.params.length ? ` params: ${operation.params.map((param) => `${param.name}${param.required ? "" : "?"} (${param.in})`).join(", ")}` : ""}${operation.body?.length ? ` body: ${operation.body.join(", ")}` : ""}`,
    ),
  ];
}

export async function describe(
  options: { cwd?: string; dir?: string; resource?: string; json?: boolean },
  io: { log?: (message: string) => void } = {},
): Promise<Description> {
  const app = await loadApp(await appDirectory(options.cwd ?? process.cwd(), options.dir));
  const description = describeMetadata(app.resolved, options.resource);
  const log = io.log ?? console.log;
  if (options.json) log(JSON.stringify(description, null, 2));
  else for (const line of descriptionLines(description)) log(line);
  return description;
}
