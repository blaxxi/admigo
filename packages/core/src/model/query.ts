export const FILTER_OPS = [
  "eq",
  "neq",
  "lt",
  "lte",
  "gt",
  "gte",
  "in",
  "notIn",
  "contains",
  "startsWith",
  "isNull",
  "hasAny",
  "hasAll",
  "hasNone",
] as const;

export type FilterOp = (typeof FILTER_OPS)[number];

export const FILTER_PERIODS = [
  "today",
  "yesterday",
  "week",
  "7d",
  "30d",
  "90d",
  "month",
  "last_month",
  "year",
] as const;

export type FilterPeriod = (typeof FILTER_PERIODS)[number];

export const MEMBERSHIP_OPS = [
  "hasAny",
  "hasAll",
  "hasNone",
] as const satisfies readonly FilterOp[];

export function isMembershipOp(op: FilterOp): op is (typeof MEMBERSHIP_OPS)[number] {
  return MEMBERSHIP_OPS.some((candidate) => candidate === op);
}

export interface Filter {
  readonly field: string;
  readonly op: FilterOp;
  readonly value: unknown;
}

export interface Sort {
  readonly field: string;
  readonly dir: "asc" | "desc";
}

export type Page =
  | { readonly kind: "offset"; readonly page: number; readonly perPage: number }
  | { readonly kind: "cursor"; readonly first: number; readonly after?: string };

export interface Query {
  readonly filters: readonly Filter[];
  readonly sort: readonly Sort[];
  readonly page: Page;
  readonly search?: string;
}

export type PlainRecord = Record<string, unknown>;

export interface ListResult<T extends object = PlainRecord> {
  readonly items: readonly T[];
  readonly total?: number;
  readonly nextCursor?: string;
  readonly pagination?: { readonly next?: Page; readonly prev?: Page; readonly last?: Page };
  readonly meta?: Readonly<Record<string, unknown>>;
}
