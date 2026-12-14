import "../visual-lint/in-page/index.ts";
import { createContext, type PageKind, type Violation } from "../visual-lint/shared.ts";

export async function lintRendered(
  pageKind: PageKind,
  only?: readonly string[],
): Promise<readonly Violation[]> {
  const api = window.__admigoVisualLint;
  if (api === undefined) throw new Error("The visual lint script is not installed.");
  await api.settle(0);
  const result = await api.inspect(
    createContext({ pageKind, sidebar: "expanded", ...(only === undefined ? {} : { only }) }),
  );
  return result.violations;
}
