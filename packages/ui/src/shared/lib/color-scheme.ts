import { useLayoutEffect, useSyncExternalStore } from "react";
import { storedSetting, useStoredSetting } from "./stored-setting";

export type ColorSchemeSetting = "light" | "dark" | "system";
export type ColorSchemeChoice = ColorSchemeSetting | "switch";

const DARK_QUERY = "(prefers-color-scheme: dark)";
const DARK_CLASS = "dark";
const colorSchemeSetting = storedSetting<ColorSchemeSetting>("admigo.color-scheme", [
  "light",
  "dark",
  "system",
]);

function subscribeToSystem(listener: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

function systemPrefersDark(): boolean {
  return window.matchMedia(DARK_QUERY).matches;
}

export interface ColorSchemeState {
  readonly scheme: ColorSchemeSetting;
  readonly resolved: "light" | "dark";
  readonly switchable: boolean;
  readonly setScheme: (scheme: ColorSchemeSetting) => void;
}

function ignore(): void {}

export function useColorScheme(choice: ColorSchemeChoice): ColorSchemeState {
  const stored = useStoredSetting(colorSchemeSetting, "system");
  const switchable = choice === "switch";
  const scheme = switchable ? stored : choice;
  const prefersDark = useSyncExternalStore(subscribeToSystem, systemPrefersDark);
  const resolved = scheme === "system" ? (prefersDark ? "dark" : "light") : scheme;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle(DARK_CLASS, resolved === "dark");
    return () => root.classList.remove(DARK_CLASS);
  }, [resolved]);

  return {
    scheme,
    resolved,
    switchable,
    setScheme: switchable ? colorSchemeSetting.write : ignore,
  };
}
