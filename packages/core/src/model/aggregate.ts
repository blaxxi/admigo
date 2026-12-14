import type { Filter } from "./query.js";

export type AggregateFn = "count" | "sum" | "avg" | "min" | "max";

export type TimeBucket = "day" | "week" | "month";

export interface AggregateRequest {
  readonly metric: { readonly fn: AggregateFn; readonly field?: string };
  readonly groupBy?: { readonly field: string; readonly bucket?: TimeBucket | "hour" };
  readonly filters?: readonly Filter[];
}

export interface AggregateBucket {
  readonly key: string | null;
  readonly value: number;
}
