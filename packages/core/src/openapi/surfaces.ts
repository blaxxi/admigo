import type { Writable } from "type-fest";
import type { FieldDef, FieldSurface } from "../model/index.js";

export type Surfaces = Readonly<Partial<Record<FieldSurface, readonly FieldDef[]>>>;

const ORDER: readonly FieldSurface[] = ["list", "record", "create", "update"];
const RESPONSES: readonly FieldSurface[] = ["record", "list"];
type BodySurface = "create" | "update";

const BODIES: readonly BodySurface[] = ["create", "update"];

function named(fields: readonly FieldDef[] | undefined, name: string): FieldDef | undefined {
  return fields?.find((field) => field.name === name);
}

function withBodyDetails(field: FieldDef, body: FieldDef | undefined): FieldDef {
  if (body === undefined) return field;
  const merged: Writable<FieldDef> = { ...field };
  if (merged.enumValues === undefined && body.enumValues !== undefined) {
    merged.type = body.type;
    merged.enumValues = body.enumValues;
    if (body.enumLabels !== undefined) merged.enumLabels = body.enumLabels;
  }
  if (merged.constraints === undefined && body.constraints !== undefined)
    merged.constraints = body.constraints;
  if (merged.type === "json" && body.type !== "json") {
    merged.type = body.type;
    if (body.fields !== undefined) merged.fields = body.fields;
    if (body.items !== undefined) merged.items = body.items;
    if (body.locales !== undefined) merged.locales = body.locales;
  }
  return merged;
}

function bodyNullability(
  bodies: readonly BodySurface[],
  surfaces: Surfaces,
  name: string,
  nullable: boolean,
): FieldDef["nullableIn"] {
  const written = bodies.flatMap((surface) => {
    const body = named(surfaces[surface], name);
    return body === undefined ? [] : [{ surface, nullable: body.nullable }];
  });
  if (written.every((body) => body.nullable === nullable)) return undefined;
  return written.filter((body) => body.nullable).map((body) => body.surface);
}

export function mergeSurfaces(surfaces: Surfaces): FieldDef[] {
  const present = ORDER.filter((surface) => surfaces[surface] !== undefined);
  const bodies = BODIES.filter((surface) => surfaces[surface] !== undefined);
  const responses = RESPONSES.filter((surface) => surfaces[surface] !== undefined);
  const names = [
    ...new Set(present.flatMap((surface) => (surfaces[surface] ?? []).map((f) => f.name))),
  ];
  return names.map((name) => {
    const inResponse = responses.flatMap((surface) => named(surfaces[surface], name) ?? []);
    const inBody = bodies.flatMap((surface) => named(surfaces[surface], name) ?? []);
    const base = inResponse[0] ?? inBody[0];
    if (base === undefined) throw new Error(`Field ${name} vanished while merging surfaces`);
    const field: Writable<FieldDef> = { ...withBodyDetails(base, inBody[0]) };
    const absentFrom = present.filter((surface) => named(surfaces[surface], name) === undefined);
    if (bodies.length > 0) {
      field.readOnly = inBody.length === 0;
      field.required = inBody.some((body) => body.required);
    }
    if (responses.length > 0 && inResponse.length === 0) field.writeOnly = true;
    if (absentFrom.length > 0 && absentFrom.length < present.length) field.absentFrom = absentFrom;
    const nullableIn = bodyNullability(bodies, surfaces, name, field.nullable);
    if (nullableIn !== undefined) field.nullableIn = nullableIn;
    return field;
  });
}
