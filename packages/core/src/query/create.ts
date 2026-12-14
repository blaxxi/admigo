import { withoutUndefined } from "../internal/defined.js";
import type { Query } from "../model/index.js";

export const DEFAULT_PER_PAGE = 25;

export function createQuery(partial: Partial<Query> = {}): Query {
  return {
    filters: [],
    sort: [],
    page: { kind: "offset", page: 1, perPage: DEFAULT_PER_PAGE },
    ...withoutUndefined(partial),
  };
}
