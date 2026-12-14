import { readFile } from "node:fs/promises";
import { cn } from "cn";
import Color from "colorjs.io";
import { describe, expect, it } from "vitest";
import {
  formatCss,
  renderFontFiles,
  renderFontsCss,
  renderThemeCss,
} from "../../scripts/theme-css";
import { renderThemeBlock, resolveThemeColors, THEME_PRESETS } from "../../src/shared/config/look";
import { defaultTheme } from "../../src/shared/config/theme";
import { COLOR_SCHEMES, ENTITY_HUES, TINT_SHARE } from "../../src/shared/config/tokens";
import type { ColorScheme, ColorToken, Theme } from "../../src/shared/config/tokens";

const TEXT_CONTRAST = 4.5;
const NON_TEXT_CONTRAST = 3;
const KIT_HEIGHT = "h-8";
const ROW_HEIGHT = "h-(--row-h)";
const CUSTOM_SPACING = /--spacing-/;
const THEME_CSS = new URL("../../src/shared/config/theme.css", import.meta.url);
const FONTS_CSS = new URL("../../src/shared/config/fonts.css", import.meta.url);
const WEIGHTS = [400, 500, 600];
const BANNED_FONT = /geist/i;
const CYRILLIC = /cyrillic/;
const RADIUS_SCALE_PX = { xs: 3, sm: 4, md: 6, lg: 8, xl: 12 };
const BASE_RADIUS_PX = 6;
const TEXT_SCALE_PX = { "2xs": 11, xs: 12, sm: 13, base: 14, lg: 16, title: 18, xl: 20, "2xl": 28 };
const MOTION_STEPS_MS = { instant: 80, fast: 120, base: 160, slow: 240 };
const SPACING_SCALE_PX = [2, 4, 6, 8, 12, 16, 20, 24, 32];
const HEIGHTS_PX = {
  "row-h": 36,
  "table-header-h": 32,
  "group-row-h": 32,
  "table-footer-h": 36,
  "app-header-h": 44,
  "title-row-h": 44,
  "toolbar-h": 40,
  "nav-item-h": 28,
  "control-h": 28,
  "field-h": 32,
  "chip-h": 20,
};
const NEUTRAL_CHROMA_MAX = 0.02;
const SURFACE_CHROMA_MAX = 0.01;
const SERIES_CHROMA_MIN = 0.13;
const ACCENT_CHROMA_MIN = 0.13;
const ACCENT_HUE_GAP = 20;
const VIVID = { dot: 0.15, fill: 0.07 } as const;
const GAMUT_EDGE_SHARE = 0.85;
const GAMUT_SLACK = 0.002;
const FULL_TURN = 360;
const CHROME_CHROMA_MAX = 0.012;
const LIGHT_BUTTON = 0.85;
const BADGE_TINT = { light: 0.1, dark: 0.15 } as const;
const INK_ACCENT = "oklch(0.25 0.012 70)";
const CHART_SERIES: readonly ColorToken[] = ["chart-1", "chart-3", "chart-4", "chart-5"];
const CHART_MARKS: readonly ColorToken[] = [...CHART_SERIES, "chart-2", "icon"];
const MARK_CONTRAST = 3;
const HUE_SWATCH_ROLES = ["bg", "fg", "dot", "fill", "ink"] as const;
const HUE_MARK_ROLES = ["dot", "fill"] as const;
const TABULAR = "tabular-nums";
const PIXELS = /^(-?\d+(?:\.\d+)?)px$/;
const MILLISECONDS = /^(\d+)ms$/;
const EIGHT_HUES = ["red", "orange", "amber", "green", "teal", "blue", "violet", "pink"];
const TOKEN_FAMILIES = [
  "--border-w",
  "--admigo-text-2xs: 11px",
  "--admigo-text-2xl: 28px",
  "--admigo-weight-semibold",
  "--admigo-numeric: tabular-nums",
  "--admigo-duration-instant: 80ms",
  "--admigo-duration-fast: 120ms",
  "--admigo-duration-slow: 240ms",
  "--admigo-easing: cubic-bezier(0.2, 0, 0, 1)",
  "--shadow-pop: var(--admigo-shadow-pop)",
  "--shadow-panel: var(--admigo-shadow-panel)",
  "--shadow-dialog: var(--admigo-shadow-dialog)",
  "--focus-inset: -2px",
  "--gutter: 16px",
  "--cell-px: 8px",
  "--row-h: 36px",
  "--app-header-h: 44px",
  "--color-fill-selected: var(--fill-selected)",
  "--color-text-tertiary: var(--text-tertiary)",
  "--foreground: var(--text)",
  "--color-hue-bg: var(--hue-bg)",
  '[data-hue="neutral"]',
  "@media (pointer: coarse)",
];
const KILLED = [
  "--admigo-radius-2xl",
  "--admigo-radius-3xl",
  "--row-two-line",
  "shadow-card",
  "--admigo-shadow-sm",
  "--hue-lime",
  "--hue-cyan",
  "--hue-stone",
  "9999px",
  "density-compact",
];
const THEMES: readonly (readonly [string, Theme])[] = [["default", defaultTheme]];
const SANS_FAMILY = "Golos Text Variable";
const MONO_FAMILY = "JetBrains Mono Variable";
const SURFACES: readonly ColorToken[] = ["background", "canvas", "popover"];
const TEXT_ON_SURFACES: readonly ColorToken[] = [
  "text-strong",
  "text",
  "text-secondary",
  "text-tertiary",
  "primary",
  "destructive",
  "destructive-foreground",
  "success-foreground",
  "warning-foreground",
  "info-foreground",
];
const SOLID_FILLS: readonly ColorToken[] = ["destructive", "success", "warning", "info"];
const OPAQUE_NEUTRALS: readonly ColorToken[] = [
  "background",
  "canvas",
  "border-subtle",
  "border",
  "border-strong",
  "text-strong",
  "text",
  "text-secondary",
  "text-tertiary",
  "icon",
  "popover",
];

function contrast(text: string, surface: string): number {
  return new Color(text).contrast(new Color(surface), "WCAG21");
}

function oklchOf(value: string): readonly [number, number] {
  const [lightness, chroma] = new Color(value).to("oklch").coords;
  return [lightness ?? 0, chroma ?? 0];
}

function inGamut(value: string): boolean {
  return new Color(value).inGamut("srgb", { epsilon: GAMUT_SLACK });
}

function gamutEdge(lightness: number, hue: number): number {
  let low = 0;
  let high = 0.4;
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2;
    if (new Color("oklch", [lightness, middle, hue]).inGamut("srgb")) low = middle;
    else high = middle;
  }
  return low;
}

function hueGap(left: number, right: number): number {
  const gap = Math.abs(left - right) % FULL_TURN;
  return Math.min(gap, FULL_TURN - gap);
}

function inkPalette(scheme: ColorScheme) {
  const [preset] = THEME_PRESETS;
  if (preset === undefined) throw new Error("No theme preset ships.");
  return resolveThemeColors(renderThemeBlock({ ...preset.choice, accent: INK_ACCENT }), scheme);
}

function pixels(value: string): number {
  return Number(PIXELS.exec(value)?.[1] ?? Number.NaN);
}

const PALETTES = THEME_PRESETS.map(({ id, choice }) => {
  const css = renderThemeBlock(choice);
  return [
    id,
    { light: resolveThemeColors(css, "light"), dark: resolveThemeColors(css, "dark") },
  ] as const;
});
const DEFAULT_PALETTES = {
  light: resolveThemeColors("", "light"),
  dark: resolveThemeColors("", "dark"),
};

function cases<T>(build: (scheme: ColorScheme) => readonly T[]) {
  return PALETTES.flatMap(([name, palettes]) =>
    COLOR_SCHEMES.flatMap((scheme) =>
      build(scheme).map((item) => ({ name, scheme, palette: palettes[scheme], item })),
    ),
  );
}

function over(fill: string, surface: string): string {
  const top = new Color(fill);
  const alpha = top.alpha;
  top.alpha = 1;
  return Color.mix(surface, top, alpha, { space: "srgb" }).toString();
}

function tint(fill: string, surface: string, share: number): string {
  return Color.mix(surface, fill, share, { space: "srgb" }).toString();
}

describe("theme tokens", () => {
  it.each(
    cases(() => TEXT_ON_SURFACES.flatMap((text) => SURFACES.map((surface) => ({ text, surface })))),
  )(
    "should_meet_4_5_contrast_when_text_sits_on_surface ($name $scheme $item.text on $item.surface)",
    ({ palette, item: { text, surface } }) => {
      const ratio = contrast(palette[text], palette[surface]);

      expect(ratio).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    },
  );

  it.each(cases(() => ["fill-subtle", "fill"] as const))(
    "should_meet_4_5_contrast_when_secondary_text_sits_on_a_fill ($name $scheme $item)",
    ({ palette, item: fill }) => {
      const surface = over(palette[fill], palette.background);

      expect(contrast(palette["text-secondary"], surface)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
      expect(contrast(palette["text-strong"], surface)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    },
  );

  it.each(cases(() => ["text-strong", "text"] as const))(
    "should_meet_4_5_contrast_when_text_sits_on_a_selected_row ($name $scheme $item)",
    ({ scheme, palette, item: text }) => {
      const surface = tint(palette.primary, palette.background, TINT_SHARE[scheme]);

      expect(contrast(palette[text], surface)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    },
  );

  it.each(cases(() => SOLID_FILLS))(
    "should_meet_4_5_contrast_when_solid_foreground_sits_on_solid ($name $scheme $item)",
    ({ palette, item: fill }) => {
      expect(contrast(palette["solid-foreground"], palette[fill])).toBeGreaterThanOrEqual(
        TEXT_CONTRAST,
      );
    },
  );

  it.each(cases(() => ["primary"] as const))(
    "should_meet_4_5_contrast_when_primary_foreground_sits_on_primary ($name $scheme)",
    ({ palette }) => {
      expect(contrast(palette["primary-foreground"], palette.primary)).toBeGreaterThanOrEqual(
        TEXT_CONTRAST,
      );
    },
  );

  it.each(cases(() => ["primary"] as const))(
    "should_meet_4_5_contrast_when_primary_text_sits_on_its_own_tint ($name $scheme)",
    ({ scheme, palette }) => {
      const surface = tint(palette.primary, palette.background, BADGE_TINT[scheme]);

      expect(contrast(palette.primary, surface)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    },
  );

  it.each(cases(() => SURFACES))(
    "should_meet_3_contrast_when_focus_ring_or_icon_sits_on_surface ($name $scheme on $item)",
    ({ palette, item: surface }) => {
      expect(contrast(palette.ring, palette[surface])).toBeGreaterThanOrEqual(NON_TEXT_CONTRAST);
      expect(contrast(palette.icon, palette[surface])).toBeGreaterThanOrEqual(NON_TEXT_CONTRAST);
    },
  );

  it.each(cases(() => OPAQUE_NEUTRALS))(
    "should_keep_neutrals_barely_cool_when_theme_ships ($name $scheme $item)",
    ({ palette, item: token }) => {
      const [, chroma] = new Color(palette[token]).to("oklch").coords;

      expect(chroma ?? 0).toBeLessThanOrEqual(NEUTRAL_CHROMA_MAX + Number.EPSILON);
    },
  );

  it.each(cases(() => [...SURFACES, "chrome"] as const))(
    "should_keep_surfaces_near_neutral_when_preset_ships ($name $scheme $item)",
    ({ palette, item: surface }) => {
      const [, chroma] = oklchOf(palette[surface]);
      const limit = surface === "chrome" ? CHROME_CHROMA_MAX : SURFACE_CHROMA_MAX;

      expect(chroma).toBeLessThanOrEqual(limit);
    },
  );

  it.each(cases(() => [CHART_SERIES]))(
    "should_share_one_lightness_band_when_drawing_chart_series ($name $scheme)",
    ({ palette, item: series }) => {
      const bands = series.map((token) => oklchOf(palette[token]));

      const lightness = new Set(bands.map(([value]) => value.toFixed(2)));

      expect(lightness.size).toBe(1);
    },
  );

  it.each(
    cases(() => CHART_MARKS.flatMap((mark) => SURFACES.map((surface) => ({ mark, surface })))),
  )(
    "should_keep_3_to_1_contrast_when_a_chart_mark_sits_on_a_surface ($name $scheme $item.mark on $item.surface)",
    ({ palette, item: { mark, surface } }) => {
      expect(contrast(palette[mark], palette[surface])).toBeGreaterThanOrEqual(MARK_CONTRAST);
    },
  );

  it.each(cases(() => CHART_SERIES))(
    "should_draw_a_saturated_series_inside_the_gamut ($name $scheme $item)",
    ({ palette, item: token }) => {
      const [, chroma] = oklchOf(palette[token]);

      expect(chroma).toBeGreaterThanOrEqual(SERIES_CHROMA_MIN);
      expect(inGamut(palette[token])).toBe(true);
    },
  );

  it.each(THEME_PRESETS)(
    "should_give_the_preset_a_saturated_accent_of_its_own ($id)",
    ({ id, choice }) => {
      const [, chroma, hue] = new Color(choice.accent).to("oklch").coords;
      const others = THEME_PRESETS.filter((preset) => preset.id !== id).map(
        (preset) => new Color(preset.choice.accent).to("oklch").coords[2] ?? 0,
      );

      expect(chroma ?? 0).toBeGreaterThanOrEqual(ACCENT_CHROMA_MIN);
      for (const other of others) {
        expect(hueGap(hue ?? 0, other)).toBeGreaterThanOrEqual(ACCENT_HUE_GAP);
      }
    },
  );

  it.each(COLOR_SCHEMES.flatMap((scheme) => HUE_SWATCH_ROLES.map((role) => ({ scheme, role }))))(
    "should_share_one_lightness_band_inside_the_gamut_when_coloring_hues ($scheme $role)",
    ({ scheme, role }) => {
      const swatches = ENTITY_HUES.map((hue) => defaultTheme.hues[hue][scheme][role]);

      const lightness = new Set(swatches.map((value) => String(new Color(value).coords[0])));

      expect(lightness.size).toBe(1);
      expect(swatches.filter((value) => !inGamut(value))).toEqual([]);
    },
  );

  it.each(
    COLOR_SCHEMES.flatMap((scheme) =>
      HUE_MARK_ROLES.flatMap((role) => ENTITY_HUES.map((hue) => ({ scheme, role, hue }))),
    ),
  )(
    "should_keep_hue_marks_vivid_when_coloring_hues ($hue $scheme $role)",
    ({ scheme, role, hue }) => {
      const [lightness, chroma, angle] = new Color(defaultTheme.hues[hue][scheme][role]).coords;

      const edge = gamutEdge(lightness ?? 0, angle ?? 0);

      expect(chroma ?? 0).toBeGreaterThanOrEqual(Math.min(VIVID[role], edge * GAMUT_EDGE_SHARE));
    },
  );

  it("should_turn_an_ink_accent_into_a_light_button_when_scheme_is_dark", () => {
    const palette = inkPalette("dark");

    const [lightness] = oklchOf(palette.primary);

    expect(lightness).toBeGreaterThanOrEqual(LIGHT_BUTTON);
  });

  it.each(COLOR_SCHEMES)(
    "should_keep_the_lead_series_as_quiet_as_a_neutral_accent (%s)",
    (scheme) => {
      const palette = inkPalette(scheme);

      const [, chroma] = oklchOf(palette["chart-1"]);

      expect(chroma).toBeLessThanOrEqual(NEUTRAL_CHROMA_MAX);
    },
  );

  it("should_round_the_inset_panel_one_step_above_controls_when_rendering_theme_css", () => {
    const css = renderThemeCss();

    expect(css).toContain(
      "--admigo-panel-radius: calc(var(--admigo-surface-inset) * var(--admigo-radius-lg))",
    );
  });

  it.each(THEMES)("should_use_only_the_type_scale_when_theme_ships (%s)", (_name, theme) => {
    const sizes = Object.fromEntries(
      Object.entries(theme.text).map(([step, { size }]) => [step, pixels(size)]),
    );

    expect(sizes).toEqual(TEXT_SCALE_PX);
    expect(Object.values(theme.weights)).toEqual(WEIGHTS);
    expect(theme.numeric).toBe(TABULAR);
    for (const { tracking } of Object.values(theme.text)) {
      expect(Number.parseFloat(tracking)).toBeLessThanOrEqual(0);
    }
  });

  it.each(THEMES)("should_round_only_on_the_radius_scale_when_theme_ships (%s)", (_name, theme) => {
    const radii = Object.fromEntries(
      Object.entries(theme.radiusSteps).map(([step, [times, plus]]) => [
        step,
        Math.max(0, times * BASE_RADIUS_PX + plus),
      ]),
    );

    expect(pixels(theme.radius)).toBe(BASE_RADIUS_PX);

    expect(radii).toEqual(RADIUS_SCALE_PX);
  });

  it.each(THEMES)("should_step_motion_instant_to_slow_when_theme_ships (%s)", (_name, theme) => {
    const steps = Object.fromEntries(
      (["instant", "fast", "base", "slow"] as const).map((step) => [
        step,
        Number(MILLISECONDS.exec(theme.motion[step])?.[1]),
      ]),
    );

    expect(steps).toEqual(MOTION_STEPS_MS);
  });

  it.each(THEMES)("should_space_on_the_4px_grid_when_theme_ships (%s)", (_name, theme) => {
    const values = Object.values(theme.spacing).map(pixels);

    expect(values.filter((value) => !SPACING_SCALE_PX.includes(value))).toEqual([]);
  });

  it.each(THEMES)("should_size_every_role_to_the_density_table (%s)", (_name, theme) => {
    const heights = Object.fromEntries(
      Object.keys(HEIGHTS_PX).map((token) => [
        token,
        pixels(theme.heights[token as keyof typeof HEIGHTS_PX]),
      ]),
    );

    expect(heights).toEqual(HEIGHTS_PX);
    expect(pixels(theme.coarse["row-h"] ?? "")).toBe(44);
  });

  it.each(THEMES)("should_draw_opaque_focus_ring_with_an_inset_variant (%s)", (_name, theme) => {
    expect(pixels(theme.focus.width)).toBe(2);
    expect(pixels(theme.focus.offset)).toBe(1);
    expect(pixels(theme.focus.inset)).toBe(-2);
  });

  it.each(THEMES)("should_name_no_geist_when_reading_font_families (%s)", (_name, theme) => {
    const families = [theme.fonts.sans, theme.fonts.mono].flatMap((font) => [
      font.family,
      ...font.imports,
    ]);

    expect(families.filter((family) => BANNED_FONT.test(family))).toEqual([]);
  });

  it("should_use_golos_and_jetbrains_mono_when_reading_default_fonts", () => {
    const { sans, mono } = defaultTheme.fonts;

    expect([sans.family, mono.family]).toEqual([SANS_FAMILY, MONO_FAMILY]);
  });

  it("should_ship_exactly_eight_entity_hues", () => {
    expect([...ENTITY_HUES]).toEqual(EIGHT_HUES);
  });

  it.each(COLOR_SCHEMES.flatMap((scheme) => ENTITY_HUES.map((hue) => ({ scheme, hue }))))(
    "should_meet_4_5_contrast_when_hue_text_sits_on_hue_background ($hue $scheme)",
    ({ scheme, hue }) => {
      const { bg, fg } = defaultTheme.hues[hue][scheme];

      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    },
  );

  it.each(COLOR_SCHEMES.flatMap((scheme) => ENTITY_HUES.map((hue) => ({ scheme, hue }))))(
    "should_meet_4_5_contrast_when_hue_ink_sits_on_hue_fill ($hue $scheme)",
    ({ scheme, hue }) => {
      const { fill, ink } = defaultTheme.hues[hue][scheme];

      expect(contrast(ink, fill)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    },
  );

  it.each(
    COLOR_SCHEMES.flatMap((scheme) =>
      ENTITY_HUES.flatMap((hue) => SURFACES.map((surface) => ({ scheme, hue, surface }))),
    ),
  )(
    "should_meet_3_contrast_when_hue_dot_sits_on_surface ($hue $scheme on $surface)",
    ({ scheme, hue, surface }) => {
      const palette = DEFAULT_PALETTES[scheme];

      const ratio = contrast(defaultTheme.hues[hue][scheme].dot, palette[surface]);

      expect(ratio).toBeGreaterThanOrEqual(NON_TEXT_CONTRAST);
    },
  );

  it.each(
    THEMES.flatMap(([name, theme]) =>
      [...theme.fonts.sans.imports, ...theme.fonts.mono.imports].map((source) => ({
        name,
        source,
      })),
    ),
  )("should_ship_cyrillic_when_importing_fonts ($name $source)", async ({ source }) => {
    const css = await readFile(new URL(import.meta.resolve(source)), "utf8");

    expect(css).toMatch(CYRILLIC);
  });

  it.each(TOKEN_FAMILIES)("should_emit_token_family_when_rendering_theme_css (%s)", (family) => {
    const css = renderThemeCss();

    expect(css).toContain(family);
  });

  it.each(KILLED)("should_emit_no_killed_token_when_rendering_theme_css (%s)", (killed) => {
    const css = renderThemeCss();

    expect(css).not.toContain(killed);
  });

  it("should_keep_row_height_when_class_overrides_kit_height", () => {
    const merged = cn(KIT_HEIGHT, ROW_HEIGHT);

    expect(merged).toBe(ROW_HEIGHT);
  });

  it("should_leave_spacing_scale_alone_when_rendering_theme_css", () => {
    const css = renderThemeCss();

    expect(css).not.toMatch(CUSTOM_SPACING);
  });

  it.each([
    { file: THEME_CSS, render: renderThemeCss },
    { file: FONTS_CSS, render: renderFontsCss },
    ...[...renderFontFiles()].map(([name, source]) => ({
      file: new URL(`../../src/app/styles/fonts/${name}`, import.meta.url),
      render: () => source,
    })),
  ])(
    "should_regenerate_identical_css_when_tokens_unchanged ($file.pathname)",
    async ({ file, render }) => {
      const committed = await readFile(file, "utf8");

      const generated = await formatCss(render(), file);

      expect(generated).toBe(committed);
    },
  );
});
