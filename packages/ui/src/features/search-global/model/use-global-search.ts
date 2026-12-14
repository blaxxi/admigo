import type { AdminResource, GlobalSearchResult } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useDebouncedValue } from "@tanstack/react-pacer";
import { useAdmin, keys } from "@/shared/api";
import { useFormat } from "@/shared/i18n";
import { usePhoneSearch } from "@/shared/lib";

export const MIN_TERM_LENGTH = 2;
const DEBOUNCE_MS = 200;
const SEARCH_STALE_MS = 30_000;

type Hit = GlobalSearchResult["hits"][number];
type Failure = GlobalSearchResult["failed"][number];

export interface HitGroup {
  readonly resource: AdminResource;
  readonly hits: readonly Hit[];
}

export interface GlobalSearch {
  readonly term: string;
  readonly searching: boolean;
  readonly groups: readonly HitGroup[];
  readonly failed: readonly (Failure & { readonly target: AdminResource })[];
  readonly settled: boolean;
}

export function useGlobalSearch(input: string): GlobalSearch {
  const admin = useAdmin();
  const format = useFormat();
  const [typed] = useDebouncedValue(input.trim(), { wait: DEBOUNCE_MS });
  const normal = usePhoneSearch(typed, format.phoneCountry);
  const term = normal ?? typed;
  const enabled = normal !== undefined && term.length >= MIN_TERM_LENGTH;
  const query = useQuery({
    queryKey: keys.search(term),
    queryFn: ({ signal }) => admin.search(term, { signal }),
    enabled,
    staleTime: SEARCH_STALE_MS,
  });
  const result = enabled ? query.data : undefined;
  const groups = admin.resources.flatMap((resource): HitGroup[] => {
    const hits = result?.hits.filter((hit) => hit.resource === resource.def.name) ?? [];
    return hits.length === 0 ? [] : [{ resource, hits }];
  });
  const failed = (result?.failed ?? []).flatMap((failure) => {
    const target = admin.findResource(failure.resource);
    return target === undefined ? [] : [{ ...failure, target }];
  });
  return {
    term,
    searching: normal === undefined || (enabled && query.isFetching),
    groups,
    failed,
    settled: enabled && result !== undefined && !query.isFetching,
  };
}
