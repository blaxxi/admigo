import { basename, extname, join } from "node:path";
import { THEME_PRESETS } from "@admigo/ui/theme";
import type { ThemeChoice } from "@admigo/ui/theme";
import { collect, isUrl } from "./site/collect.js";
import type { Collected } from "./site/collect.js";
import { mapSite } from "./site/map.js";
import type { MappedFont } from "./site/map.js";
import { fontFileOf } from "./site/tokens.js";

export interface SiteBrand {
  readonly name?: string;
  readonly logo?: string;
}

export type SiteMatch =
  | {
      readonly kind: "matched";
      readonly choice: ThemeChoice;
      readonly brand: SiteBrand;
      readonly files: ReadonlyMap<string, string>;
    }
  | { readonly kind: "fallback"; readonly reason: string };

export interface SiteOptions {
  readonly base?: ThemeChoice;
  readonly ignore?: readonly string[];
  readonly allowPrivate?: boolean;
}

const FONT_DIRECTORY = "src/app/fonts";
const BRAND_DIRECTORY = "brand";
const MAX_SOURCES = 2;
const FONT_TYPES: Readonly<Record<string, readonly [mime: string, format: string]>> = {
  ".woff2": ["font/woff2", "woff2"],
  ".woff": ["font/woff", "woff"],
  ".ttf": ["font/ttf", "truetype"],
  ".otf": ["font/otf", "opentype"],
};
const SVG = /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i;
const CANDIDATE_DIRECTORIES = [
  "",
  "frontend",
  "web",
  "site",
  "client",
  "www",
  "apps/web",
  "apps/site",
];

function defaultChoice(): ThemeChoice {
  const harbor = THEME_PRESETS.find(({ id }) => id === "harbor") ?? THEME_PRESETS[0];
  if (harbor === undefined) throw new Error("No theme presets are available.");
  return harbor.choice;
}

function slug(family: string): string {
  return family
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function fileName(location: string): string {
  return basename(location.split(/[?#]/)[0] ?? location);
}

async function fontStylesheet(collected: Collected, font: MappedFont): Promise<string | undefined> {
  const rules: string[] = [];
  const faces = collected.tokens.faces.filter(
    ({ family }) => family.toLowerCase() === font.family.toLowerCase(),
  );
  for (const face of faces) {
    const reference = fontFileOf(face.src);
    const location = reference === undefined ? undefined : collected.locate(reference, face.base);
    const type = location === undefined ? undefined : FONT_TYPES[extname(fileName(location))];
    const data = location === undefined ? undefined : await collected.read(location);
    if (type === undefined || data === undefined) return undefined;
    const [mime, format] = type;
    const url = `data:${mime};base64,${Buffer.from(data).toString("base64")}`;
    rules.push(
      [
        "@font-face {",
        `  font-family: ${JSON.stringify(font.family)};`,
        `  src: url("${url}") format("${format}");`,
        ...face.descriptors.map(([property, value]) => `  ${property}: ${value};`),
        "}",
      ].join("\n"),
    );
  }
  return rules.length === 0 ? undefined : `${rules.join("\n\n")}\n`;
}

async function brandMark(
  collected: Collected,
): Promise<{ readonly name: string; readonly text: string } | undefined> {
  const decoder = new TextDecoder();
  for (const icon of collected.icons) {
    if (extname(fileName(icon)).toLowerCase() !== ".svg") continue;
    const data = await collected.read(icon);
    const text = data === undefined ? "" : decoder.decode(data);
    if (SVG.test(text)) return { name: fileName(icon), text };
  }
  return undefined;
}

function sourceLine(collected: Collected, taken: readonly string[]): string {
  const sources = collected.sources.length === 0 ? [collected.label] : collected.sources;
  const shown = sources.slice(0, MAX_SOURCES).join(" + ");
  const more =
    sources.length > MAX_SOURCES ? ` + ${String(sources.length - MAX_SOURCES)} more` : "";
  return `${shown}${more}: ${taken.join(", ")}`;
}

export async function matchSite(from: string, options: SiteOptions = {}): Promise<SiteMatch> {
  const base = options.base ?? defaultChoice();
  const collected = await collect(from, options);
  if (collected === undefined)
    return { kind: "fallback", reason: `No readable site was found at ${from}.` };
  const mapped = mapSite(collected, base);
  if (mapped === undefined)
    return {
      kind: "fallback",
      reason: `No brand color was found in ${isUrl(from) ? from : collected.label}; the preset look is kept.`,
    };
  let choice = mapped.choice;
  const taken = [...mapped.taken];
  const files = new Map<string, string>();
  for (const font of mapped.localFonts) {
    const stylesheet = await fontStylesheet(collected, font);
    if (stylesheet === undefined) {
      choice = { ...choice, [font.kind]: base[font.kind] };
      taken.push(`${font.family} files unreadable, kept the preset ${font.kind} font`);
      continue;
    }
    const name = `${slug(font.family)}.css`;
    files.set(`${FONT_DIRECTORY}/${name}`, stylesheet);
    choice = { ...choice, [font.kind]: { family: font.family, stylesheet: `./fonts/${name}` } };
  }
  const mark = await brandMark(collected);
  if (mark !== undefined) {
    files.set(`public/${BRAND_DIRECTORY}/${mark.name}`, mark.text);
    taken.push("logo");
  }
  return {
    kind: "matched",
    choice: { ...choice, source: sourceLine(collected, taken) },
    brand: {
      ...(collected.name !== undefined && { name: collected.name }),
      ...(mark !== undefined && { logo: `/${BRAND_DIRECTORY}/${mark.name}` }),
    },
    files,
  };
}

export async function findSiteSource(
  root: string,
  ignore: readonly string[] = [],
): Promise<string | undefined> {
  for (const directory of CANDIDATE_DIRECTORIES) {
    const path = directory === "" ? root : join(root, directory);
    const match = await matchSite(path, { ignore });
    if (match.kind === "matched") return path;
  }
  return undefined;
}
