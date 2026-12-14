import { formatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import type { RawHotkeyChord } from "@tanstack/react-hotkeys";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { Ref } from "react";

export interface ShortcutEntry {
  readonly keys: string;
  readonly label: string;
}

export interface ShortcutOptions {
  readonly label?: string;
  readonly enabled?: boolean;
}

export const ShortcutScope = createContext<HTMLElement | null | undefined>(undefined);

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === "function") ref(value);
  else if (ref) ref.current = value;
}

export function useShortcutScope<T extends HTMLElement>(
  forwarded?: Ref<T>,
): readonly [T | null, (node: T | null) => void] {
  const [node, setNode] = useState<T | null>(null);
  const ref = useCallback(
    (next: T | null) => {
      setNode(next);
      assignRef(forwarded, next);
    },
    [forwarded],
  );
  return [node, ref];
}

const MODIFIERS = ["mod", "ctrl", "shift", "alt", "meta"] as const;

export function chordOf(keys: string): RawHotkeyChord {
  const parts = keys.split("+").map((part) => part.trim());
  const key = parts.at(-1) ?? "";
  const named = new Set(parts.slice(0, -1).map((part) => part.toLowerCase()));
  return {
    key,
    ...Object.fromEntries(MODIFIERS.filter((name) => named.has(name)).map((name) => [name, true])),
  };
}

const registered = new Map<symbol, ShortcutEntry>();
const listeners = new Set<() => void>();
let snapshot: readonly ShortcutEntry[] = [];

function publish(): void {
  snapshot = [...registered.values()];
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useShortcut(
  keys: string,
  handler: (event: KeyboardEvent) => void,
  options: ShortcutOptions = {},
): void {
  const enabled = options.enabled ?? true;
  const scope = useContext(ShortcutScope);
  useHotkey(
    chordOf(keys),
    (event) => {
      event.preventDefault();
      handler(event);
    },
    scope === undefined
      ? { enabled }
      : { enabled: enabled && scope !== null, target: scope, capture: true },
  );
  const { label } = options;
  useEffect(() => {
    if (label === undefined || !enabled) return undefined;
    const id = Symbol(keys);
    registered.set(id, { keys: formatForDisplay(chordOf(keys)), label });
    publish();
    return () => {
      registered.delete(id);
      publish();
    };
  }, [keys, label, enabled]);
}

export function useRegisteredShortcuts(): readonly ShortcutEntry[] {
  return useSyncExternalStore(subscribe, () => snapshot);
}
