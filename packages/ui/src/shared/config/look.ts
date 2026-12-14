import {
  contrastRatio,
  formatColor,
  mixColors,
  oklchColor,
  oklchCoords,
  parseColor,
  toSrgbGamut,
  withAlpha,
} from "./color";
import type { Color } from "./color";
import { NUMBER_KNOBS, formulaColor, knobVariable, literal } from "./formula";
import type { ColorKnob, ColorKnobs, Formula, NumberKnob, NumberKnobs, Scope } from "./formula";
import { defaultTheme } from "./theme";
import { COLOR_SCHEMES, COLOR_TOKENS, fontStack } from "./tokens";
import type { ColorScheme, ColorToken, FontFamily } from "./tokens";

export type ThemeNeutral = "neutral" | "cool" | "warm" | "olive" | "mauve";
export type ThemeSurface = "flat" | "bordered" | "elevated";
export type ThemeSidebar = "plain" | "tinted" | "inverted";
export type ThemeNavActive = "neutral" | "accent";

export interface ThemeTint {
  readonly hue: number;
  readonly chroma: number;
}

export interface ThemeFamily {
  readonly family: string;
  readonly stylesheet?: string;
}

export interface ThemeChoice {
  readonly accent: string;
  readonly accentDark?: string;
  readonly neutral: ThemeNeutral | ThemeTint;
  readonly sans: string | ThemeFamily;
  readonly mono: string | ThemeFamily;
  readonly radius: number;
  readonly spacing?: number;
  readonly surface: ThemeSurface;
  readonly sidebar: ThemeSidebar;
  readonly chart: readonly [number, number, number];
  readonly iconStroke: number;
  readonly navActive?: ThemeNavActive;
  readonly source?: string;
}

export interface ThemePreset {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly choice: ThemeChoice;
}

export interface ThemeFont {
  readonly id: string;
  readonly name: string;
  readonly family: string;
  readonly sources: readonly string[];
  readonly bundled: boolean;
  readonly opticalShift: number;
}

export interface ContrastIssue {
  readonly scheme: ColorScheme;
  readonly foreground: string;
  readonly background: string;
  readonly ratio: number;
  readonly minimum: number;
  readonly variable: string;
  readonly suggestion: string;
}

const SANS_FALLBACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO_FALLBACK = 'ui-monospace, "SF Mono", Menlo, monospace';

function variable(
  id: string,
  name: string,
  family: string,
  { bundled = false, opticalShift = 1 }: { bundled?: boolean; opticalShift?: number } = {},
): ThemeFont {
  return { id, name, family, sources: [`@fontsource-variable/${id}`], bundled, opticalShift };
}

export const THEME_FONTS: {
  readonly sans: readonly ThemeFont[];
  readonly mono: readonly ThemeFont[];
} = {
  sans: [
    variable("golos-text", "Golos Text", "Golos Text Variable", { bundled: true }),
    variable("inter", "Inter", "Inter Variable"),
    variable("geist", "Geist", "Geist Variable", { opticalShift: 0 }),
    variable("ibm-plex-sans", "IBM Plex Sans", "IBM Plex Sans Variable", { opticalShift: 0 }),
    variable("manrope", "Manrope", "Manrope Variable"),
    variable("onest", "Onest", "Onest Variable", { opticalShift: 0 }),
  ],
  mono: [
    variable("jetbrains-mono", "JetBrains Mono", "JetBrains Mono Variable", { bundled: true }),
    variable("geist-mono", "Geist Mono", "Geist Mono Variable"),
    {
      id: "ibm-plex-mono",
      name: "IBM Plex Mono",
      family: "IBM Plex Mono",
      sources: ["400", "500", "600"].map((weight) => `@fontsource/ibm-plex-mono/${weight}.css`),
      bundled: false,
      opticalShift: 1,
    },
  ],
};

const NEUTRALS: Readonly<Record<ThemeNeutral, readonly [hue: number, chroma: number]>> = {
  neutral: [265, 0],
  cool: [262, 1],
  warm: [75, 1],
  olive: [150, 1],
  mauve: [320, 1],
};

type Knobs<K extends NumberKnob> = Readonly<Record<K, number>>;

const SURFACES: Readonly<
  Record<ThemeSurface, Knobs<"surface-inset" | "surface-border" | "surface-shadow">>
> = {
  flat: { "surface-inset": 0, "surface-border": 0, "surface-shadow": 0 },
  bordered: { "surface-inset": 1, "surface-border": 1, "surface-shadow": 0 },
  elevated: { "surface-inset": 1, "surface-border": 0, "surface-shadow": 1 },
};

const SIDEBARS: Readonly<Record<ThemeSidebar, Knobs<"sidebar-invert" | "sidebar-tint">>> = {
  plain: { "sidebar-invert": 0, "sidebar-tint": 0 },
  tinted: { "sidebar-invert": 0, "sidebar-tint": 1 },
  inverted: { "sidebar-invert": 1, "sidebar-tint": 0 },
};

export const THEME_NEUTRALS = Object.keys(NEUTRALS) as readonly ThemeNeutral[];
export const THEME_SURFACES = Object.keys(SURFACES) as readonly ThemeSurface[];
export const THEME_SIDEBARS = Object.keys(SIDEBARS) as readonly ThemeSidebar[];

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: "harbor",
    name: "Harbor",
    summary: "Cool slate grays, electric cobalt accent, flat hairlines, plain sidebar",
    choice: {
      accent: "oklch(0.54 0.23 262)",
      neutral: "cool",
      sans: "golos-text",
      mono: "jetbrains-mono",
      radius: 6,
      surface: "flat",
      sidebar: "plain",
      chart: [325, 150, 40],
      iconStroke: 1.5,
    },
  },
  {
    id: "linen",
    name: "Linen",
    summary: "Warm paper grays, vivid orange accent, a soft raised panel",
    choice: {
      accent: "oklch(0.55 0.175 38)",
      neutral: "warm",
      sans: "manrope",
      mono: "jetbrains-mono",
      radius: 8,
      surface: "elevated",
      sidebar: "plain",
      chart: [262, 150, 325],
      iconStroke: 1.5,
    },
  },
  {
    id: "graphite",
    name: "Graphite",
    summary: "Pure grays, vivid violet accent, hairline panel next to a dark rail",
    choice: {
      accent: "oklch(0.55 0.24 286)",
      neutral: "neutral",
      sans: "inter",
      mono: "geist-mono",
      radius: 5,
      surface: "bordered",
      sidebar: "inverted",
      chart: [345, 255, 150],
      iconStroke: 1.5,
    },
  },
  {
    id: "field",
    name: "Field",
    summary: "Green-gray neutrals, signal green accent, square corners, technical type",
    choice: {
      accent: "oklch(0.52 0.132 152)",
      neutral: "olive",
      sans: "ibm-plex-sans",
      mono: "ibm-plex-mono",
      radius: 2,
      surface: "flat",
      sidebar: "plain",
      chart: [255, 45, 22],
      iconStroke: 1.75,
    },
  },
  {
    id: "plum",
    name: "Plum",
    summary: "Mauve grays, raspberry accent, round corners, outlined panel",
    choice: {
      accent: "oklch(0.555 0.225 352)",
      neutral: "mauve",
      sans: "onest",
      mono: "jetbrains-mono",
      radius: 10,
      surface: "bordered",
      sidebar: "tinted",
      chart: [285, 255, 45],
      iconStroke: 1.5,
    },
  },
];

const LAYER_ORDER = "@layer admigo, admigo-theme;";
const LAYER_OPEN = "@layer admigo-theme {";
const FONT_IMPORT =
  /^@import\s+(?:(["'])@admigo\/ui\/fonts\/[^"']+\1|url\((["'])[^"']+\2\)\s+layer\(admigo-theme\));\s*$/;
const STATEMENT = /^@(import|charset|layer)\b[^{]*;\s*$/;
const DECLARATION = /(--[\w-]+)\s*:\s*((?:"[^"]*"|'[^']*'|[^;"'])+);/g;
const PX = /^(-?\d+(?:\.\d+)?)px$/;
const WHITE = "oklch(1 0 0)";
const TEXT = 4.5;
const MARK = 3;
const PRECISION = 3;
const PRINT_WIDTH = 100;
const LIGHTNESS_STEP = 0.01;
const DEFAULT_SHIFT = 0;
const SOURCE_VARIABLE = "--admigo-theme-source";
const STRING = /^(["'])(.*)\1$/;
const FIRST_FAMILY = /^(["'])([^"']+)\1/;
const REM = /^(\d+(?:\.\d+)?)rem$/;

type FontKind = "sans" | "mono";

function font(kind: FontKind, id: string): ThemeFont {
  const found = THEME_FONTS[kind].find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`Unknown ${kind} font "${id}".`);
  return found;
}

function familyOf(kind: FontKind, value: string | ThemeFamily): string {
  return typeof value === "string" ? font(kind, value).family : value.family;
}

function stack(kind: FontKind, value: string | ThemeFamily): string {
  const family: FontFamily = {
    family: familyOf(kind, value),
    fallback: kind === "sans" ? SANS_FALLBACK : MONO_FALLBACK,
    imports: [],
  };
  return fontStack(family);
}

function opticalShift(value: string | ThemeFamily): number {
  return typeof value === "string" ? font("sans", value).opticalShift : DEFAULT_SHIFT;
}

function quoted(text: string): string {
  return `"${text.replace(/["\\\n\r]/g, " ")}"`;
}

function stylesheetVariable(kind: FontKind): string {
  return `--admigo-font-${kind}-stylesheet`;
}

function tint(neutral: ThemeNeutral | ThemeTint): ThemeTint {
  if (typeof neutral !== "string") return neutral;
  const [hue, chroma] = NEUTRALS[neutral];
  return { hue, chroma };
}

function onAccent(accent: string): string {
  const color = parseColor(accent);
  if (contrastRatio(parseColor(WHITE), color) >= TEXT) return WHITE;
  const [, , hue] = oklchCoords(color);
  return `oklch(0.2 0.02 ${Math.round(hue)})`;
}

function numbers(choice: ThemeChoice): NumberKnobs {
  const { hue, chroma } = tint(choice.neutral);
  return {
    ...NUMBER_KNOBS,
    "neutral-hue": hue,
    "neutral-chroma": chroma,
    ...SURFACES[choice.surface],
    ...SIDEBARS[choice.sidebar],
    "chart-hue-3": choice.chart[0],
    "chart-hue-4": choice.chart[1],
    "chart-hue-5": choice.chart[2],
    "icon-stroke": choice.iconStroke,
    "nav-accent": choice.navActive === "accent" ? 1 : 0,
  };
}

type Declaration = readonly [string, string];

function stylesheetDeclaration(kind: FontKind, value: string | ThemeFamily): Declaration[] {
  return typeof value === "string" || value.stylesheet === undefined
    ? []
    : [[stylesheetVariable(kind), quoted(value.stylesheet)]];
}

function declarations(choice: ThemeChoice): readonly Declaration[] {
  return [
    ...(choice.source === undefined ? [] : [[SOURCE_VARIABLE, quoted(choice.source)] as const]),
    [knobVariable("accent"), choice.accent],
    [knobVariable("on-accent"), onAccent(choice.accent)],
    ...(choice.accentDark === undefined
      ? []
      : ([
          [knobVariable("accent-dark"), choice.accentDark],
          [knobVariable("on-accent-dark"), onAccent(choice.accentDark)],
        ] as const)),
    ...Object.entries(numbers(choice)).map(
      ([name, value]) => [knobVariable(name as NumberKnob), String(value)] as const,
    ),
    ["--admigo-radius", `${choice.radius}px`],
    ...(choice.spacing === undefined ? [] : [["--spacing", `${choice.spacing}rem`] as const]),
    ["--admigo-font-sans", stack("sans", choice.sans)],
    ...stylesheetDeclaration("sans", choice.sans),
    ["--admigo-optical-shift", `${String(opticalShift(choice.sans))}px`],
    ["--admigo-font-mono", stack("mono", choice.mono)],
    ...stylesheetDeclaration("mono", choice.mono),
  ];
}

function importStatement(target: string): string {
  return `@import ${target};`;
}

function fontImport(kind: FontKind, value: string | ThemeFamily): string | undefined {
  if (typeof value !== "string")
    return value.stylesheet === undefined
      ? undefined
      : importStatement(`url(${JSON.stringify(value.stylesheet)}) layer(admigo-theme)`);
  const { bundled, id } = font(kind, value);
  return bundled ? undefined : importStatement(JSON.stringify(`@admigo/ui/fonts/${id}.css`));
}

function fontImports(choice: ThemeChoice): readonly string[] {
  return [fontImport("sans", choice.sans), fontImport("mono", choice.mono)].filter(
    (line) => line !== undefined,
  );
}

function layerBlock(choice: ThemeChoice): string {
  const body = declarations(choice)
    .map(([name, value]) => {
      const line = `    ${name}: ${value};`;
      return line.length > PRINT_WIDTH ? `    ${name}:\n      ${value};` : line;
    })
    .join("\n");
  return `${LAYER_OPEN}\n  :root {\n${body}\n  }\n}\n`;
}

export function renderThemeBlock(choice: ThemeChoice): string {
  return [[LAYER_ORDER, ...fontImports(choice)].join("\n"), layerBlock(choice)].join("\n\n");
}

function closingBrace(css: string, open: number): number {
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    const char = css[index];
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return css.length - 1;
}

interface Split {
  readonly managed: string | undefined;
  readonly statements: readonly string[];
  readonly body: string;
}

function split(css: string): Split {
  const start = css.indexOf(LAYER_OPEN);
  const managed =
    start === -1
      ? undefined
      : css.slice(start, closingBrace(css, start + LAYER_OPEN.length - 1) + 1);
  const rest = managed === undefined ? css : css.replace(managed, "");
  const lines = rest.split("\n");
  const statements: string[] = [];
  let index = 0;
  for (; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.trim() === "") continue;
    if (!STATEMENT.test(line.trim())) break;
    if (line.trim() !== LAYER_ORDER && !FONT_IMPORT.test(line.trim())) statements.push(line.trim());
  }
  return { managed, statements, body: lines.slice(index).join("\n").trim() };
}

export function updateThemeCss(existing: string | undefined, choice: ThemeChoice): string {
  const { statements, body } = split(existing ?? "");
  const head = [LAYER_ORDER, ...fontImports(choice), ...statements].join("\n");
  return [head, layerBlock(choice), ...(body === "" ? [] : [`${body}\n`])]
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n");
}

function values(css: string): ReadonlyMap<string, string> {
  return new Map(
    [...css.matchAll(DECLARATION)].map(([, name, value]) => [name ?? "", (value ?? "").trim()]),
  );
}

function keyOf<K extends string>(
  table: Readonly<Record<K, Readonly<Record<string, number>>>>,
  read: ReadonlyMap<string, string>,
): K | undefined {
  return (Object.keys(table) as K[]).find((key) =>
    Object.entries(table[key]).every(
      ([name, value]) => Number(read.get(knobVariable(name as NumberKnob))) === value,
    ),
  );
}

function unquoted(value: string | undefined): string | undefined {
  return value === undefined ? undefined : STRING.exec(value)?.[2];
}

function fontChoice(
  kind: FontKind,
  read: ReadonlyMap<string, string>,
): string | ThemeFamily | undefined {
  const value = read.get(`--admigo-font-${kind}`);
  const family = FIRST_FAMILY.exec(value ?? "")?.[2];
  const known = THEME_FONTS[kind].find((font) => font.family === family);
  if (known !== undefined) return known.id;
  if (family === undefined) return undefined;
  const stylesheet = unquoted(read.get(stylesheetVariable(kind)));
  return stylesheet === undefined ? { family } : { family, stylesheet };
}

function neutralChoice(read: ReadonlyMap<string, string>): ThemeNeutral | ThemeTint | undefined {
  const hue = numberOf(read, "neutral-hue");
  const chroma = numberOf(read, "neutral-chroma");
  const named = THEME_NEUTRALS.find((name) => {
    const [presetHue, presetChroma] = NEUTRALS[name];
    return chroma === presetChroma && (presetChroma === 0 || hue === presetHue);
  });
  if (named !== undefined) return named;
  return hue === undefined || chroma === undefined ? undefined : { hue, chroma };
}

function numberOf(read: ReadonlyMap<string, string>, name: NumberKnob): number | undefined {
  const value = read.get(knobVariable(name));
  return value === undefined || Number.isNaN(Number(value)) ? undefined : Number(value);
}

export function readThemeChoice(css: string): ThemeChoice | undefined {
  const { managed } = split(css);
  if (managed === undefined) return undefined;
  const read = values(managed);
  const neutral = neutralChoice(read);
  const surface = keyOf(SURFACES, read);
  const sidebar = keyOf(SIDEBARS, read);
  const accent = read.get(knobVariable("accent"));
  const accentDark = read.get(knobVariable("accent-dark"));
  const sans = fontChoice("sans", read);
  const mono = fontChoice("mono", read);
  const radius = Number(PX.exec(read.get("--admigo-radius") ?? "")?.[1]);
  const spacing = REM.exec(read.get("--spacing") ?? "")?.[1];
  const source = unquoted(read.get(SOURCE_VARIABLE));
  const chart = (["chart-hue-3", "chart-hue-4", "chart-hue-5"] as const).map((name) =>
    numberOf(read, name),
  );
  const iconStroke = numberOf(read, "icon-stroke");
  const navAccent = numberOf(read, "nav-accent");
  const [first, second, third] = chart;
  if (
    neutral === undefined ||
    surface === undefined ||
    sidebar === undefined ||
    accent === undefined ||
    sans === undefined ||
    mono === undefined ||
    Number.isNaN(radius) ||
    first === undefined ||
    second === undefined ||
    third === undefined ||
    iconStroke === undefined
  )
    return undefined;
  return {
    accent,
    ...(accentDark !== undefined && { accentDark }),
    neutral,
    sans,
    mono,
    radius,
    ...(spacing !== undefined && { spacing: Number(spacing) }),
    surface,
    sidebar,
    chart: [first, second, third],
    iconStroke,
    ...(navAccent === 1 && { navActive: "accent" as const }),
    ...(source !== undefined && { source }),
  };
}

interface Rule {
  readonly selector: string;
  readonly body: string;
}

function rules(css: string): readonly Rule[] {
  return [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: (selector ?? "").trim(),
    body: body ?? "",
  }));
}

function parses(value: string): boolean {
  try {
    parseColor(value);
    return true;
  } catch {
    return false;
  }
}

const COLOR_KNOBS: readonly ColorKnob[] = ["accent", "accent-dark", "on-accent", "on-accent-dark"];

function scopeFor(css: string, scheme: ColorScheme): Scope {
  const numberValues: Record<string, number> = { ...NUMBER_KNOBS };
  const colors: Record<string, Formula> = { ...defaultTheme.colors };
  const tokens: Record<string, Formula> = { ...defaultTheme.palettes[scheme] };
  const applies = (selector: string) =>
    selector.includes(":root") || (scheme === "dark" && selector.includes(".dark"));
  for (const { selector, body } of rules(css)) {
    if (!applies(selector)) continue;
    for (const [name, value] of values(body)) {
      const knobName = name.replace("--admigo-", "");
      if (knobName in NUMBER_KNOBS && !Number.isNaN(Number(value))) {
        numberValues[knobName] = Number(value);
      } else if (COLOR_KNOBS.includes(knobName as ColorKnob) && name.startsWith("--admigo-")) {
        colors[knobName] = parses(value) ? literal(value) : (colors[knobName] ?? literal(WHITE));
      } else if (COLOR_TOKENS.includes(name.slice(2) as ColorToken) && parses(value)) {
        tokens[name.slice(2)] = literal(value);
      }
    }
  }
  return {
    numbers: numberValues as NumberKnobs,
    colors: colors as ColorKnobs,
    tokens,
  };
}

const TEXT_TOKENS: readonly ColorToken[] = [
  "text-strong",
  "text",
  "text-secondary",
  "text-tertiary",
  "primary",
  "destructive-foreground",
  "success-foreground",
  "warning-foreground",
  "info-foreground",
];

type Pair = readonly [ColorToken, ColorToken, number, under?: ColorToken];

const PAIRS: readonly Pair[] = [
  ...TEXT_TOKENS.flatMap((text) =>
    (["background", "canvas", "popover"] as const).map((surface) => [text, surface, TEXT] as const),
  ),
  ["primary-foreground", "primary", TEXT],
  ["primary-foreground", "primary-hover", TEXT],
  ...(["ring", "icon"] as const).flatMap((mark) =>
    (["background", "canvas"] as const).map((surface) => [mark, surface, MARK] as const),
  ),
  ...(["chart-1", "chart-3", "chart-4", "chart-5"] as const).map(
    (mark) => [mark, "background", MARK] as const,
  ),
  ...(
    ["chrome-text-strong", "chrome-text", "chrome-text-secondary", "chrome-text-tertiary"] as const
  ).map((text) => [text, "chrome", TEXT] as const),
  ["chrome-icon", "chrome", MARK],
  ["chrome-ring", "chrome", MARK],
  ["chrome-active-text", "chrome-active", TEXT, "chrome"],
];

const OWNERS: Partial<Record<ColorToken, Readonly<Record<ColorScheme, string>>>> = {
  primary: { light: knobVariable("accent"), dark: knobVariable("accent-dark") },
  ring: { light: knobVariable("accent"), dark: knobVariable("accent-dark") },
  "chart-1": { light: knobVariable("accent"), dark: knobVariable("accent-dark") },
  "primary-foreground": { light: knobVariable("on-accent"), dark: knobVariable("on-accent-dark") },
};

function suggest(foreground: Color, background: Color, minimum: number): string {
  const [l, c, h] = oklchCoords(foreground);
  const [backgroundL] = oklchCoords(background);
  const direction = backgroundL > 0.5 ? -1 : 1;
  let lightness = l;
  while (lightness >= 0 && lightness <= 1) {
    const candidate = toSrgbGamut(oklchColor(lightness, c, h));
    if (contrastRatio(candidate, background) >= minimum) {
      const [cl, cc, ch] = oklchCoords(candidate);
      return `oklch(${cl.toFixed(PRECISION)} ${cc.toFixed(PRECISION)} ${Math.round(ch)})`;
    }
    lightness += direction * LIGHTNESS_STEP;
  }
  return direction < 0 ? "oklch(0 0 0)" : WHITE;
}

function opaque(color: Color, background: Color): Color {
  const alpha = typeof color.alpha === "number" ? color.alpha : 1;
  if (alpha >= 1) return color;
  return mixColors(background, withAlpha(color, 1), alpha, "srgb");
}

export function checkThemeCss(css: string): readonly ContrastIssue[] {
  return COLOR_SCHEMES.flatMap((scheme) => {
    const scope = scopeFor(css, scheme);
    const resolve = (name: ColorToken) => formulaColor({ kind: "token", token: name }, scope);
    return PAIRS.flatMap(([foreground, background, minimum, under]) => {
      const back =
        under === undefined ? resolve(background) : opaque(resolve(background), resolve(under));
      const front = opaque(resolve(foreground), back);
      const ratio = contrastRatio(front, back);
      if (ratio >= minimum) return [];
      return [
        {
          scheme,
          foreground,
          background,
          ratio: Number(ratio.toFixed(2)),
          minimum,
          variable: OWNERS[foreground]?.[scheme] ?? `--${foreground}`,
          suggestion: suggest(front, back, minimum),
        },
      ];
    });
  });
}

export function resolveThemeColors(
  css: string,
  scheme: ColorScheme,
): Readonly<Record<ColorToken, string>> {
  const scope = scopeFor(css, scheme);
  return Object.fromEntries(
    COLOR_TOKENS.map((name) => [
      name,
      formatColor(formulaColor({ kind: "token", token: name }, scope), "oklch"),
    ]),
  ) as Record<ColorToken, string>;
}
