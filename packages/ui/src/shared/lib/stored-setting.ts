import { useMemo, useSyncExternalStore } from "react";

type Area = "local" | "session";

function storageOf(area: Area): Storage {
  return area === "local" ? localStorage : sessionStorage;
}

export function readStored(key: string, area: Area = "local"): string | undefined {
  try {
    return storageOf(area).getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

export function writeStored(key: string, value: string, area: Area = "local"): boolean {
  try {
    storageOf(area).setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export interface StoredSetting<T extends string> {
  readonly read: () => T | undefined;
  readonly write: (value: T) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export function storedSetting<T extends string>(
  key: string,
  values: readonly T[] | ((value: string) => value is T),
): StoredSetting<T> {
  const listeners = new Set<() => void>();
  let unsaved: T | undefined;
  const isValue = (value: string | undefined): value is T =>
    value !== undefined &&
    (typeof values === "function" ? values(value) : values.some((known) => known === value));

  function read(): T | undefined {
    const stored = unsaved ?? readStored(key);
    return isValue(stored) ? stored : undefined;
  }

  function write(value: T): void {
    unsaved = writeStored(key, value) ? undefined : value;
    listeners.forEach((listener) => listener());
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    window.addEventListener("storage", listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", listener);
    };
  }

  return { read, write, subscribe };
}

export function useStoredSetting<T extends string>(setting: StoredSetting<T>, fallback: T): T {
  return useSyncExternalStore(setting.subscribe, setting.read) ?? fallback;
}

const jsonListeners = new Set<() => void>();
const unsavedJson = new Map<string, string>();

function subscribeJson(listener: () => void): () => void {
  jsonListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    jsonListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function parseJson(raw: string | undefined): unknown {
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function writeStoredJson(key: string, value: unknown): void {
  const raw = JSON.stringify(value);
  if (writeStored(key, raw)) unsavedJson.delete(key);
  else unsavedJson.set(key, raw);
  jsonListeners.forEach((listener) => listener());
}

export function useStoredJson<T>(key: string, parse: (value: unknown) => T): T {
  const raw = useSyncExternalStore(subscribeJson, () => unsavedJson.get(key) ?? readStored(key));
  return useMemo(() => parse(parseJson(raw)), [raw, parse]);
}
