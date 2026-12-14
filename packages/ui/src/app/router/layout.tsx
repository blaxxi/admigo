import { createContext, use } from "react";
import type { ComponentType } from "react";
import { DefaultLayout } from "@/widgets/app-shell";
import type { AdmigoLayoutProps } from "@/widgets/app-shell";

const LayoutContext = createContext<ComponentType<AdmigoLayoutProps> | undefined>(undefined);

export const LayoutProvider = LayoutContext;

export function useLayout(): ComponentType<AdmigoLayoutProps> {
  return use(LayoutContext) ?? DefaultLayout;
}
