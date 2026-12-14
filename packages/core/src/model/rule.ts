export type RuleOp =
  | "eq"
  | "neq"
  | "in"
  | "notIn"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "empty"
  | "notEmpty"
  | "some"
  | "startsWith"
  | "matches";

export interface RuleCondition {
  readonly field: string;
  readonly op: RuleOp;
  readonly value?: unknown;
  readonly valueField?: string;
  readonly where?: Rule;
}

export type Rule =
  | RuleCondition
  | { readonly all: readonly Rule[] }
  | { readonly any: readonly Rule[] }
  | { readonly not: Rule };
