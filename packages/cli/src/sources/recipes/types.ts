import type { RestAdapterOptions } from "@admigo/core/openapi";
import type { FieldDef } from "@admigo/core";
import type { Metadata } from "../load.js";

export interface SourceFile {
  path: string;
  content: string;
}
export type ResourceHints = Readonly<Record<string, object>>;

export interface Recipe {
  name: string;
  patterns?: string[];
  dependencies?: readonly string[];
  graphqlDependencies?: readonly string[];
  mapping?: RestAdapterOptions["mapping"];
  codeMapping?: (dependencies: ReadonlySet<string>) => RestAdapterOptions["mapping"];
  inferMapping?: (document: unknown) => RestAdapterOptions["mapping"];
  collection?: "array" | "data";
  adminDirectory?: string;
  auth?: {
    sessionPreset?: string;
    sessionRoutes?: readonly string[];
    disableGateway?: boolean;
    csrf?: { cookie: string; header: string; expiredStatus?: number };
  };
  sourceHints?: (dependencies: ReadonlySet<string>) => readonly string[];
  emptyHints?: (baseUrl: string) => readonly string[];
  extract?(files: SourceFile[]): Metadata["resources"];
  resourceHints?: (document: unknown) => ResourceHints;
}
export function field(name: string, type: FieldDef["type"] = "string"): FieldDef {
  return {
    name,
    label: name.replaceAll("_", " "),
    type,
    nullable: false,
    required: false,
    readOnly: name === "id",
  };
}
export function resource(
  name: string,
  path: string,
  fields: FieldDef[],
): Metadata["resources"][number] {
  return {
    name,
    label: name.replaceAll("_", " "),
    path,
    idField: "id",
    origin: "code",
    source: "code",
    fields,
    operations: { list: true, get: true, create: false, update: false, delete: false },
  };
}
