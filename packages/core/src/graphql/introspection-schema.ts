import { z } from "zod";
import { DirectiveLocation } from "graphql";
import type { IntrospectionInputTypeRef, IntrospectionOutputTypeRef } from "graphql";

const base = { name: z.string(), description: z.string().nullish() };
const deprecated = { isDeprecated: z.boolean(), deprecationReason: z.string().nullable() };
const inputNamed = z.object({ kind: z.enum(["SCALAR", "ENUM", "INPUT_OBJECT"]), name: z.string() });
const outputNamed = z.object({
  kind: z.enum(["SCALAR", "ENUM", "OBJECT", "INTERFACE", "UNION"]),
  name: z.string(),
});
const inputNullable = z.union([
  inputNamed,
  z.object({ kind: z.literal("LIST"), ofType: z.lazy(() => inputRef) }),
]);
const inputRef: z.ZodType<IntrospectionInputTypeRef> = z.union([
  inputNullable,
  z.object({ kind: z.literal("NON_NULL"), ofType: inputNullable }),
]);
const outputNullable = z.union([
  outputNamed,
  z.object({ kind: z.literal("LIST"), ofType: z.lazy(() => outputRef) }),
]);
const outputRef: z.ZodType<IntrospectionOutputTypeRef> = z.union([
  outputNullable,
  z.object({ kind: z.literal("NON_NULL"), ofType: outputNullable }),
]);
const input = z.object({
  ...base,
  type: inputRef,
  defaultValue: z.string().nullable(),
  isDeprecated: z.boolean().optional(),
  deprecationReason: z.string().nullish(),
});
const field = z.object({ ...base, ...deprecated, type: outputRef, args: z.array(input) });
const objectRef = z.object({ kind: z.literal("OBJECT").default("OBJECT"), name: z.string() });
const interfaceRef = z.object({
  kind: z.literal("INTERFACE").default("INTERFACE"),
  name: z.string(),
});
const type = z.discriminatedUnion("kind", [
  z.object({ ...base, kind: z.literal("SCALAR"), specifiedByURL: z.string().nullish() }),
  z.object({
    ...base,
    kind: z.literal("OBJECT"),
    fields: z.array(field),
    interfaces: z.array(interfaceRef),
  }),
  z.object({
    ...base,
    kind: z.literal("INTERFACE"),
    fields: z.array(field),
    interfaces: z.array(interfaceRef).default([]),
    possibleTypes: z.array(objectRef),
  }),
  z.object({ ...base, kind: z.literal("UNION"), possibleTypes: z.array(objectRef) }),
  z.object({
    ...base,
    kind: z.literal("ENUM"),
    enumValues: z.array(z.object({ ...base, ...deprecated })),
  }),
  z.object({
    ...base,
    kind: z.literal("INPUT_OBJECT"),
    inputFields: z.array(input),
    isOneOf: z.boolean().default(false),
  }),
]);

export const introspectionSchema = z.object({
  __schema: z.object({
    description: z.string().nullish(),
    queryType: objectRef,
    mutationType: objectRef.nullable(),
    subscriptionType: objectRef.nullable(),
    types: z.array(type),
    directives: z.array(
      z.object({
        ...base,
        isRepeatable: z.boolean().optional(),
        isDeprecated: z.boolean().optional(),
        deprecationReason: z.string().nullish(),
        locations: z.array(z.enum(DirectiveLocation)),
        args: z.array(input),
      }),
    ),
  }),
});
