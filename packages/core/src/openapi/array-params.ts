import type { RestQueryMapping } from "./mapping-types.js";

export type ArrayParams = Pick<RestQueryMapping["filter"], "arrayParams" | "arraySeparator">;

const LIST_SUFFIX = "[]";

export function arrayParamPairs(
  name: string,
  texts: readonly string[],
  { arrayParams = "join", arraySeparator }: ArrayParams,
): (readonly [string, string])[] {
  if (name.endsWith(LIST_SUFFIX) || arrayParams === "repeat")
    return texts.map((text) => [name, text] as const);
  if (arrayParams === "brackets")
    return texts.map((text) => [`${name}${LIST_SUFFIX}`, text] as const);
  return [[name, texts.join(arraySeparator)]];
}
