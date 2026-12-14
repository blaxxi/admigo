import { labelFromName, withAcronym } from "@admigo/core/primitives";
import { translationKey } from "@admigo/core";
import type { ActionDef, FieldDef, OperationDef, ResourceDef } from "@admigo/core";
import pluralize from "pluralize-esm";
import { upperFirst } from "es-toolkit/string";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { isLanguageCode, isLocaleName, languageName } from "@/shared/lib/format/language";
import { replacedText } from "@/shared/lib/format/replace";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];
type EnumValue = NonNullable<FieldDef["enumValues"]>[number];

export type LabelSurface = keyof NonNullable<FieldDef["surfaces"]>;

export interface Labels {
  resource(def: ResourceDef): string;
  resourceInline(def: ResourceDef): string;
  resourceOne(def: ResourceDef): string | undefined;
  resourceOneInline(def: ResourceDef): string | undefined;
  nouns(def: ResourceDef): { readonly one: string; readonly other: string };
  field(def: ResourceDef, field: FieldDef, surface?: LabelSurface): string;
  item(field: FieldDef): string | undefined;
  enumValue(def: ResourceDef, field: FieldDef, value: EnumValue, surface?: LabelSurface): string;
  relation(def: ResourceDef, relation: RelationDef): string;
  operation(operation: OperationDef | ActionDef): string;
}

const APP = "app";
const INLINE_SUFFIX = "_inline";
const ONE_SUFFIX = "_one";
const CAPITALISED_NOUNS: ReadonlySet<string> = new Set(["de", "lb"]);
const ACRONYM = /^\p{Lu}{2,}$/u;
const GENERIC_ITEM = /^(item|value|element|entry)s?$/i;
const SHOUTED = /^[\p{Lu}\d_\-\s]+$/u;
const LAST_WORD = /(\p{L}+)$/u;
const MASS_NOUNS: ReadonlySet<string> = new Set(["data", "media", "metadata"]);

export function schemaLabel(text: string): string {
  return text.split(" ").map(withAcronym).join(" ");
}

const CAPITALISED_WORD = /^\p{Lu}\p{Ll}+$/u;

export function sentenceLabel(text: string): string {
  return text
    .split(" ")
    .map((word, index) =>
      index > 0 && CAPITALISED_WORD.test(word) ? word.toLocaleLowerCase() : word,
    )
    .join(" ");
}

export function inlineLabel(text: string, language: string): string {
  const base = language.split("-")[0] ?? language;
  if (CAPITALISED_NOUNS.has(base)) return text;
  return text
    .split(" ")
    .map((word) => (ACRONYM.test(word) ? word : word.toLocaleLowerCase(language)))
    .join(" ");
}

export function humanize(value: EnumValue): string {
  if (typeof value !== "string") return String(value);
  return labelFromName(SHOUTED.test(value) ? value.toLowerCase() : value);
}

function withLastWord(noun: string, change: (word: string) => string): string {
  return noun.replace(LAST_WORD, (word) => change(word));
}

export function pluralNoun(noun: string): string {
  return withLastWord(noun, (word) => (pluralize.isSingular(word) ? pluralize.plural(word) : word));
}

export function singularNoun(noun: string): string {
  return withLastWord(noun, (word) =>
    pluralize.isPlural(word) && !MASS_NOUNS.has(word.toLowerCase())
      ? pluralize.singular(word)
      : word,
  );
}

function operationId(operation: OperationDef | ActionDef): string {
  return "operationId" in operation ? operation.operationId : operation.id;
}

export function useLabel(): Labels {
  const { i18n } = useTranslation(APP);
  const languages = i18n.languages;
  return useMemo(() => {
    const find = (key: string): string | undefined => {
      for (const language of languages) {
        const value: unknown = i18n.getResource(language, APP, key);
        if (typeof value === "string") return value;
      }
      return undefined;
    };
    const lookup = (key: string, fallback: string): string => find(key) ?? fallback;
    const language = languageName(languages[0] ?? "en");
    const enumFallback = (field: FieldDef, value: EnumValue): string => {
      const declared = field.enumLabels?.[String(value)];
      if (declared !== undefined) return declared;
      const replaced = typeof value === "string" ? replacedText(field, value) : value;
      if (replaced !== value) return String(replaced);
      if (typeof value === "string" && isLocaleName(field.name) && isLanguageCode(value)) {
        const name = language(value.replace("_", "-"));
        if (name !== value.replace("_", "-")) return name;
      }
      return humanize(value);
    };
    const resourceInline = (def: ResourceDef): string => {
      const key = translationKey({ resource: def.name });
      const translated = find(key);
      const inline = inlineLabel(translated ?? schemaLabel(def.label), languages[0] ?? "en");
      return (
        find(`${key}${INLINE_SUFFIX}`) ??
        def.noun?.other ??
        (translated === undefined ? pluralNoun(inline) : inline)
      );
    };
    return {
      resource: (def) => lookup(translationKey({ resource: def.name }), schemaLabel(def.label)),
      resourceInline,
      resourceOne: (def) => {
        const one = find(`${translationKey({ resource: def.name })}${ONE_SUFFIX}`);
        return one ?? (def.noun?.one === undefined ? undefined : upperFirst(def.noun.one));
      },
      resourceOneInline: (def) => {
        const one = find(`${translationKey({ resource: def.name })}${ONE_SUFFIX}`);
        return one === undefined ? def.noun?.one : inlineLabel(one, languages[0] ?? "en");
      },
      nouns: (def) => {
        const key = translationKey({ resource: def.name });
        const other = resourceInline(def);
        const one = find(`${key}${ONE_SUFFIX}`);
        if (one !== undefined) return { one: inlineLabel(one, languages[0] ?? "en"), other };
        const counted = def.noun?.one ?? (find(key) === undefined ? singularNoun(other) : other);
        return { one: counted, other };
      },
      field: (def, field, surface) =>
        (surface === undefined ? undefined : field.surfaces?.[surface]?.label) ??
        lookup(translationKey({ resource: def.name, field: field.name }), schemaLabel(field.label)),
      item: (field) => {
        const own = field.items?.label;
        if (own === undefined || own === field.label || GENERIC_ITEM.test(own)) return undefined;
        return inlineLabel(schemaLabel(own), languages[0] ?? "en");
      },
      enumValue: (def, field, value, surface) =>
        (surface === "form" || surface === "filter"
          ? field.surfaces?.[surface]?.enumLabels?.[String(value)]
          : undefined) ??
        lookup(
          translationKey({ resource: def.name, field: field.name, value }),
          enumFallback(field, value),
        ),
      relation: (def, relation) =>
        lookup(
          translationKey({ resource: def.name, relation: relation.name }),
          schemaLabel(relation.label),
        ),
      operation: (operation) =>
        lookup(
          translationKey({ operation: operationId(operation) }),
          sentenceLabel(schemaLabel(operation.label)),
        ),
    };
  }, [i18n, languages]);
}
