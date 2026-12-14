import { z } from "zod";
import type { ShapeOf } from "../internal/mirror.js";
import { fieldConstraintsSchema, ruleSchema } from "../internal/field-schemas.js";
import { isRecord } from "../primitives/value.js";
import type { FieldPatch, RuntimeRules } from "./merge-rules.js";

const patchKeySchemas = {
  required: z.boolean(),
  nullable: z.boolean(),
  readOnly: z.boolean(),
  constraints: fieldConstraintsSchema,
  enumValues: z.array(z.union([z.string(), z.number(), z.boolean()])),
  enumLabels: z.record(z.string(), z.string()),
  visibleWhen: ruleSchema,
  disabledWhen: ruleSchema,
  requiredWhen: ruleSchema,
} satisfies ShapeOf<FieldPatch>;

const fieldPatchSchema = z.strictObject(patchKeySchemas).partial();

const keySchemas: ReadonlyMap<string, z.ZodType> = new Map(Object.entries(patchKeySchemas));

interface ReadPatch {
  readonly patch?: FieldPatch;
  readonly dropped: readonly string[];
}

function isValidKey([key, value]: readonly [string, unknown]): boolean {
  return keySchemas.get(key)?.safeParse(value).success === true;
}

function readPatch(name: string, value: unknown): ReadPatch {
  if (!isRecord(value)) return { dropped: [`rules.${name}`] };
  const entries = Object.entries(value);
  const patch = fieldPatchSchema.parse(Object.fromEntries(entries.filter(isValidKey)));
  const dropped = entries
    .filter((entry) => !isValidKey(entry))
    .map(([key]) => `rules.${name}.${key}`);
  return { patch, dropped };
}

export function readFieldRules(payload: Readonly<Record<string, unknown>>): RuntimeRules {
  const read = Object.entries(payload).map(
    ([name, value]) => [name, readPatch(name, value)] as const,
  );
  return {
    fields: Object.fromEntries(
      read.flatMap(([name, { patch }]) => (patch === undefined ? [] : [[name, patch]])),
    ),
    dropped: read.flatMap(([, { dropped }]) => dropped),
  };
}
