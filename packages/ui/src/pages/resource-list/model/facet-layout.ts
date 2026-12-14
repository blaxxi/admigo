import { useStoredJson, writeStoredJson } from "@/shared/lib";

const FACET_WIDTH = 240;

const FACET_KEY = "admigo:facet:";

interface FacetLayout {
  readonly width: number;
  readonly hidden: boolean;
}

function parseFacetLayout(value: unknown): FacetLayout {
  if (typeof value !== "object" || value === null) return { width: FACET_WIDTH, hidden: false };
  const width: unknown = Reflect.get(value, "width");
  const hidden: unknown = Reflect.get(value, "hidden");
  return {
    width: typeof width === "number" ? width : FACET_WIDTH,
    hidden: hidden === true,
  };
}

export function useFacetLayout(resource: string): FacetLayout & {
  readonly update: (next: Partial<FacetLayout>) => void;
} {
  const key = `${FACET_KEY}${resource}`;
  const layout = useStoredJson(key, parseFacetLayout);
  return { ...layout, update: (next) => writeStoredJson(key, { ...layout, ...next }) };
}
