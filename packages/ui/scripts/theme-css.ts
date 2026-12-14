import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { NUMBER_KNOBS, formulaCss, knobVariable } from "../src/shared/config/formula";
import type { ColorKnob, NumberKnob } from "../src/shared/config/formula";
import { THEME_FONTS } from "../src/shared/config/look";
import { defaultTheme } from "../src/shared/config/theme";
import {
  ALIAS_TOKENS,
  CHROME_TOKENS,
  COLOR_TOKENS,
  DURATION_STEPS,
  ENTITY_HUES,
  HEIGHT_TOKENS,
  HUE_ROLES,
  NEUTRAL_HUE,
  NEUTRAL_SWATCH,
  RADIUS_STEPS,
  SELECTED_TOKEN,
  SHADOW_STEPS,
  SPACING_TOKENS,
  TEXT_STEPS,
  TINT_SHARE,
  WEIGHT_STEPS,
  dingToast,
  fontStack,
} from "../src/shared/config/tokens";
import type { ColorScheme, Theme } from "../src/shared/config/tokens";

const PERCENT = 100;

type Declaration = readonly [string, string];
type Declarations = readonly Declaration[];

function block(selector: string, declarations: Declarations): string {
  const body = declarations.map(([name, value]) => `  ${name}: ${value};`).join("\n");
  return `${selector} {\n${body}\n}\n`;
}

function colorDeclarations(theme: Theme, scheme: ColorScheme): Declarations {
  const palette = theme.palettes[scheme];
  return [
    ...COLOR_TOKENS.map((token): Declaration => [`--${token}`, formulaCss(palette[token])]),
    [
      `--${SELECTED_TOKEN}`,
      `color-mix(in oklch, var(--primary) ${Math.round(TINT_SHARE[scheme] * PERCENT)}%, transparent)`,
    ],
  ];
}

function aliasDeclarations(): Declarations {
  return Object.entries(ALIAS_TOKENS).map(([alias, token]) => [`--${alias}`, `var(--${token})`]);
}

function hueDeclarations(theme: Theme, scheme: ColorScheme): Declarations {
  return ENTITY_HUES.flatMap((hue) =>
    HUE_ROLES.map((role): Declaration => [`--hue-${hue}-${role}`, theme.hues[hue][scheme][role]]),
  );
}

function hueSelectors(): string {
  return [
    ...ENTITY_HUES.map((hue) =>
      block(
        `[data-hue="${hue}"]`,
        HUE_ROLES.map((role): Declaration => [`--hue-${role}`, `var(--hue-${hue}-${role})`]),
      ),
    ),
    block(
      `[data-hue="${NEUTRAL_HUE}"]`,
      HUE_ROLES.map((role): Declaration => [`--hue-${role}`, NEUTRAL_SWATCH[role]]),
    ),
  ].join("\n");
}

const RING = /^0 0 0 /;
const EDGE = /^inset 0 0 0 1px /;

function layers(shadow: string): readonly string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  [...shadow].forEach((char, index) => {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(shadow.slice(start, index).trim());
      start = index + 1;
    }
  });
  return [...parts, shadow.slice(start).trim()];
}

function shadowDeclarations(theme: Theme, scheme: ColorScheme): Declarations {
  const lift = layers(theme.shadows[scheme].raised).filter((layer) => !RING.test(layer));
  return [
    ...SHADOW_STEPS.map((step): Declaration => [
      `--admigo-shadow-${step}`,
      theme.shadows[scheme][step],
    ]),
    ["--admigo-edge", theme.edge[scheme]],
    ["--admigo-panel-shadow", lift.length === 0 ? "none" : lift.join(", ")],
    [
      "--admigo-panel-edge",
      `color-mix(in oklch, var(--border) calc(var(--admigo-surface-border) * 100%), ${theme.edge[scheme].replace(EDGE, "")})`,
    ],
  ];
}

function knobDeclarations(theme: Theme): Declarations {
  return [
    ...Object.entries(theme.colors).map(([name, formula]): Declaration => [
      knobVariable(name as ColorKnob),
      formulaCss(formula),
    ]),
    ...Object.entries(NUMBER_KNOBS).map(([name, value]): Declaration => [
      knobVariable(name as NumberKnob),
      String(value),
    ]),
    ["--admigo-radius", theme.radius],
    ["--admigo-font-sans", fontStack(theme.fonts.sans)],
    ["--admigo-font-mono", fontStack(theme.fonts.mono)],
    ["--admigo-optical-shift", "1px"],
  ];
}

function radiusValue([times, plus]: readonly [number, number]): string {
  const scaled = times === 1 ? "var(--admigo-radius)" : `var(--admigo-radius) * ${times}`;
  if (plus === 0) return times === 1 ? scaled : `calc(${scaled})`;
  const sum = `calc(${scaled} ${plus < 0 ? "-" : "+"} ${Math.abs(plus)}px)`;
  return plus < 0 ? `max(0px, ${sum})` : sum;
}

const SMALLEST_STEP = "xs";
const SMALLEST_CAP = "4px";

const SURFACE: Declarations = [
  ["--admigo-panel-gap", "calc(var(--admigo-surface-inset) * 8px)"],
  ["--admigo-panel-radius", "calc(var(--admigo-surface-inset) * var(--admigo-radius-lg))"],
  ["--admigo-panel-border-width", "calc(var(--admigo-surface-inset) * 1px)"],
  [
    "--admigo-card-border",
    "color-mix(in oklch, var(--border) calc((1 - var(--admigo-surface-shadow)) * 100%), transparent)",
  ],
  ["--admigo-chrome-edge", "calc((1 - var(--admigo-surface-inset)) * 1px)"],
];

function scaleDeclarations(theme: Theme): Declarations {
  return [
    ["--radius", "var(--admigo-radius)"],
    ...RADIUS_STEPS.map((step): Declaration => [
      `--admigo-radius-${step}`,
      step === SMALLEST_STEP
        ? `min(${SMALLEST_CAP}, ${radiusValue(theme.radiusSteps[step])})`
        : radiusValue(theme.radiusSteps[step]),
    ]),
    ...SURFACE,
    ["--border-w", theme.borderWidth],
    ...TEXT_STEPS.flatMap((step): Declarations => [
      [`--admigo-text-${step}`, theme.text[step].size],
      [`--admigo-text-${step}-leading`, theme.text[step].leading],
      [`--admigo-text-${step}-tracking`, theme.text[step].tracking],
    ]),
    ...WEIGHT_STEPS.map((step): Declaration => [
      `--admigo-weight-${step}`,
      String(theme.weights[step]),
    ]),
    ["--admigo-numeric", theme.numeric],
    ...SPACING_TOKENS.map((token): Declaration => [`--${token}`, theme.spacing[token]]),
    ...HEIGHT_TOKENS.map((token): Declaration => [`--${token}`, theme.heights[token]]),
    ...DURATION_STEPS.map((step): Declaration => [
      step === "base" ? "--admigo-duration" : `--admigo-duration-${step}`,
      theme.motion[step],
    ]),
    ["--admigo-easing", theme.motion.easing],
    ["--focus-width", theme.focus.width],
    ["--focus-offset", theme.focus.offset],
    ["--focus-inset", theme.focus.inset],
    ["--focus-color", "var(--ring)"],
  ];
}

function coarseDeclarations(theme: Theme): Declarations {
  return HEIGHT_TOKENS.flatMap((token): Declarations => {
    const value = theme.coarse[token];
    return value === undefined ? [] : [[`--${token}`, value]];
  });
}

const RESET: Declarations = [
  ["--radius-*", "initial"],
  ["--shadow-*", "initial"],
  ["--text-*", "initial"],
];

function themeDeclarations(): Declarations {
  return [
    ...RESET,
    ...[...COLOR_TOKENS, ...Object.keys(ALIAS_TOKENS), SELECTED_TOKEN].map((token): Declaration => [
      `--color-${token}`,
      `var(--${token})`,
    ]),
    ...HUE_ROLES.map((role): Declaration => [`--color-hue-${role}`, `var(--hue-${role})`]),
    ...RADIUS_STEPS.map((step): Declaration => [
      `--radius-${step}`,
      `var(--admigo-radius-${step})`,
    ]),
    ["--font-sans", "var(--admigo-font-sans)"],
    ["--font-heading", "var(--admigo-font-sans)"],
    ["--font-mono", "var(--admigo-font-mono)"],
    ...TEXT_STEPS.flatMap((step): Declarations => [
      [`--text-${step}`, `var(--admigo-text-${step})`],
      [`--text-${step}--line-height`, `var(--admigo-text-${step}-leading)`],
      [`--text-${step}--letter-spacing`, `var(--admigo-text-${step}-tracking)`],
    ]),
    ...WEIGHT_STEPS.map((step): Declaration => [
      `--font-weight-${step}`,
      `var(--admigo-weight-${step})`,
    ]),
    ...SHADOW_STEPS.map((step): Declaration => [
      `--shadow-${step}`,
      `var(--admigo-shadow-${step})`,
    ]),
    ["--shadow-edge", "var(--admigo-edge)"],
    ["--ease-out", "var(--admigo-easing)"],
    ["--default-transition-duration", "var(--admigo-duration)"],
    ["--default-transition-timing-function", "var(--admigo-easing)"],
  ];
}

function chromeBlock(): string {
  return block("[data-chrome]", [
    ...Object.entries(CHROME_TOKENS).map(([name, value]): Declaration => [
      `--${name}`,
      `var(--${value})`,
    ]),
    ["background-color", "var(--chrome)"],
    ["color", "var(--text)"],
  ]);
}

function renderThemeBlocks(theme: Theme): string {
  return [
    block(":root", [
      ["color-scheme", "light"],
      ...knobDeclarations(theme),
      ...scaleDeclarations(theme),
      ...shadowDeclarations(theme, "light"),
      ...colorDeclarations(theme, "light"),
      ...aliasDeclarations(),
      ...hueDeclarations(theme, "light"),
    ]),
    block(".dark", [
      ["color-scheme", "dark"],
      ...shadowDeclarations(theme, "dark"),
      ...colorDeclarations(theme, "dark"),
      ...hueDeclarations(theme, "dark"),
    ]),
    `@media (pointer: coarse) {\n${block(":root", coarseDeclarations(theme))}}\n`,
  ].join("\n");
}

function indent(css: string): string {
  return css
    .split("\n")
    .map((line) => (line === "" ? line : `  ${line}`))
    .join("\n");
}

export function renderThemeCss(): string {
  const layered = [renderThemeBlocks(defaultTheme), hueSelectors(), chromeBlock()].join("\n");
  return [
    "@custom-variant dark (&:is(.dark *));\n",
    block("@theme inline", themeDeclarations()),
    `@layer admigo {\n${indent(layered)}}\n`,
    block(":root .tst-viewport", Object.entries(dingToast)),
    block(":root .tst-viewport :is(.tst-desc, .tst-count, .tst-meta)", [
      ["opacity", "1"],
      ["color", "var(--text-secondary)"],
    ]),
    block(":root .tst-viewport .tst-secondary", [["color", "var(--text-secondary)"]]),
    block(":root .tst-viewport .tst-secondary:hover", [["color", "var(--tst-fg)"]]),
  ].join("\n");
}

function fontImports(theme: Theme): readonly string[] {
  return [...theme.fonts.sans.imports, ...theme.fonts.mono.imports];
}

function importRules(sources: readonly string[], layer: string): string {
  return sources.map((source) => `@import "${source}"${layer};\n`).join("");
}

export function renderFontFiles(): ReadonlyMap<string, string> {
  return new Map(
    [...THEME_FONTS.sans, ...THEME_FONTS.mono]
      .filter(({ bundled }) => !bundled)
      .map((font) => [`${font.id}.css`, importRules(font.sources, "")]),
  );
}

export function renderFontsCss(): string {
  return importRules(fontImports(defaultTheme), " layer(admigo)");
}

export async function formatCss(css: string, file: URL): Promise<string> {
  const options = await resolveConfig(file);
  return format(css, { ...options, filepath: fileURLToPath(file) });
}
