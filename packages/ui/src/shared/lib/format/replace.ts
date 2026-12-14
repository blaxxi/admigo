import type { FieldDef } from "@admigo/core";
import { escapeRegExp } from "es-toolkit/string";

type Replacements = Readonly<Record<string, string>>;

interface Replacer {
  readonly pattern: RegExp;
  readonly words: ReadonlyMap<string, string>;
}

const replacers = new WeakMap<Replacements, Replacer>();

function replacerOf(replacements: Replacements): Replacer {
  const known = replacers.get(replacements);
  if (known !== undefined) return known;
  const entries = Object.entries(replacements).sort(([a], [b]) => b.length - a.length);
  const replacer = {
    pattern: new RegExp(entries.map(([from]) => escapeRegExp(from)).join("|"), "giu"),
    words: new Map(entries.map(([from, to]) => [from.toLocaleLowerCase(), to])),
  };
  replacers.set(replacements, replacer);
  return replacer;
}

export function replacedText(field: FieldDef | undefined, text: string): string {
  const replacements = field?.replace;
  if (replacements === undefined || Object.keys(replacements).length === 0) return text;
  const { pattern, words } = replacerOf(replacements);
  return text.replace(pattern, (found) => words.get(found.toLocaleLowerCase()) ?? found);
}
