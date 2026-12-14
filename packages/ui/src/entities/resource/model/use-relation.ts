import type { AdminResource, Id } from "@admigo/core";
import { useQueries, useQuery } from "@tanstack/react-query";
import { lookupQuery } from "./record-queries";

export interface RelatedRecord {
  readonly record: Readonly<Record<string, unknown>> | undefined;
  readonly loading: boolean;
}

export function useRelatedRecord(
  resource: AdminResource,
  id: Id,
  enabled = true,
  key?: string,
): RelatedRecord {
  const found = useQuery({ ...lookupQuery(resource, id, key), enabled });
  return { record: found.data, loading: enabled && found.isPending };
}

export interface RelatedLookup {
  readonly resource: AdminResource;
  readonly id: Id;
  readonly key?: string | undefined;
}

export function useRelatedRecords(
  lookups: readonly RelatedLookup[],
): readonly (Readonly<Record<string, unknown>> | undefined)[] {
  return useQueries({
    queries: lookups.map(({ resource, id, key }) => lookupQuery(resource, id, key)),
  }).map((found) => found.data);
}
