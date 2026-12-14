import { useQueries } from "@tanstack/react-query";
import { get } from "es-toolkit/compat";
import { keys, useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import type { NavBadgeCount, NavBadgeSource } from "@/shared/config";

const EVERY_MINUTE_MS = 60_000;

export interface NavBadge {
  readonly count: number;
  readonly description?: string;
}

function numberAt(data: unknown, path: string): number {
  const value: unknown = get(data, path);
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : 0;
}

function countOf(data: unknown, count: NavBadgeCount): number {
  if (typeof count === "function") return count(data) ?? 0;
  const paths: readonly string[] = typeof count === "string" ? [count] : count;
  return paths.reduce((sum, path) => sum + numberAt(data, path), 0);
}

function inputOf(source: NavBadgeSource) {
  return source.query === undefined ? {} : { query: source.query };
}

export function useNavBadges(): ReadonlyMap<string, NavBadge> {
  const admin = useAdmin();
  const { badges = [] } = useSettings();
  const results = useQueries({
    queries: badges.map((source) => ({
      queryKey: keys.endpoint(source.operation, inputOf(source)),
      queryFn: ({ signal }: { readonly signal: AbortSignal }) =>
        admin.invoke(source.operation, inputOf(source), { signal }),
      refetchInterval: source.interval ?? EVERY_MINUTE_MS,
    })),
  });
  const totals = new Map<string, number>();
  badges.forEach((source, index) => {
    const data = results[index]?.data;
    if (data === undefined) return;
    for (const [key, count] of Object.entries(source.counts)) {
      totals.set(key, (totals.get(key) ?? 0) + countOf(data, count));
    }
  });
  const found = new Map<string, NavBadge>();
  for (const [key, count] of totals) {
    if (count <= 0) continue;
    const describe = badges.find((source) => source.describe?.[key] !== undefined)?.describe?.[key];
    found.set(key, { count, ...(describe === undefined ? {} : { description: describe(count) }) });
  }
  return found;
}
