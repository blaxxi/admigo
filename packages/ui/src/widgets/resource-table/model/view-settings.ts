import { isRecord } from "@admigo/core/primitives";
import { useCallback } from "react";
import { useStoredJson, writeStoredJson } from "@/shared/lib";

export interface ViewSettings {
  readonly shown?: readonly string[];
  readonly pinned?: readonly string[];
  readonly widths: Readonly<Record<string, number>>;
  readonly groupBy?: string;
}

const EMPTY: ViewSettings = { widths: {} };
const PREFIX = "admigo:table:";

function strings(value: unknown): readonly string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
    ? value
    : undefined;
}

function widths(value: unknown): Readonly<Record<string, number>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] => typeof entry[1] === "number",
    ),
  );
}

export function parseViewSettings(value: unknown): ViewSettings {
  if (!isRecord(value)) return EMPTY;
  const shown = strings(value.shown);
  const pinned = strings(value.pinned);
  const groupBy = typeof value.groupBy === "string" ? value.groupBy : undefined;
  return {
    widths: widths(value.widths),
    ...(shown === undefined ? {} : { shown }),
    ...(pinned === undefined ? {} : { pinned }),
    ...(groupBy === undefined ? {} : { groupBy }),
  };
}

export interface ViewSettingsState {
  readonly settings: ViewSettings;
  readonly update: (
    next: Partial<ViewSettings> & { readonly groupBy?: string | undefined },
  ) => void;
}

export function useViewSettings(resource: string, view: string): ViewSettingsState {
  const key = `${PREFIX}${resource}:${view}`;
  const settings = useStoredJson(key, parseViewSettings);
  const update = useCallback(
    (next: Partial<ViewSettings>) => writeStoredJson(key, { ...settings, ...next }),
    [key, settings],
  );
  return { settings, update };
}
