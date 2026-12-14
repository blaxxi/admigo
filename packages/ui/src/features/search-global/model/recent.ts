import { useEffect } from "react";
import { useCurrentUser } from "@/entities/session";
import { useStoredJson, writeStoredJson } from "@/shared/lib";

export interface RecentRecord {
  readonly resource: string;
  readonly id: string;
}

const KEY = "admigo:recent";
const LIMIT = 8;

function isRecent(value: unknown): value is RecentRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "resource") === "string" &&
    typeof Reflect.get(value, "id") === "string"
  );
}

export function parseRecent(value: unknown): readonly RecentRecord[] {
  return Array.isArray(value)
    ? value.filter(isRecent).map(({ resource, id }) => ({ resource, id }))
    : [];
}

export function withRecent(
  list: readonly RecentRecord[],
  entry: RecentRecord,
): readonly RecentRecord[] {
  const rest = list.filter((item) => item.resource !== entry.resource || item.id !== entry.id);
  return [entry, ...rest].slice(0, LIMIT);
}

function useRecentKey(): string {
  const user = useCurrentUser();
  return `${KEY}:${String(user?.id ?? user?.email ?? "guest")}`;
}

export function useRecentRecords(): readonly RecentRecord[] {
  return useStoredJson(useRecentKey(), parseRecent);
}

export function useRememberRecord(resource: string, id: string | undefined): void {
  const key = useRecentKey();
  const list = useRecentRecords();
  const known = id !== undefined && list[0]?.resource === resource && list[0].id === id;
  useEffect(() => {
    if (id === undefined || known) return;
    writeStoredJson(key, withRecent(list, { resource, id }));
  }, [id, key, known, list, resource]);
}
