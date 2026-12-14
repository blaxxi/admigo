import { describe, expect, it } from "vitest";
import { introspectedOrderField } from "../order-field.js";

const MICROS = { scale: "minor", exponent: 6, encoding: "string" };

describe("money inference", () => {
  it.each([
    ["creditMicros", "^-?\\d+$"],
    ["feeMicros", "^(0|[1-9][0-9]{0,14})$"],
    ["used_micros", "^[0-9]+$"],
    ["deltaMicros", "^-?[1-9][0-9]{0,14}$"],
  ])("should_infer_micro_unit_money_when_%s_is_an_integer_string", (name, pattern) => {
    const field = introspectedOrderField(name, { type: "string", pattern });

    expect(field).toMatchObject({ type: "money", money: MICROS, constraints: { pattern } });
  });

  it.each([
    ["creditMicros", "Credit"],
    ["used_micros", "Used"],
  ])("should_drop_the_unit_suffix_from_the_label_of_inferred_money_%s", (name, label) => {
    expect(introspectedOrderField(name, { type: "string", pattern: "^-?\\d+$" }).label).toBe(label);
  });

  it("should_keep_a_string_when_a_micros_field_has_no_integer_pattern", () => {
    expect(introspectedOrderField("noteMicros", { type: "string" })).toMatchObject({
      type: "string",
    });
    expect(
      introspectedOrderField("rateMicros", { type: "string", pattern: "^\\d+(\\.\\d+)?$" }),
    ).toMatchObject({ type: "string" });
  });

  it("should_keep_a_string_when_an_integer_string_is_not_named_micros", () => {
    expect(
      introspectedOrderField("externalId", { type: "string", pattern: "^-?\\d+$" }),
    ).toMatchObject({ type: "string" });
  });

  it("should_keep_numbers_when_a_micros_field_is_numeric", () => {
    expect(introspectedOrderField("costMicros", { type: "number" })).toMatchObject({
      type: "number",
    });
  });
});
