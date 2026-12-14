import { match } from "@formatjs/intl-localematcher";
import type { AdmigoMessages } from "./messages";

type CatalogModule = { readonly default: AdmigoMessages };

const LOCALE_FILE = /^\.\/locales\/([^/]+)\/admigo\.ts$/;

const loaders = new Map(
  Object.entries(import.meta.glob<CatalogModule>("./locales/*/admigo.ts")).flatMap(
    ([path, load]) => {
      const locale = LOCALE_FILE.exec(path)?.[1];
      return locale === undefined ? [] : [[locale, load] as const];
    },
  ),
);

export function shippedLocales(): readonly string[] {
  return [...loaders.keys()];
}

const NO_MATCH = "";

function shippedMatch(locale: string): string {
  return match([locale], shippedLocales(), NO_MATCH, { algorithm: "lookup" });
}

export async function loadShippedCatalog(locale: string): Promise<AdmigoMessages | undefined> {
  const load = loaders.get(shippedMatch(locale));
  return load === undefined ? undefined : structuredClone((await load()).default);
}
