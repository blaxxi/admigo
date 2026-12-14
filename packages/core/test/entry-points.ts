export type EntryPoint =
  "." | "./adapter" | "./openapi" | "./postgrest" | "./graphql" | "./testing" | "./primitives";

export const ENTRY_SOURCES: Readonly<Record<EntryPoint, string>> = {
  ".": "src/index.ts",
  "./adapter": "src/adapter/index.ts",
  "./openapi": "src/openapi/index.ts",
  "./postgrest": "src/postgrest/index.ts",
  "./graphql": "src/graphql/index.ts",
  "./testing": "src/testing/index.ts",
  "./primitives": "src/primitives/index.ts",
};

function isEntryPoint(key: string): key is EntryPoint {
  return Object.hasOwn(ENTRY_SOURCES, key);
}

export const ENTRY_POINTS: readonly EntryPoint[] = Object.keys(ENTRY_SOURCES).filter(isEntryPoint);
