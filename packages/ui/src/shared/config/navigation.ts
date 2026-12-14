import type { ReactNode } from "react";

export const NAV_GROUP_NAMES = [
  "work",
  "team",
  "billing",
  "sales",
  "catalog",
  "developers",
  "fleet",
  "logistics",
  "monitoring",
  "settings",
  "records",
  "system",
] as const;

export type NavGroupName = (typeof NAV_GROUP_NAMES)[number];

export type NavigationTarget =
  | string
  | {
      readonly resource: string;
      readonly label?: string;
      readonly title?: string;
      readonly views?: boolean;
    }
  | { readonly path: `/${string}`; readonly label?: string; readonly title?: string };

export interface NavigationHub {
  readonly label: string;
  readonly icon?: ReactNode;
  readonly items: readonly NavigationTarget[];
  readonly views?: boolean;
  readonly describe?: (count: number) => string;
}

export type NavigationItem = NavigationTarget | NavigationHub;

export interface NavigationGroup {
  readonly label: string;
  readonly items: readonly NavigationItem[];
  readonly roles?: readonly string[];
}
