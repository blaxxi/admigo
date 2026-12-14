import type { Id } from "@admigo/core";
import { useRouter } from "@tanstack/react-router";
import { ACTION_PARAM, ITEM_PARAM, ROUTE_PATHS, TAB_PARAM } from "@/shared/config";

export interface RecordHrefOptions {
  readonly tab?: string;
  readonly action?: string;
  readonly item?: string | number;
  readonly query?: Readonly<Record<string, string | number | boolean>>;
}

export type RecordHref = (resource: string, id: Id, options?: RecordHrefOptions) => string;

export function useRecordHref(): RecordHref {
  const router = useRouter();
  return (resource, id, { tab, action, item, query = {} } = {}) =>
    router.buildLocation({
      to: ROUTE_PATHS.record,
      params: { resource, id: String(id) },
      search: {
        ...(tab === undefined ? {} : { [TAB_PARAM]: tab }),
        ...(action === undefined ? {} : { [ACTION_PARAM]: action }),
        ...(item === undefined ? {} : { [ITEM_PARAM]: String(item) }),
        ...Object.fromEntries(Object.entries(query).map(([key, value]) => [key, String(value)])),
      },
    }).publicHref;
}
