import { afterEach, describe, expect, it } from "vitest";
import { tableFonts } from "../../src/widgets/resource-table/model/measure";

const THEME_SANS = '"Manrope Variable", sans-serif';
const THEME_MONO = '"Fira Code", monospace';

afterEach(() => {
  document.documentElement.style.removeProperty("--admigo-font-sans");
  document.documentElement.style.removeProperty("--admigo-font-mono");
});

describe("table fonts", () => {
  it("should_measure_columns_in_the_fonts_the_theme_sets", () => {
    document.documentElement.style.setProperty("--admigo-font-sans", THEME_SANS);
    document.documentElement.style.setProperty("--admigo-font-mono", THEME_MONO);

    expect(tableFonts()).toEqual({ family: THEME_SANS, mono: THEME_MONO });
  });

  it("should_fall_back_to_generic_families_without_a_theme", () => {
    expect(tableFonts()).toEqual({ family: "sans-serif", mono: "monospace" });
  });
});
