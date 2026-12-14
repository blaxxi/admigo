import type { Query } from "@admigo/core";

const remembered = new Map<string, Query>();

export function rememberList(resource: string, query: Query): void {
  remembered.set(resource, query);
}

export function recallList(resource: string): Query | undefined {
  return remembered.get(resource);
}
