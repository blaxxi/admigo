import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  numberStyle,
  numberText,
  unitSuffix,
} from "../../../src/entities/resource/model/number-display";
import type { NumberStyle } from "../../../src/entities/resource/model/number-display";
import { createFormatters } from "../../../src/shared/i18n";

const FORMAT = createFormatters({ locale: "en-US", currency: "USD", browser: ["en-US"] });
const BASE = { nullable: true, readOnly: true, required: false } as const;

function numberField(overrides: Partial<FieldDef> = {}): FieldDef {
  return { ...BASE, name: "amount", label: "Amount", type: "number", ...overrides };
}

function resourceWith(fields: readonly FieldDef[]): ResourceDef {
  return {
    name: "items",
    label: "Items",
    path: "/items",
    idField: "id",
    fields,
    operations: { list: true, get: true, create: true, update: true, delete: true },
  };
}

describe("numberStyle", () => {
  it.each<[string, Partial<FieldDef>, NumberStyle]>([
    ["a year", { name: "released", type: "integer", format: "year" }, { kind: "plain" }],
    ["an identifier", { name: "code", type: "integer", format: "identifier" }, { kind: "plain" }],
    ["a stored fraction", { format: "percent" }, { kind: "percent", scale: 1 }],
    ["a percent unit", { unit: "%" }, { kind: "percent", scale: 100 }],
    ["bytes", { format: "bytes" }, { kind: "bytes" }],
    ["a unit", { unit: "kg" }, { kind: "unit", unit: "kg" }],
    ["a plain number", {}, { kind: "grouped" }],
    [
      "a duration in minutes",
      { format: "duration", unit: "min", durationStyle: "precise" },
      { kind: "duration", ms: 60_000, precise: true, spaced: false },
    ],
    [
      "a duration in an unknown unit",
      { format: "duration", unit: "fortnight" },
      { kind: "duration", ms: 1, precise: false, spaced: false },
    ],
  ])("should_style_%s", (_, overrides, style) => {
    expect(numberStyle(numberField(overrides))).toEqual(style);
  });

  it("should_read_money_when_the_unit_field_holds_a_currency", () => {
    const field = numberField({ unitField: "currency" });

    expect(numberStyle(field, { currency: "EUR" })).toEqual({ kind: "money", currency: "EUR" });
  });

  it("should_use_the_enum_label_when_the_unit_field_holds_a_unit", () => {
    const unit: FieldDef = {
      ...BASE,
      name: "unit",
      label: "Unit",
      type: "enum",
      enumValues: ["kg"],
      enumLabels: { kg: "kilograms" },
    };
    const field = numberField({ unitField: "unit" });

    expect(numberStyle(field, { unit: " kg " }, resourceWith([field, unit]))).toEqual({
      kind: "unit",
      unit: "kilograms",
    });
  });

  it("should_ignore_a_blank_unit_field", () => {
    expect(numberStyle(numberField({ unitField: "unit" }), { unit: " " })).toEqual({
      kind: "grouped",
    });
  });

  it.each([
    [42, { kind: "percent", scale: 100 }],
    [0.42, { kind: "grouped" }],
    [142, { kind: "grouped" }],
  ])("should_read_a_share_of_%j_as_%j", (value, style) => {
    const field = numberField({ name: "market_share" });

    expect(numberStyle(field, { market_share: value })).toEqual(style);
  });
});

describe("numberText", () => {
  it.each<[NumberStyle, number, string]>([
    [{ kind: "plain" }, 2025, "2025"],
    [{ kind: "grouped" }, 1234567, "1,234,567"],
    [{ kind: "percent", scale: 100 }, 42, "42%"],
    [{ kind: "unit", unit: "kg" }, 1500, "1,500 kg"],
    [{ kind: "money", currency: "EUR" }, 12.5, "€12.50"],
    [{ kind: "bytes" }, 512, "512 bytes"],
    [{ kind: "bytes" }, 1_500_000, "1.5 MB"],
    [{ kind: "bytes" }, 0, "0 bytes"],
  ])("should_write_%j_%j_as_%j", (style, value, text) => {
    expect(numberText(style, value, FORMAT)).toBe(text);
  });

  it("should_write_a_duration_in_the_field_unit", () => {
    const style: NumberStyle = { kind: "duration", ms: 60_000, precise: false, spaced: false };

    expect(numberText(style, 90, FORMAT)).toBe(FORMAT.duration(5_400_000, {}));
  });
});

describe("unitSuffix", () => {
  it("should_name_the_unit_except_for_stored_fractions", () => {
    expect(unitSuffix(numberField({ unit: "kg" }))).toBe("kg");
    expect(unitSuffix(numberField({ unit: "%", format: "percent" }))).toBeUndefined();
  });
});
