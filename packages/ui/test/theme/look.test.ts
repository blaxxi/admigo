import Color from "colorjs.io";
import { describe, expect, it } from "vitest";
import {
  THEME_FONTS,
  THEME_PRESETS,
  checkThemeCss,
  readThemeChoice,
  renderThemeBlock,
  resolveThemeColors,
  updateThemeCss,
} from "../../src/theme";
import type { ThemeChoice } from "../../src/theme";

const DISTINCT_PRESETS = 4;
const USER_RULE = ":root {\n  --admigo-radius: 3px;\n}\n";
const USER_IMPORT = '@import "./brand.css";\n';
const UNREADABLE_ACCENT = "oklch(0.86 0.08 95)";
const FONT_IMPORT = /^@import "@admigo\/ui\/fonts\/[a-z-]+\.css";$/m;
const SITE_STYLESHEET =
  "https://fonts.googleapis.com/css2?family=Fira+Sans:wght@400;500;600&display=swap";
const SITE_SOURCE = "resources/css/app.css: accent, neutrals, font";

function siteChoice(): ThemeChoice {
  return {
    ...preset("harbor"),
    accent: "oklch(0.52 0.09 205)",
    accentDark: "oklch(0.8 0.11 200)",
    neutral: { hue: 230, chroma: 1.5 },
    sans: { family: "Fira Sans", stylesheet: SITE_STYLESHEET },
    radius: 10,
    spacing: 0.24,
    source: SITE_SOURCE,
  };
}

const SAME = 0.001;

function distance(a: string, b: string): number {
  return new Color(a).deltaEOK(new Color(b));
}

function preset(id: string): ThemeChoice {
  const found = THEME_PRESETS.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`No preset ${id}`);
  return found.choice;
}

function traits(choice: ThemeChoice): string {
  return [choice.neutral, choice.sans, choice.surface, choice.sidebar, choice.radius].join(" ");
}

describe("theme presets", () => {
  it("should_ship_four_to_six_presets_when_listing_presets", () => {
    const count = THEME_PRESETS.length;

    expect(count).toBeGreaterThanOrEqual(DISTINCT_PRESETS);
    expect(count).toBeLessThanOrEqual(6);
  });

  it("should_differ_in_more_than_color_when_comparing_presets", () => {
    const looks = new Set(THEME_PRESETS.map(({ choice }) => traits(choice)));

    expect(looks.size).toBe(THEME_PRESETS.length);
  });

  it("should_offer_only_bundled_fonts_when_presets_pick_fonts", () => {
    const sans = THEME_FONTS.sans.map(({ id }) => id);
    const mono = THEME_FONTS.mono.map(({ id }) => id);

    for (const { choice } of THEME_PRESETS) {
      expect(sans).toContain(choice.sans);
      expect(mono).toContain(choice.mono);
    }
  });

  it.each(THEME_PRESETS.map(({ id }) => id))(
    "should_pass_the_contrast_guard_in_light_and_dark_when_preset_is_written (%s)",
    (id) => {
      const css = renderThemeBlock(preset(id));

      const issues = checkThemeCss(css);

      expect(issues).toEqual([]);
    },
  );
});

describe("theme file", () => {
  it.each(THEME_PRESETS.map(({ id }) => id))(
    "should_read_back_the_choice_when_block_is_written (%s)",
    (id) => {
      const choice = preset(id);

      const read = readThemeChoice(renderThemeBlock(choice));

      expect(read).toEqual(choice);
    },
  );

  it("should_keep_user_rules_and_imports_when_rewriting_the_managed_block", () => {
    const first = updateThemeCss(undefined, preset("harbor"));
    const edited = `${first}\n${USER_RULE}`.replace(
      "@layer admigo-theme",
      `${USER_IMPORT}\n@layer admigo-theme`,
    );

    const next = updateThemeCss(edited, preset("linen"));

    expect(next).toContain(USER_RULE);
    expect(next).toContain(USER_IMPORT.trim());
    expect(readThemeChoice(next)).toEqual(preset("linen"));
    expect(next.indexOf(USER_IMPORT.trim())).toBeLessThan(next.indexOf("@layer admigo-theme {"));
    expect(next.match(/@layer admigo-theme \{/g)).toHaveLength(1);
  });

  it("should_import_only_the_chosen_fonts_when_block_is_written", () => {
    const css = renderThemeBlock(preset("field"));

    const imports = css.split("\n").filter((line) => FONT_IMPORT.test(line));

    expect(imports.length).toBeGreaterThan(0);
    expect(imports.every((line) => line.includes("ibm-plex"))).toBe(true);
  });

  it("should_report_failures_with_a_suggestion_when_accent_is_unreadable", () => {
    const css = renderThemeBlock({ ...preset("harbor"), accent: UNREADABLE_ACCENT });

    const issues = checkThemeCss(css);

    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some((issue) => issue.variable === "--admigo-accent")).toBe(true);
    expect(issues.every((issue) => issue.suggestion.startsWith("oklch("))).toBe(true);
  });

  it("should_check_user_overrides_below_the_block_when_reading_the_file", () => {
    const css = `${renderThemeBlock(preset("harbor"))}\n.dark {\n  --text-secondary: oklch(0.3 0 0);\n}\n`;

    const issues = checkThemeCss(css);

    expect(issues.map(({ scheme, foreground }) => `${scheme} ${foreground}`)).toContain(
      "dark text-secondary",
    );
  });

  it("should_read_back_a_site_choice_when_block_is_written", () => {
    const choice = siteChoice();

    const read = readThemeChoice(updateThemeCss(undefined, choice));

    expect(read).toEqual(choice);
  });

  it("should_write_site_tokens_as_custom_properties_when_choice_comes_from_a_site", () => {
    const css = renderThemeBlock(siteChoice());

    expect(css).toContain(`@import url("${SITE_STYLESHEET}") layer(admigo-theme);`);
    expect(css).toContain(`--admigo-theme-source: "${SITE_SOURCE}";`);
    expect(css).toContain("--admigo-accent-dark: oklch(0.8 0.11 200);");
    expect(css).toContain("--admigo-neutral-chroma: 1.5;");
    expect(css).toContain("--spacing: 0.24rem;");
    expect(css).toMatch(/--admigo-font-sans:\s+"Fira Sans", ui-sans-serif/);
  });

  it("should_replace_the_site_font_import_when_another_choice_is_written", () => {
    const first = updateThemeCss(undefined, siteChoice());

    const next = updateThemeCss(first, preset("linen"));

    expect(next).not.toContain(SITE_STYLESHEET);
    expect(next).not.toContain("--admigo-theme-source");
    expect(readThemeChoice(next)).toEqual(preset("linen"));
  });

  it("should_pass_the_contrast_guard_when_site_choice_is_written", () => {
    const css = renderThemeBlock(siteChoice());

    expect(checkThemeCss(css)).toEqual([]);
  });

  it("should_tint_the_active_navigation_item_with_the_accent_when_the_choice_asks", () => {
    const tinted: ThemeChoice = { ...siteChoice(), navActive: "accent" };
    const css = updateThemeCss(undefined, tinted);
    const plain = updateThemeCss(undefined, siteChoice());

    expect(readThemeChoice(css)).toEqual(tinted);
    expect(checkThemeCss(css)).toEqual([]);
    for (const scheme of ["light", "dark"] as const) {
      const colors = resolveThemeColors(css, scheme);
      const neutral = resolveThemeColors(plain, scheme);
      expect(distance(neutral["chrome-active"], neutral["chrome-fill"])).toBeLessThan(SAME);
      expect(distance(neutral["chrome-active-text"], neutral["chrome-text-strong"])).toBeLessThan(
        SAME,
      );
      expect(distance(colors["chrome-active"], neutral["chrome-active"])).toBeGreaterThan(SAME);
      expect(distance(colors["chrome-active-text"], neutral["chrome-active-text"])).toBeGreaterThan(
        SAME,
      );
    }
  });

  it("should_read_back_and_replace_imports_when_the_file_uses_single_quotes", () => {
    const single = updateThemeCss(undefined, preset("graphite")).replaceAll('"', "'");

    const next = updateThemeCss(single, preset("field"));

    expect(readThemeChoice(single)).toEqual(preset("graphite"));
    expect(next).not.toContain("fonts/inter.css");
    expect(readThemeChoice(next)).toEqual(preset("field"));
  });

  it("should_return_undefined_when_file_has_no_managed_block", () => {
    const choice = readThemeChoice(USER_RULE);

    expect(choice).toBeUndefined();
  });
});
