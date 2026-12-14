export const LIST_ARCHETYPES = [
  "table",
  "board",
  "gallery",
  "calendar",
  "timeline",
  "map",
  "feed",
  "directory",
  "lookup",
  "chart",
  "settings",
] as const;

export interface ScopeSetting {
  readonly field: string;
  readonly default?: string | number | boolean;
}

export type ListArchetype = (typeof LIST_ARCHETYPES)[number];

export const RECORD_SHAPES = ["standard", "document", "profile", "ticket", "asset"] as const;

export type RecordShape = (typeof RECORD_SHAPES)[number];
