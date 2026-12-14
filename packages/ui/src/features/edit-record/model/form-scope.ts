import { createContext, useContext } from "react";

type Values = Readonly<Record<string, unknown>>;

export const FormScope = createContext<Values | undefined>(undefined);

export function useFormScope(): Values | undefined {
  return useContext(FormScope);
}
