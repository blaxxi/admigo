import { createContext, use } from "react";
import type { ColorSchemeState } from "./color-scheme";

export type Appearance = ColorSchemeState;

const AppearanceContext = createContext<Appearance | undefined>(undefined);

export const AppearanceProvider = AppearanceContext;

export function useAppearance(): Appearance {
  const appearance = use(AppearanceContext);
  if (appearance === undefined) {
    throw new Error("AppearanceProvider is missing above this component.");
  }
  return appearance;
}
