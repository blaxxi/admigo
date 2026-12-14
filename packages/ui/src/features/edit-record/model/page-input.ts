import { createContext, use } from "react";

type Values = Readonly<Record<string, unknown>>;

const PageInputContext = createContext<Values | undefined>(undefined);

export const PageInputProvider = PageInputContext;

export function usePageInput(): Values | undefined {
  return use(PageInputContext);
}
