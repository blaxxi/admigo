import type { ColorKnobs, Formula } from "./formula";

export type ColorScheme = "light" | "dark";

export const COLOR_SCHEMES = ["light", "dark"] as const satisfies readonly ColorScheme[];
export const TINT_SHARE: Readonly<Record<ColorScheme, number>> = { light: 0.07, dark: 0.14 };

export const COLOR_TOKENS = [
  "background",
  "canvas",
  "fill-subtle",
  "fill",
  "border-subtle",
  "border",
  "border-strong",
  "text-strong",
  "text",
  "text-secondary",
  "text-tertiary",
  "icon",
  "popover",
  "primary",
  "primary-hover",
  "primary-active",
  "primary-foreground",
  "destructive",
  "destructive-foreground",
  "success",
  "success-foreground",
  "warning",
  "warning-foreground",
  "info",
  "info-foreground",
  "solid-foreground",
  "invert",
  "invert-foreground",
  "ring",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "chrome",
  "chrome-text-strong",
  "chrome-text",
  "chrome-text-secondary",
  "chrome-text-tertiary",
  "chrome-icon",
  "chrome-fill",
  "chrome-fill-subtle",
  "chrome-border",
  "chrome-ring",
  "chrome-active",
  "chrome-active-text",
] as const;

export const CHROME_TOKENS = {
  "text-strong": "chrome-text-strong",
  text: "chrome-text",
  "text-secondary": "chrome-text-secondary",
  "text-tertiary": "chrome-text-tertiary",
  icon: "chrome-icon",
  fill: "chrome-fill",
  "fill-subtle": "chrome-fill-subtle",
  border: "chrome-border",
  "border-subtle": "chrome-border",
  ring: "chrome-ring",
} as const;

export type ColorToken = (typeof COLOR_TOKENS)[number];

export const ALIAS_TOKENS = {
  foreground: "text",
  "foreground-strong": "text-strong",
  "foreground-faint": "icon",
  "muted-foreground": "text-secondary",
  card: "background",
  "card-foreground": "text",
  "popover-foreground": "text",
  secondary: "fill",
  "secondary-foreground": "text-strong",
  muted: "fill-subtle",
  accent: "fill",
  "accent-foreground": "text-strong",
  input: "border-strong",
  sidebar: "chrome",
  "sidebar-foreground": "chrome-text",
  "sidebar-primary": "primary",
  "sidebar-primary-foreground": "primary-foreground",
  "sidebar-accent": "chrome-fill",
  "sidebar-accent-foreground": "chrome-text-strong",
  "sidebar-border": "chrome-border",
  "sidebar-ring": "chrome-ring",
} as const satisfies Readonly<Record<string, ColorToken>>;

export type AliasToken = keyof typeof ALIAS_TOKENS;

export const SELECTED_TOKEN = "fill-selected";

export type Palette = Readonly<Record<ColorToken, Formula>>;

export const ENTITY_HUES = [
  "red",
  "orange",
  "amber",
  "green",
  "teal",
  "blue",
  "violet",
  "pink",
] as const;

export type EntityHue = (typeof ENTITY_HUES)[number];

export const VALUE_HUES = [
  "teal",
  "blue",
  "violet",
  "pink",
] as const satisfies readonly EntityHue[];
export const NEUTRAL_HUE = "neutral";
export type StatusHue = EntityHue | typeof NEUTRAL_HUE;
export const HUE_ROLES = ["bg", "fg", "dot", "fill", "ink"] as const;
export type HueRole = (typeof HUE_ROLES)[number];
export type HueSwatch = Readonly<Record<HueRole, string>>;

export const NEUTRAL_SWATCH: HueSwatch = {
  bg: "var(--fill)",
  fg: "var(--text-secondary)",
  dot: "var(--icon)",
  fill: "var(--fill)",
  ink: "var(--text-strong)",
};

export const RADIUS_STEPS = ["xs", "sm", "md", "lg", "xl"] as const;
export const TEXT_STEPS = ["2xs", "xs", "sm", "base", "lg", "title", "xl", "2xl"] as const;
export const WEIGHT_STEPS = ["normal", "medium", "semibold"] as const;
export const SHADOW_STEPS = ["pop", "panel", "dialog", "raised"] as const;
export const DURATION_STEPS = ["instant", "fast", "base", "slow"] as const;
export const SPACING_TOKENS = [
  "gutter",
  "gap-inline",
  "gap-controls",
  "gap-group",
  "gap-section",
  "cell-px",
] as const;
export const HEIGHT_TOKENS = [
  "row-h",
  "table-header-h",
  "group-row-h",
  "table-footer-h",
  "app-header-h",
  "title-row-h",
  "toolbar-h",
  "filter-row-h",
  "nav-item-h",
  "control-h",
  "field-h",
  "chip-h",
  "detail-row-h",
  "menu-item-h",
] as const;

export type RadiusStep = (typeof RADIUS_STEPS)[number];
export type TextStep = (typeof TEXT_STEPS)[number];
export type WeightStep = (typeof WEIGHT_STEPS)[number];
export type ShadowStep = (typeof SHADOW_STEPS)[number];
export type DurationStep = (typeof DURATION_STEPS)[number];
export type SpacingToken = (typeof SPACING_TOKENS)[number];
export type HeightToken = (typeof HEIGHT_TOKENS)[number];

export interface FontFamily {
  readonly family: string;
  readonly fallback: string;
  readonly imports: readonly string[];
}

export interface TextSize {
  readonly size: string;
  readonly leading: string;
  readonly tracking: string;
}

export interface Theme {
  readonly colors: ColorKnobs;
  readonly palettes: Readonly<Record<ColorScheme, Palette>>;
  readonly hues: Readonly<Record<EntityHue, Readonly<Record<ColorScheme, HueSwatch>>>>;
  readonly radius: string;
  readonly radiusSteps: Readonly<Record<RadiusStep, readonly [times: number, plus: number]>>;
  readonly borderWidth: string;
  readonly fonts: Readonly<Record<"sans" | "mono", FontFamily>>;
  readonly text: Readonly<Record<TextStep, TextSize>>;
  readonly weights: Readonly<Record<WeightStep, number>>;
  readonly numeric: "tabular-nums" | "normal";
  readonly spacing: Readonly<Record<SpacingToken, string>>;
  readonly heights: Readonly<Record<HeightToken, string>>;
  readonly coarse: Readonly<Partial<Record<HeightToken, string>>>;
  readonly motion: Readonly<Record<DurationStep, string>> & { readonly easing: string };
  readonly shadows: Readonly<Record<ColorScheme, Readonly<Record<ShadowStep, string>>>>;
  readonly edge: Readonly<Record<ColorScheme, string>>;
  readonly focus: { readonly width: string; readonly offset: string; readonly inset: string };
}

const GENERIC_FAMILY = /^(ui-[a-z-]+|system-ui|sans-serif|serif|monospace)$/;

export function fontStack({ family, fallback }: FontFamily): string {
  const name = GENERIC_FAMILY.test(family) ? family : `"${family}"`;
  return `${name}, ${fallback}`;
}

export const dingToast = {
  "--tst-bg": "var(--popover)",
  "--tst-fg": "var(--text)",
  "--tst-ring": "var(--border)",
  "--tst-success": "var(--success)",
  "--tst-error": "var(--destructive)",
  "--tst-warning": "var(--warning)",
  "--tst-info": "var(--info)",
  "--tst-radius": "var(--admigo-radius-lg)",
  "font-family": "var(--admigo-font-sans)",
} as const;
