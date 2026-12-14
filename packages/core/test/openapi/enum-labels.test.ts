import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/config/resolve.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";
import { introspectedOrderField } from "../order-field.js";

const NAMES = ["Pending", "Shipped"];
const VALUES = ["pending", "shipped"];
const RESERVED_VALUE = "__proto__";

function enumField(extra: Record<string, unknown>) {
  return introspectedOrderField("stage", { type: "string", enum: VALUES, ...extra });
}

describe("enum labels", () => {
  it("should_read_labels_when_x_enum_names_aligned", () => {
    const field = enumField({ "x-enumNames": NAMES });

    expect(field.enumLabels).toEqual({ pending: "Pending", shipped: "Shipped" });
  });

  it("should_sentence_case_labels_when_x_enum_varnames_given", () => {
    const field = enumField({ "x-enum-varnames": ["PENDING_REVIEW", "ShippedOut"] });

    expect(field.enumLabels).toEqual({ pending: "Pending review", shipped: "Shipped out" });
  });

  it("should_read_labels_when_x_enum_descriptions_given", () => {
    const field = enumField({ "x-enum-descriptions": ["Waiting", "On its way"] });

    expect(field.enumLabels).toEqual({ pending: "Waiting", shipped: "On its way" });
  });

  it("should_read_labels_when_one_of_const_title_given", () => {
    const field = introspectedOrderField("stage", {
      oneOf: [
        { const: "pending", title: "Pending" },
        { const: "shipped", title: "Shipped" },
        { type: "null" },
      ],
    });

    expect(field.enumLabels).toEqual({ pending: "Pending", shipped: "Shipped" });
  });

  it("should_prefer_x_enum_names_when_several_sources_present", () => {
    const field = enumField({ "x-enumNames": NAMES, "x-enum-descriptions": ["a", "b"] });

    expect(field.enumLabels).toEqual({ pending: "Pending", shipped: "Shipped" });
  });

  it("should_key_labels_by_stringified_value_when_values_are_numbers", () => {
    const field = introspectedOrderField("level", {
      type: "integer",
      enum: [1, 2],
      "x-enumNames": ["Low", "High"],
    });

    expect(field.enumLabels).toEqual({ "1": "Low", "2": "High" });
  });

  it("should_read_item_labels_when_field_is_enum_array", () => {
    const field = introspectedOrderField("stages", {
      type: "array",
      items: { type: "string", enum: VALUES, "x-enumNames": NAMES },
    });

    expect(field.enumLabels).toEqual({ pending: "Pending", shipped: "Shipped" });
  });

  it("should_ignore_labels_when_array_length_differs_from_enum", () => {
    const field = enumField({ "x-enumNames": ["Pending"] });

    expect(field).not.toHaveProperty("enumLabels");
  });

  it("should_omit_property_when_no_label_source_present", () => {
    const field = enumField({});

    expect(field).not.toHaveProperty("enumLabels");
  });

  it("should_read_labels_when_one_of_members_are_refs", () => {
    const schemas = {
      PendingStage: { const: "pending", title: "Pending" },
      ShippedStage: { const: "shipped", title: "Shipped" },
    };
    const schema = {
      oneOf: [
        { $ref: "#/components/schemas/PendingStage" },
        { $ref: "#/components/schemas/ShippedStage" },
      ],
    };

    const field = introspectedOrderField("stage", schema, schemas);

    expect(field.enumLabels).toEqual({ pending: "Pending", shipped: "Shipped" });
  });

  it("should_skip_a_null_value_when_enum_names_are_aligned", () => {
    const field = enumField({ enum: ["pending", null], "x-enumNames": ["Pending", "None"] });

    expect(field.enumLabels).toEqual({ pending: "Pending" });
  });

  it("should_skip_an_empty_name_when_enum_names_are_aligned", () => {
    const field = enumField({ "x-enumNames": ["Pending", ""] });

    expect(field.enumLabels).toEqual({ pending: "Pending" });
  });

  it("should_keep_a_label_for_a_reserved_enum_value", () => {
    const field = enumField({ enum: [RESERVED_VALUE, "shipped"], "x-enumNames": NAMES });

    expect(Object.entries(field.enumLabels ?? {})).toEqual([
      [RESERVED_VALUE, "Pending"],
      ["shipped", "Shipped"],
    ]);
  });

  it("should_keep_a_label_for_a_reserved_one_of_value", () => {
    const field = introspectedOrderField("stage", {
      oneOf: [
        { const: RESERVED_VALUE, title: "Proto" },
        { const: "shipped", title: "Shipped" },
      ],
    });

    expect(Object.entries(field.enumLabels ?? {})).toEqual([
      [RESERVED_VALUE, "Proto"],
      ["shipped", "Shipped"],
    ]);
  });

  it("should_replace_the_whole_label_map_when_config_override_given", () => {
    const generated = makeGenerated({
      resources: [
        makeResource({
          fields: [
            makeField({ name: "stage", enumLabels: { pending: "Pending", shipped: "Shipped" } }),
          ],
        }),
      ],
    });
    const overrides = {
      resources: { products: { fields: { stage: { enumLabels: { pending: "Waiting" } } } } },
    };

    const resolved = resolveConfig(generated, overrides);

    expect(resolved.resources[0]?.fields[0]?.enumLabels).toEqual({ pending: "Waiting" });
  });

  it("should_override_labels_when_config_override_given", () => {
    const generated = makeGenerated({
      resources: [
        makeResource({
          fields: [makeField({ name: "stage", enumLabels: { pending: "Pending" } })],
        }),
      ],
    });
    const overrides = {
      resources: { products: { fields: { stage: { enumLabels: { pending: "Waiting" } } } } },
    };

    const resolved = resolveConfig(generated, overrides);

    expect(resolved.resources[0]?.fields[0]?.enumLabels).toEqual({ pending: "Waiting" });
  });

  it("should_read_option_descriptions_when_one_of_members_describe_values", () => {
    const field = introspectedOrderField("stage", {
      oneOf: [
        { const: "pending", title: "Pending", description: "Waiting for payment" },
        { const: "shipped", title: "Shipped" },
      ],
    });

    expect(field.enumDescriptions).toEqual({ pending: "Waiting for payment" });
  });

  it("should_read_option_descriptions_beside_x_enum_names", () => {
    const field = enumField({
      "x-enumNames": NAMES,
      "x-enum-descriptions": ["Waiting for payment", "On its way"],
    });

    expect(field.enumDescriptions).toEqual({
      pending: "Waiting for payment",
      shipped: "On its way",
    });
  });

  it("should_not_read_descriptions_when_x_enum_descriptions_are_the_only_labels", () => {
    const field = enumField({ "x-enum-descriptions": ["Waiting", "On its way"] });

    expect(field.enumDescriptions).toBeUndefined();
  });
});
