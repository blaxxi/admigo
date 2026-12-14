import type { OptionSource } from "../../model/index.js";

const PICKED = "$picked.";
const RECORD = "$record.";
const HEAD = /^[^.[\]]+/;

export interface OptionDependency {
  readonly field: string;
  readonly suffix: string;
  readonly named: string;
}

function headOf(path: string): string {
  return HEAD.exec(path)?.[0] ?? path;
}

export function eachDependsOn<T>(dependsOn: T | readonly T[] | undefined): readonly T[] {
  const none: readonly T[] = [];
  return dependsOn === undefined ? none : none.concat(dependsOn);
}

export function optionDependencies(source: OptionSource): readonly OptionDependency[] {
  if (source.kind === "static" || source.kind === "meta") return [];
  if (source.kind === "record")
    return source.from === undefined
      ? []
      : [{ field: source.from, suffix: "from", named: source.from }];
  return eachDependsOn<{ readonly field: string }>(source.dependsOn).flatMap(({ field: named }) => {
    if (named.startsWith(RECORD)) return [];
    const field = named.startsWith(PICKED) ? headOf(named.slice(PICKED.length)) : named;
    return [{ field, suffix: "dependsOn", named }];
  });
}
