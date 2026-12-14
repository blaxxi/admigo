import Color from "colorjs.io";
import { THEME_FONTS, checkThemeCss, readThemeChoice, updateThemeCss } from "@admigo/ui/theme";
import type { ThemeChoice, ThemeFamily, ThemeNeutral, ThemeTint } from "@admigo/ui/theme";
import type { ScriptFont } from "./scripts.js";
import type { Scheme, StyleTokens } from "./tokens.js";

export interface MappedFont {
  readonly kind: "sans" | "mono";
  readonly family: string;
}

export interface SiteTokens {
  readonly tokens: StyleTokens;
  readonly palette: ReadonlyMap<string, string>;
  readonly scripts: readonly ScriptFont[];
  readonly google: ReadonlyMap<string, string>;
  readonly navAccent?: boolean;
}

export interface Mapped {
  readonly choice: ThemeChoice;
  readonly taken: readonly string[];
  readonly localFonts: readonly MappedFont[];
}

const ACCENT_NAMES = [
  "brand",
  "brand-primary",
  "primary",
  "accent",
  "brand-500",
  "brand-600",
  "primary-500",
  "primary-600",
  "accent-500",
  "accent-600",
  "theme",
  "main",
  "link",
];
const INK_NAMES = [
  "foreground",
  "ink",
  "text",
  "text-primary",
  "fg",
  "body",
  "ink-900",
  "gray-900",
  "neutral-900",
];
const PAPER_NAMES = ["background", "paper", "page", "bg", "surface", "canvas", "base"];
const SANS_NAMES = ["font-sans", "font-body", "font-base", "font-family", "font-text"];
const MONO_NAMES = ["font-mono", "font-code"];
const RADIUS_NAMES = ["radius", "radius-md", "border-radius", "rounded", "radius-lg"];
const GENERIC_FAMILIES = new Set([
  "ui-sans-serif",
  "ui-serif",
  "ui-monospace",
  "system-ui",
  "-apple-system",
  "blinkmacsystemfont",
  "segoe ui",
  "roboto",
  "helvetica",
  "helvetica neue",
  "arial",
  "sans-serif",
  "serif",
  "monospace",
  "menlo",
  "monaco",
  "consolas",
  "sf mono",
  "sfmono-regular",
  "apple color emoji",
  "segoe ui emoji",
  "segoe ui symbol",
  "noto color emoji",
  "inherit",
  "initial",
]);
const MONO_NAME = /mono|code|courier|consol/i;
const MIN_ACCENT_CHROMA = 0.05;
const MIN_TINT_CHROMA = 0.003;
const TEXT_CHROMA = 0.012;
const PAPER_CHROMA = 0.004;
const MAX_TINT = 2;
const TINT_STEP = 0.25;
const MAX_RADIUS = 16;
const ROOT_FONT_SIZE = 16;
const DEFAULT_SPACING = 0.25;
const SPACING_RANGE = [0.2, 0.3] as const;
const MAX_DEPTH = 8;
const CONTRAST_ROUNDS = 6;
const PRECISION = 3;
const HSL_CHANNELS =
  /^-?\d+(?:\.\d+)?(?:deg)?\s+\d+(?:\.\d+)?%\s+\d+(?:\.\d+)?%(?:\s*\/\s*[\d.]+%?)?$/;
const LENGTH = /^(-?\d*\.?\d+)(px|rem)$/;

function closing(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    if (text[index] === ")") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function splitTop(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts;
}

function lookup(site: SiteTokens, scheme: Scheme, name: string): string | undefined {
  return (
    (scheme === "dark" ? site.tokens.dark.get(name) : undefined) ??
    site.tokens.light.get(name) ??
    site.palette.get(name)
  );
}

function resolve(site: SiteTokens, scheme: Scheme, value: string, depth = 0): string | undefined {
  if (depth > MAX_DEPTH) return undefined;
  const start = value.indexOf("var(");
  if (start === -1) return value.trim();
  const end = closing(value, start + "var".length);
  if (end === -1) return undefined;
  const [name = "", ...fallback] = splitTop(value.slice(start + "var(".length, end));
  const found = lookup(site, scheme, name);
  const replacement =
    found === undefined
      ? fallback.length === 0
        ? undefined
        : resolve(site, scheme, fallback.join(", "), depth + 1)
      : resolve(site, scheme, found, depth + 1);
  if (replacement === undefined) return undefined;
  return resolve(
    site,
    scheme,
    `${value.slice(0, start)}${replacement}${value.slice(end + 1)}`,
    depth + 1,
  );
}

function color(value: string | undefined): Color | undefined {
  if (value === undefined) return undefined;
  const text = HSL_CHANNELS.test(value) ? `hsl(${value})` : value;
  try {
    return new Color(text).to("oklch");
  } catch {
    return undefined;
  }
}

function oklch(value: Color): string {
  const [l, c, h] = value.toGamut({ space: "srgb" }).coords;
  return `oklch(${(l ?? 0).toFixed(PRECISION)} ${(c ?? 0).toFixed(PRECISION)} ${Math.round(Number.isNaN(h ?? 0) ? 0 : (h ?? 0))})`;
}

interface Found {
  readonly name: string;
  readonly value: Color;
}

function variants(name: string): string[] {
  return [`--color-${name}`, `--${name}`];
}

function tokenColor(
  site: SiteTokens,
  scheme: Scheme,
  names: readonly string[],
  minimum = 0,
): Found | undefined {
  for (const name of names)
    for (const variable of variants(name)) {
      const raw = site.tokens[scheme].get(variable);
      if (raw === undefined) continue;
      const value = color(resolve(site, scheme, raw));
      if (value !== undefined && (value.coords[1] ?? 0) >= minimum)
        return { name: variable, value };
    }
  return undefined;
}

function darkOf(site: SiteTokens, found: Found): Color | undefined {
  const raw = site.tokens.dark.get(found.name) ?? site.tokens.light.get(found.name);
  const value = color(raw === undefined ? undefined : resolve(site, "dark", raw));
  if (value === undefined || (value.coords[1] ?? 0) < MIN_ACCENT_CHROMA) return undefined;
  return value.deltaE(found.value, "2000") === 0 ? undefined : value;
}

function hueOf(value: Color): number {
  const hue = value.coords[2] ?? 0;
  return Math.round(Number.isNaN(hue) ? 0 : hue);
}

function neutralOf(site: SiteTokens): ThemeNeutral | ThemeTint | undefined {
  const ink = tokenColor(site, "light", INK_NAMES);
  const paper = tokenColor(site, "light", PAPER_NAMES);
  if (ink === undefined && paper === undefined) return undefined;
  const inkChroma = ink?.value.coords[1] ?? 0;
  const paperChroma = paper?.value.coords[1] ?? 0;
  const source = inkChroma / TEXT_CHROMA >= paperChroma / PAPER_CHROMA ? ink : paper;
  const ratio = source === ink ? inkChroma / TEXT_CHROMA : paperChroma / PAPER_CHROMA;
  if (source === undefined || (inkChroma < MIN_TINT_CHROMA && paperChroma < MIN_TINT_CHROMA))
    return "neutral";
  const tint = {
    hue: hueOf(source.value),
    chroma: Math.min(MAX_TINT, Math.round(ratio / TINT_STEP) * TINT_STEP),
  };
  return tint;
}

function families(stack: string): string[] {
  return splitTop(stack)
    .map((part) => part.replace(/^["']|["']$/g, "").trim())
    .filter((family) => family !== "" && !family.startsWith("var("));
}

function brandFamily(stack: string | undefined): string | undefined {
  if (stack === undefined) return undefined;
  return families(stack).find((family) => !GENERIC_FAMILIES.has(family.toLowerCase()));
}

function stackOf(site: SiteTokens, names: readonly string[]): string | undefined {
  for (const name of names) {
    const raw = site.tokens.light.get(`--${name}`);
    if (raw === undefined) continue;
    const value = resolve(site, "light", raw);
    if (value !== undefined && brandFamily(value) !== undefined) return value;
  }
  return undefined;
}

function sansStack(site: SiteTokens): string | undefined {
  return (
    stackOf(site, SANS_NAMES) ??
    site.tokens.rootFonts
      .map((stack) => resolve(site, "light", stack))
      .find((stack) => brandFamily(stack) !== undefined) ??
    site.scripts.find(({ family }) => !MONO_NAME.test(family))?.family
  );
}

function monoStack(site: SiteTokens): string | undefined {
  return (
    stackOf(site, MONO_NAMES) ?? site.scripts.find(({ family }) => MONO_NAME.test(family))?.family
  );
}

function normalized(family: string): string {
  return family.toLowerCase().replace(/\s+variable$/, "");
}

type FontPick =
  | { readonly kind: "bundled"; readonly value: string; readonly family: string }
  | { readonly kind: "custom"; readonly value: ThemeFamily; readonly local: boolean };

function pickFont(site: SiteTokens, kind: "sans" | "mono", family: string): FontPick | undefined {
  const known = THEME_FONTS[kind].find(
    (font) =>
      normalized(font.name) === normalized(family) ||
      normalized(font.family) === normalized(family),
  );
  if (known !== undefined) return { kind: "bundled", value: known.id, family: known.name };
  const google = site.google.get(normalized(family));
  if (google !== undefined)
    return { kind: "custom", value: { family, stylesheet: google }, local: false };
  if (site.tokens.faces.some((face) => normalized(face.family) === normalized(family)))
    return { kind: "custom", value: { family }, local: true };
  return undefined;
}

function rem(value: string | undefined): number | undefined {
  const match = LENGTH.exec(value?.trim() ?? "");
  if (match === null) return undefined;
  const amount = Number(match[1]);
  return match[2] === "px" ? amount / ROOT_FONT_SIZE : amount;
}

function radiusOf(site: SiteTokens): number | undefined {
  for (const name of RADIUS_NAMES) {
    const raw = site.tokens.light.get(`--${name}`);
    const size = rem(raw === undefined ? undefined : resolve(site, "light", raw));
    if (size !== undefined)
      return Math.max(0, Math.min(MAX_RADIUS, Math.round(size * ROOT_FONT_SIZE)));
  }
  return undefined;
}

function spacingOf(site: SiteTokens): number | undefined {
  const raw = site.tokens.light.get("--spacing");
  const size = rem(raw === undefined ? undefined : resolve(site, "light", raw));
  if (size === undefined || size === DEFAULT_SPACING) return undefined;
  return Math.max(SPACING_RANGE[0], Math.min(SPACING_RANGE[1], size));
}

function readable(choice: ThemeChoice): ThemeChoice {
  let current = choice;
  for (let round = 0; round < CONTRAST_ROUNDS; round += 1) {
    const issues = checkThemeCss(updateThemeCss(undefined, current));
    if (issues.length === 0) return current;
    const light = issues.find((issue) => issue.variable === "--admigo-accent");
    const dark = issues.find((issue) => issue.variable === "--admigo-accent-dark");
    if (light === undefined && dark === undefined) {
      if (typeof current.neutral === "string" || current.neutral.chroma <= 0) return current;
      current = {
        ...current,
        neutral: { ...current.neutral, chroma: Math.max(0, current.neutral.chroma - TINT_STEP) },
      };
      continue;
    }
    current = {
      ...current,
      ...(light !== undefined && { accent: light.suggestion }),
      ...(dark !== undefined && { accentDark: dark.suggestion }),
    };
  }
  return current;
}

function fontName(choice: ThemeChoice, kind: "sans" | "mono"): string {
  const value = choice[kind];
  return typeof value === "string"
    ? (THEME_FONTS[kind].find(({ id }) => id === value)?.name ?? value)
    : value.family;
}

function isMonospace(family: string): boolean {
  return (
    MONO_NAME.test(family) ||
    THEME_FONTS.mono.some((font) => normalized(font.name) === normalized(family))
  );
}

function localFont(kind: "sans" | "mono", pick: FontPick | undefined): MappedFont[] {
  return pick?.kind === "custom" && pick.local ? [{ kind, family: pick.value.family }] : [];
}

export function mapSite(site: SiteTokens, base: ThemeChoice): Mapped | undefined {
  const accent = tokenColor(site, "light", ACCENT_NAMES, MIN_ACCENT_CHROMA);
  if (accent === undefined) return undefined;
  const accentDark = darkOf(site, accent);
  const neutral = neutralOf(site);
  const sansFamily = brandFamily(sansStack(site));
  const sans = sansFamily === undefined ? undefined : pickFont(site, "sans", sansFamily);
  const monoFamily = brandFamily(monoStack(site));
  const mono =
    monoFamily === undefined || !isMonospace(monoFamily)
      ? undefined
      : pickFont(site, "mono", monoFamily);
  const radius = radiusOf(site);
  const spacing = spacingOf(site);
  const proposed: ThemeChoice = {
    ...base,
    accent: oklch(accent.value),
    ...(accentDark !== undefined && { accentDark: oklch(accentDark) }),
    ...(neutral !== undefined && { neutral }),
    ...(sans !== undefined && { sans: sans.value }),
    ...(mono !== undefined && { mono: mono.value }),
    ...(radius !== undefined && { radius }),
    ...(spacing !== undefined && { spacing }),
    ...(site.navAccent === true && { navActive: "accent" as const }),
  };
  const fixed = readable(proposed);
  const choice = readThemeChoice(updateThemeCss(undefined, fixed)) ?? fixed;
  const adjusted = fixed.accent !== proposed.accent || fixed.accentDark !== proposed.accentDark;
  return {
    choice,
    taken: [
      adjusted ? "accent (lightness adjusted for contrast)" : "accent",
      ...(accentDark === undefined ? [] : ["dark accent"]),
      ...(neutral === undefined ? [] : ["neutrals"]),
      ...(sans === undefined ? [] : [`font ${fontName(choice, "sans")}`]),
      ...(mono === undefined ? [] : [`mono ${fontName(choice, "mono")}`]),
      ...(radius === undefined ? [] : [`radius ${String(radius)}px`]),
      ...(spacing === undefined ? [] : ["density"]),
      ...(site.navAccent === true ? ["accent navigation"] : []),
    ],
    localFonts: [...localFont("sans", sans), ...localFont("mono", mono)],
  };
}
