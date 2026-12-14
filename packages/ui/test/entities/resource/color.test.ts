import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { colorField, colorWords, swatchColor } from "../../../src/entities/resource/model/color";

function field(name: string, extra: Partial<FieldDef> = {}): FieldDef {
  return {
    name,
    type: "string",
    label: name,
    nullable: false,
    readOnly: false,
    required: true,
    ...extra,
  };
}

describe("color fields", () => {
  it("should_detect_free_colors_by_name_format_and_sample", () => {
    expect(colorField(field("color"))).toEqual({ kind: "free" });
    expect(colorField(field("color", { type: "text", format: "text" }))).toEqual({ kind: "free" });
    expect(colorField(field("brandColour"))).toEqual({ kind: "free" });
    expect(colorField(field("label_hex"))).toEqual({ kind: "free" });
    expect(colorField(field("tint", { format: "color" }))).toEqual({ kind: "free" });
    expect(colorField(field("tint"), undefined, "#a1b2c3")).toEqual({ kind: "free" });
    expect(colorField(field("tint"), undefined, "oklch(0.6 0.1 20)")).toEqual({ kind: "free" });
  });

  it("should_leave_other_fields_alone", () => {
    expect(colorField(field("name"))).toBeUndefined();
    expect(colorField(field("tint"), undefined, "warm")).toBeUndefined();
    expect(colorField(field("color", { type: "integer" }))).toBeUndefined();
  });

  it("should_offer_only_the_palette_for_an_enum_of_color_names", () => {
    const tag = field("color", { type: "enum", enumValues: ["red", "amber", "slate"] });

    expect(colorField(tag)).toEqual({ kind: "palette", values: ["red", "amber", "slate"] });
    expect(colorField(field("status", { type: "enum", enumValues: ["green", "red"] }))).toEqual({
      kind: "palette",
      values: ["green", "red"],
    });
    expect(
      colorField(field("color", { type: "enum", enumValues: ["warm", "cold"] })),
    ).toBeUndefined();
  });

  it("should_follow_the_config_override", () => {
    expect(colorField(field("name"), true)).toEqual({ kind: "free" });
    expect(colorField(field("color"), false)).toBeUndefined();
  });

  it("should_paint_named_hues_and_css_colors", () => {
    expect(swatchColor("red")).toMatch(/^oklch\(/);
    expect(swatchColor("slate")).toMatch(/^oklch\(/);
    expect(swatchColor("#a1b2c3")).toBe("#a1b2c3");
    expect(swatchColor("warm")).toBeUndefined();
  });
});

describe("colorWords", () => {
  it.each([
    ["#D8C8A8", { name: "beige" }],
    ["#F5F5DC", { name: "beige" }],
    ["#8B5A2B", { name: "brown" }],
    ["#FFFFFF", { name: "white" }],
    ["#111111", { name: "black" }],
    ["#808080", { name: "gray" }],
    ["#2563EB", { hue: "blue", shade: "base" }],
    ["#93C5FD", { hue: "blue", shade: "light" }],
    ["#1E3A8A", { hue: "blue", shade: "dark" }],
    ["#DC2626", { hue: "red", shade: "base" }],
  ] as const)("should_name_%s_by_hue_and_lightness", (value, words) => {
    expect(colorWords(value)).toEqual(words);
  });
});
