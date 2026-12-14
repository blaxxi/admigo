import { z } from "zod";
import { oneOf } from "./mirror.js";
import type { ShapeOf } from "./mirror.js";
import type { FieldConstraints, Rule, RuleCondition } from "../model/index.js";

export const fieldConstraintsSchema = z.strictObject({
  minLength: z.number().optional(),
  maxLength: z.number().optional(),
  pattern: z.string().optional(),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  exclusiveMinimum: z.number().optional(),
  exclusiveMaximum: z.number().optional(),
  multipleOf: z.number().optional(),
  minItems: z.number().optional(),
  maxItems: z.number().optional(),
  uniqueItems: z.boolean().optional(),
  formatMinimum: z.string().optional(),
  formatMaximum: z.string().optional(),
} satisfies ShapeOf<FieldConstraints>);

const ruleConditionSchema = z.strictObject({
  field: z.string(),
  op: oneOf<RuleCondition["op"]>()(
    "eq",
    "neq",
    "in",
    "notIn",
    "gt",
    "gte",
    "lt",
    "lte",
    "empty",
    "notEmpty",
    "some",
    "startsWith",
    "matches",
  ),
  value: z.unknown().optional(),
  valueField: z.string().min(1).optional(),
  get where(): z.ZodOptional<z.ZodType<Rule>> {
    return ruleSchema.optional();
  },
} satisfies ShapeOf<RuleCondition>);

export const ruleSchema: z.ZodType<Rule> = z.lazy(() =>
  z.union([
    ruleConditionSchema,
    z.strictObject({ all: z.array(ruleSchema) }),
    z.strictObject({ any: z.array(ruleSchema) }),
    z.strictObject({ not: ruleSchema }),
  ]),
);
