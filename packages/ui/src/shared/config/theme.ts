import { inSrgbGamut, oklchColor } from "./color";
import { between, knob, literal, mix, oklch, relative, token } from "./formula";
import type { Amount, ColorKnobs, Formula } from "./formula";
import type { ColorScheme, HueRole, HueSwatch, Palette, Theme } from "./tokens";

const HUE: Amount = { knob: "neutral-hue" };
const WHITE = literal("oklch(1 0 0)");

function neutral(lightness: number, chroma: number): Formula {
  return lightness >= 1 ? WHITE : oklch(lightness, { knob: "neutral-chroma", times: chroma }, HUE);
}

function ink(lightness: number, chroma: number, alpha: number): Formula {
  return oklch(lightness, { knob: "neutral-chroma", times: chroma }, HUE, alpha);
}

function chrome([lightFrom, lightTo]: readonly [number, number], chroma: number): Formula {
  return oklch(
    between("sidebar-invert", lightFrom, lightTo),
    { knob: "neutral-chroma", times: chroma },
    HUE,
  );
}

function chromeInk(
  [lightFrom, lightTo]: readonly [number, number],
  [alphaFrom, alphaTo]: readonly [number, number],
): Formula {
  return oklch(
    between("sidebar-invert", lightFrom, lightTo),
    0,
    0,
    between("sidebar-invert", alphaFrom, alphaTo),
  );
}

function chromeSurface(lightness: readonly [number, number], chroma: number): Formula {
  return mix(
    chrome(lightness, chroma),
    relative(
      knob("accent"),
      { set: between("sidebar-invert", lightness[0], lightness[1]) },
      { times: CHROME_TINT },
    ),
    { knob: "sidebar-tint" },
  );
}

const CHROME_TINT = 0.05;
const ACTIVE_TINT = 0.35;
const HOVER_STEP = 0.05;
const ACTIVE_STEP = 0.08;

type ChartHue = "chart-hue-3" | "chart-hue-4" | "chart-hue-5";

const SERIES: Readonly<Record<ColorScheme, readonly [lightness: number, chroma: number]>> = {
  light: [0.6, 0.15],
  dark: [0.72, 0.14],
};

function series(scheme: ColorScheme, hue: ChartHue): Formula {
  const [lightness, chroma] = SERIES[scheme];
  return oklch(lightness, chroma, { knob: hue });
}

function leadSeries(scheme: ColorScheme): Formula {
  const [lightness, chroma] = SERIES[scheme];
  return relative(token("primary"), { set: lightness }, { limit: chroma });
}

const light: Palette = {
  background: neutral(1, 0),
  canvas: neutral(0.978, 0.004),
  "fill-subtle": ink(0.2, 0.012, 0.04),
  fill: ink(0.2, 0.012, 0.07),
  "border-subtle": neutral(0.945, 0.004),
  border: neutral(0.918, 0.005),
  "border-strong": neutral(0.86, 0.007),
  "text-strong": neutral(0.2, 0.012),
  text: neutral(0.3, 0.012),
  "text-secondary": neutral(0.45, 0.012),
  "text-tertiary": neutral(0.53, 0.012),
  icon: neutral(0.55, 0.012),
  popover: neutral(1, 0),
  primary: knob("accent"),
  "primary-hover": relative(token("primary"), { add: -HOVER_STEP }),
  "primary-active": relative(token("primary"), { add: -ACTIVE_STEP }),
  "primary-foreground": knob("on-accent"),
  destructive: literal("oklch(0.56 0.21 15)"),
  "destructive-foreground": literal("oklch(0.5 0.18 15)"),
  success: literal("oklch(0.53 0.14 152)"),
  "success-foreground": literal("oklch(0.46 0.12 152)"),
  warning: literal("oklch(0.555 0.145 50)"),
  "warning-foreground": literal("oklch(0.47 0.12 48)"),
  info: literal("oklch(0.54 0.19 255)"),
  "info-foreground": literal("oklch(0.47 0.16 255)"),
  "solid-foreground": WHITE,
  invert: neutral(0.2, 0.012),
  "invert-foreground": literal("oklch(0.985 0 0)"),
  ring: token("primary"),
  "chart-1": leadSeries("light"),
  "chart-2": neutral(0.6, 0.007),
  "chart-3": series("light", "chart-hue-3"),
  "chart-4": series("light", "chart-hue-4"),
  "chart-5": series("light", "chart-hue-5"),
  chrome: chromeSurface([0.978, 0.21], 0.004),
  "chrome-text-strong": chrome([0.2, 0.97], 0.012),
  "chrome-text": chrome([0.3, 0.88], 0.012),
  "chrome-text-secondary": chrome([0.45, 0.76], 0.012),
  "chrome-text-tertiary": chrome([0.53, 0.7], 0.012),
  "chrome-icon": chrome([0.55, 0.7], 0.012),
  "chrome-fill": chromeInk([0.2, 1], [0.07, 0.1]),
  "chrome-fill-subtle": chromeInk([0.2, 1], [0.04, 0.06]),
  "chrome-border": chrome([0.918, 0.27], 0.005),
  "chrome-ring": mix(knob("accent"), knob("accent-dark"), { knob: "sidebar-invert" }),
  "chrome-active": mix(
    token("chrome-fill"),
    relative(
      knob("accent"),
      { set: between("sidebar-invert", 0.95, 0.32) },
      { times: ACTIVE_TINT },
    ),
    { knob: "nav-accent" },
  ),
  "chrome-active-text": mix(
    token("chrome-text-strong"),
    relative(knob("accent"), { set: between("sidebar-invert", 0.42, 0.88) }),
    { knob: "nav-accent" },
  ),
};

const dark: Palette = {
  background: neutral(0.19, 0.004),
  canvas: neutral(0.16, 0.004),
  "fill-subtle": literal("oklch(1 0 0 / 0.045)"),
  fill: literal("oklch(1 0 0 / 0.08)"),
  "border-subtle": neutral(0.235, 0.005),
  border: neutral(0.265, 0.006),
  "border-strong": neutral(0.34, 0.007),
  "text-strong": neutral(0.96, 0.003),
  text: neutral(0.88, 0.005),
  "text-secondary": neutral(0.72, 0.007),
  "text-tertiary": neutral(0.63, 0.007),
  icon: neutral(0.63, 0.007),
  popover: neutral(0.225, 0.005),
  primary: knob("accent-dark"),
  "primary-hover": relative(token("primary"), { add: HOVER_STEP }),
  "primary-active": relative(token("primary"), { add: ACTIVE_STEP }),
  "primary-foreground": knob("on-accent-dark"),
  destructive: literal("oklch(0.7 0.17 16)"),
  "destructive-foreground": literal("oklch(0.82 0.1 16)"),
  success: literal("oklch(0.76 0.15 155)"),
  "success-foreground": literal("oklch(0.86 0.1 155)"),
  warning: literal("oklch(0.8 0.15 80)"),
  "warning-foreground": literal("oklch(0.87 0.1 85)"),
  info: literal("oklch(0.72 0.13 252)"),
  "info-foreground": literal("oklch(0.85 0.07 252)"),
  "solid-foreground": neutral(0.16, 0.004),
  invert: neutral(0.33, 0.008),
  "invert-foreground": literal("oklch(0.985 0 0)"),
  ring: token("primary"),
  "chart-1": leadSeries("dark"),
  "chart-2": neutral(0.62, 0.007),
  "chart-3": series("dark", "chart-hue-3"),
  "chart-4": series("dark", "chart-hue-4"),
  "chart-5": series("dark", "chart-hue-5"),
  chrome: chromeSurface([0.16, 0.135], 0.004),
  "chrome-text-strong": neutral(0.96, 0.003),
  "chrome-text": neutral(0.88, 0.005),
  "chrome-text-secondary": neutral(0.72, 0.007),
  "chrome-text-tertiary": neutral(0.64, 0.007),
  "chrome-icon": neutral(0.64, 0.007),
  "chrome-fill": literal("oklch(1 0 0 / 0.08)"),
  "chrome-fill-subtle": literal("oklch(1 0 0 / 0.045)"),
  "chrome-border": neutral(0.265, 0.006),
  "chrome-ring": knob("accent-dark"),
  "chrome-active": mix(
    token("chrome-fill"),
    relative(knob("accent-dark"), { set: 0.3 }, { times: ACTIVE_TINT }),
    { knob: "nav-accent" },
  ),
  "chrome-active-text": mix(
    token("chrome-text-strong"),
    relative(knob("accent-dark"), { set: 0.88 }),
    { knob: "nav-accent" },
  ),
};

const ACCENTS: ColorKnobs = {
  accent: literal("oklch(0.54 0.23 262)"),
  "accent-dark": relative(knob("accent"), { set: 0.9, chroma: -0.9 }, { limit: 0.15 }),
  "on-accent": WHITE,
  "on-accent-dark": relative(knob("accent-dark"), { set: 0.18 }, { set: 0.02 }),
};

type Band = readonly [lightness: number, chroma: number];
type Angles = Readonly<Record<HueRole, number>>;

const HUE_BANDS: Readonly<Record<ColorScheme, Readonly<Record<HueRole, Band>>>> = {
  light: {
    bg: [0.95, 0.045],
    fg: [0.45, 0.15],
    dot: [0.62, 0.19],
    fill: [0.85, 0.11],
    ink: [0.3, 0.09],
  },
  dark: {
    bg: [0.28, 0.06],
    fg: [0.87, 0.09],
    dot: [0.76, 0.16],
    fill: [0.72, 0.125],
    ink: [0.2, 0.05],
  },
};
const GAMUT_SHARE = 0.94;
const GAMUT_STEPS = 24;
const CHROMA_CEILING = 0.4;
const CHROMA_DIGITS = 3;

function gamutChroma(lightness: number, hue: number): number {
  let low = 0;
  let high = CHROMA_CEILING;
  for (let step = 0; step < GAMUT_STEPS; step += 1) {
    const middle = (low + high) / 2;
    if (inSrgbGamut(oklchColor(lightness, middle, hue))) low = middle;
    else high = middle;
  }
  return low;
}

function swatch(angles: Angles, scheme: ColorScheme): HueSwatch {
  const paint = (role: HueRole) => {
    const [lightness, limit] = HUE_BANDS[scheme][role];
    const chroma = Math.min(limit, GAMUT_SHARE * gamutChroma(lightness, angles[role]));
    return `oklch(${lightness} ${Number(chroma.toFixed(CHROMA_DIGITS))} ${angles[role]})`;
  };
  return {
    bg: paint("bg"),
    fg: paint("fg"),
    dot: paint("dot"),
    fill: paint("fill"),
    ink: paint("ink"),
  };
}

function angles(tint: number, mark = tint, text = mark, fill = tint): Angles {
  return { bg: tint, fill, dot: mark, fg: text, ink: text };
}

function scale(light: Angles, dark = light): Record<ColorScheme, HueSwatch> {
  return { light: swatch(light, "light"), dark: swatch(dark, "dark") };
}

const HUES: Theme["hues"] = {
  red: scale(angles(20)),
  orange: scale(angles(55, 40, 38, 50), angles(50)),
  amber: scale(angles(92, 56, 52, 80), angles(76)),
  green: scale(angles(152)),
  teal: scale(angles(190)),
  blue: scale(angles(255)),
  violet: scale(angles(292)),
  pink: scale(angles(350)),
};

const SHADE = "oklch(0.2 0.01 265";
const LIFT = "var(--admigo-surface-shadow)";
const DARK_SHADE = "oklch(0 0 0";

export const defaultTheme: Theme = {
  colors: ACCENTS,
  palettes: { light, dark },
  hues: HUES,
  radius: "6px",
  radiusSteps: { xs: [1, -3], sm: [1, -2], md: [1, 0], lg: [1, 2], xl: [2, 0] },
  borderWidth: "1px",
  fonts: {
    sans: {
      family: "Golos Text Variable",
      fallback: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      imports: ["@fontsource-variable/golos-text"],
    },
    mono: {
      family: "JetBrains Mono Variable",
      fallback: 'ui-monospace, "SF Mono", Menlo, monospace',
      imports: ["@fontsource-variable/jetbrains-mono"],
    },
  },
  text: {
    "2xs": { size: "11px", leading: "16px", tracking: "0em" },
    xs: { size: "12px", leading: "16px", tracking: "0em" },
    sm: { size: "13px", leading: "20px", tracking: "0em" },
    base: { size: "14px", leading: "20px", tracking: "-0.005em" },
    lg: { size: "16px", leading: "24px", tracking: "-0.01em" },
    title: { size: "18px", leading: "24px", tracking: "-0.01em" },
    xl: { size: "20px", leading: "28px", tracking: "-0.014em" },
    "2xl": { size: "28px", leading: "32px", tracking: "-0.02em" },
  },
  weights: { normal: 400, medium: 500, semibold: 600 },
  numeric: "tabular-nums",
  spacing: {
    gutter: "16px",
    "gap-inline": "6px",
    "gap-controls": "4px",
    "gap-group": "8px",
    "gap-section": "24px",
    "cell-px": "8px",
  },
  heights: {
    "row-h": "36px",
    "table-header-h": "32px",
    "group-row-h": "32px",
    "table-footer-h": "36px",
    "app-header-h": "44px",
    "title-row-h": "44px",
    "toolbar-h": "40px",
    "filter-row-h": "36px",
    "nav-item-h": "28px",
    "control-h": "28px",
    "field-h": "32px",
    "chip-h": "20px",
    "detail-row-h": "28px",
    "menu-item-h": "28px",
  },
  coarse: { "row-h": "44px", "control-h": "40px", "field-h": "40px" },
  motion: {
    instant: "80ms",
    fast: "120ms",
    base: "160ms",
    slow: "240ms",
    easing: "cubic-bezier(0.2, 0, 0, 1)",
  },
  shadows: {
    light: {
      pop: `0 0 0 1px ${SHADE} / 0.08), 0 4px 12px -2px ${SHADE} / 0.1)`,
      panel: `0 0 0 1px ${SHADE} / 0.08), -8px 0 24px -8px ${SHADE} / 0.12)`,
      dialog: `0 0 0 1px ${SHADE} / 0.08), 0 16px 48px -12px ${SHADE} / 0.24)`,
      raised: `0 0 0 1px ${SHADE} / calc(${LIFT} * 0.05)), 0 1px 3px -1px ${SHADE} / calc(${LIFT} * 0.1))`,
    },
    dark: {
      pop: `0 0 0 1px oklch(1 0 0 / 0.08), 0 4px 12px -2px ${DARK_SHADE} / 0.2)`,
      panel: `0 0 0 1px oklch(1 0 0 / 0.08), -8px 0 24px -8px ${DARK_SHADE} / 0.24)`,
      dialog: `0 0 0 1px oklch(1 0 0 / 0.08), 0 16px 48px -12px ${DARK_SHADE} / 0.48)`,
      raised: `0 0 0 1px oklch(1 0 0 / calc(${LIFT} * 0.06)), 0 1px 3px ${DARK_SHADE} / calc(${LIFT} * 0.4))`,
    },
  },
  edge: {
    light: "inset 0 0 0 1px oklch(0 0 0 / 0.08)",
    dark: "inset 0 0 0 1px oklch(1 0 0 / 0.1)",
  },
  focus: { width: "2px", offset: "1px", inset: "-2px" },
};
