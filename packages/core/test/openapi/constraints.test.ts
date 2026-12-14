import { describe, expect, it } from "vitest";
import { introspectedOrderField } from "../order-field.js";

const MIN_LENGTH = 2;
const MAX_LENGTH = 120;
const PATTERN = "^[A-Z]";
const MINIMUM = 5;
const DEFAULT_STATUS = "draft";
const DESCRIPTION = "Display title";
const SCORE_STEP = 0.5;
const MIN_ITEMS = 1;
const MAX_ITEMS = 4;
const ZERO = 0;
const STATUS_VALUES = ["draft", "published"];
const PRIORITY_VALUES = [1, 2, 3];
const MIXED_ENUM_VALUES = ["auto", 0, true];

const EARLIEST_DAY = "2026-01-01";
const LATEST_DAY = "2026-12-31";

describe("field constraints", () => {
  it("should_copy_date_bounds_when_schema_has_format_minimum_and_maximum", () => {
    const schema = {
      type: "string",
      format: "date",
      formatMinimum: EARLIEST_DAY,
      formatMaximum: LATEST_DAY,
    };

    const field = introspectedOrderField("starts_on", schema);

    expect(field.constraints).toEqual({ formatMinimum: EARLIEST_DAY, formatMaximum: LATEST_DAY });
  });

  it("should_copy_string_constraints_when_schema_has_them", () => {
    const schema = {
      type: "string",
      minLength: MIN_LENGTH,
      maxLength: MAX_LENGTH,
      pattern: PATTERN,
    };

    const field = introspectedOrderField("code", schema);

    expect(field.constraints).toEqual({
      minLength: MIN_LENGTH,
      maxLength: MAX_LENGTH,
      pattern: PATTERN,
    });
  });

  it("should_convert_boolean_exclusive_minimum_when_openapi_30", () => {
    const schema = { type: "number", minimum: MINIMUM, exclusiveMinimum: true };

    const field = introspectedOrderField("score", schema);

    expect(field.constraints).toEqual({ exclusiveMinimum: MINIMUM });
  });

  it("should_keep_minimum_when_boolean_exclusive_minimum_is_false", () => {
    const schema = { type: "number", minimum: MINIMUM, exclusiveMinimum: false };

    const field = introspectedOrderField("score", schema);

    expect(field.constraints).toEqual({ minimum: MINIMUM });
  });

  it("should_convert_boolean_exclusive_maximum_when_openapi_30", () => {
    const schema = { type: "number", maximum: MINIMUM, exclusiveMaximum: true };

    const field = introspectedOrderField("score", schema);

    expect(field.constraints).toEqual({ exclusiveMaximum: MINIMUM });
  });

  it("should_keep_numeric_exclusive_minimum_when_openapi_31", () => {
    const schema = { type: "number", exclusiveMinimum: MINIMUM, multipleOf: SCORE_STEP };

    const field = introspectedOrderField("score", schema);

    expect(field.constraints).toEqual({ exclusiveMinimum: MINIMUM, multipleOf: SCORE_STEP });
  });

  it("should_copy_array_constraints_when_schema_has_them", () => {
    const schema = {
      type: "array",
      items: { type: "string" },
      minItems: MIN_ITEMS,
      maxItems: MAX_ITEMS,
      uniqueItems: true,
    };

    const field = introspectedOrderField("tags", schema);

    expect(field.constraints).toEqual({
      minItems: MIN_ITEMS,
      maxItems: MAX_ITEMS,
      uniqueItems: true,
    });
  });

  it("should_copy_default_and_description_when_present", () => {
    const schema = { type: "string", default: DEFAULT_STATUS, description: DESCRIPTION };

    const field = introspectedOrderField("code", schema);

    expect(field.default).toBe(DEFAULT_STATUS);
    expect(field.description).toBe(DESCRIPTION);
  });

  it("should_mark_write_only_when_schema_write_only", () => {
    const schema = { type: "string", writeOnly: true };

    const field = introspectedOrderField("password", schema);

    expect(field.writeOnly).toBe(true);
  });

  it("should_type_binary_as_file_when_format_binary", () => {
    const schema = { type: "string", format: "binary" };

    const field = introspectedOrderField("attachment", schema);

    expect(field.type).toBe("file");
  });

  it("should_type_binary_image_when_name_is_image_like", () => {
    const schema = { type: "string", format: "binary" };

    const field = introspectedOrderField("avatar", schema);

    expect(field.type).toBe("image");
  });

  it("should_type_image_when_content_media_type_is_image", () => {
    const schema = { type: "string", contentMediaType: "image/png" };

    const field = introspectedOrderField("attachment", schema);

    expect(field.type).toBe("image");
  });

  it("should_type_file_when_content_media_type_is_not_image", () => {
    const schema = { type: "string", contentMediaType: "application/pdf" };

    const field = introspectedOrderField("attachment", schema);

    expect(field.type).toBe("file");
  });

  it("should_set_item_type_when_array_of_strings", () => {
    const schema = { type: "array", items: { type: "string" } };

    const field = introspectedOrderField("tags", schema);

    expect(field.type).toBe("list");
    expect(field.items?.type).toBe("string");
  });

  it("should_type_array_of_files_as_file_when_items_binary", () => {
    const schema = { type: "array", items: { type: "string", format: "binary" } };

    const field = introspectedOrderField("attachments", schema);

    expect(field.type).toBe("list");
    expect(field.items?.type).toBe("file");
  });

  it("should_keep_items_as_json_when_objects_are_untyped", () => {
    const schema = { type: "array", items: { type: "object", properties: {} } };

    const field = introspectedOrderField("lines", schema);

    expect(field.items?.type).toBe("json");
    expect(field.items?.type).toBe("json");
  });

  it("should_omit_constraints_when_schema_has_none", () => {
    const schema = { type: "string" };

    const field = introspectedOrderField("code", schema);

    expect("constraints" in field).toBe(false);
    expect("default" in field).toBe(false);
    expect("description" in field).toBe(false);
    expect("writeOnly" in field).toBe(false);
  });

  it.each([
    ["plain_json", "application/json"],
    ["json_with_parameters", "application/json; charset=utf-8"],
    ["mixed_case_problem_json", "Application/Problem+JSON"],
    ["ld_json", "application/ld+json"],
  ])("should_keep_string_when_content_media_type_is_%s", (_label, mediaType) => {
    const schema = { type: "string", contentMediaType: mediaType };

    const field = introspectedOrderField("payload", schema);

    expect(field.type).toBe("string");
  });

  it("should_type_image_when_content_media_type_is_uppercase_image", () => {
    const schema = { type: "string", contentMediaType: "IMAGE/PNG; q=1" };

    const field = introspectedOrderField("attachment", schema);

    expect(field.type).toBe("image");
  });

  it("should_type_image_when_scalar_binary_name_is_plural_image_word", () => {
    const schema = { type: "string", format: "binary" };

    const field = introspectedOrderField("logos", schema);

    expect(field.type).toBe("image");
  });

  it("should_keep_string_when_content_media_type_is_text", () => {
    const schema = { type: "string", contentMediaType: "text/plain" };

    const field = introspectedOrderField("payload", schema);

    expect(field.type).toBe("string");
  });

  it.each([
    ["empty", ""],
    ["type-less", "; charset=utf-8"],
  ])("should_fall_through_to_format_when_content_media_type_is_%s", (_label, media) => {
    const binary = introspectedOrderField("upload", {
      type: "string",
      contentMediaType: media,
      format: "binary",
    });
    const plain = introspectedOrderField("code", { type: "string", contentMediaType: media });

    expect(binary.type).toBe("file");
    expect(plain.type).toBe("string");
  });

  it("should_type_image_item_when_plural_image_name_has_binary_items", () => {
    const schema = { type: "array", items: { type: "string", format: "binary" } };

    const field = introspectedOrderField("photos", schema);

    expect(field.type).toBe("list");
    expect(field.items?.type).toBe("image");
  });

  it("should_not_apply_name_heuristics_when_array_of_strings_named_content", () => {
    const schema = { type: "array", items: { type: "string" } };

    const field = introspectedOrderField("content", schema);

    expect(field.items?.type).toBe("string");
  });

  it("should_keep_numeric_enum_values_when_integer_enum", () => {
    const field = introspectedOrderField("priority", { type: "integer", enum: PRIORITY_VALUES });

    expect(field.type).toBe("enum");
    expect(field.enumValues).toEqual(PRIORITY_VALUES);
  });

  it.each([
    ["true and false", [true, false]],
    ["only true", [true]],
  ])("should_type_boolean_when_enum_has_%s", (_label, values) => {
    const field = introspectedOrderField("flag", { enum: values });

    expect(field.type).toBe("boolean");
    expect(field.enumValues).toBeUndefined();
  });

  it("should_keep_boolean_literal_when_enum_is_mixed", () => {
    const field = introspectedOrderField("mode", { enum: MIXED_ENUM_VALUES });

    expect(field.type).toBe("enum");
    expect(field.enumValues).toEqual(MIXED_ENUM_VALUES);
  });

  it("should_set_enum_values_when_array_of_enum_items", () => {
    const schema = { type: "array", items: { type: "string", enum: STATUS_VALUES } };

    const field = introspectedOrderField("states", schema);

    expect(field.items?.type).toBe("enum");
    expect(field.items?.enumValues).toEqual(STATUS_VALUES);
  });

  it("should_set_item_type_when_array_is_nullable", () => {
    const schema = { type: ["array", "null"], items: { type: "string" } };

    const field = introspectedOrderField("tags", schema);

    expect(field.items?.type).toBe("string");
  });

  it("should_keep_default_when_default_is_false", () => {
    const field = introspectedOrderField("flag", { type: "boolean", default: false });

    expect(field.default).toBe(false);
  });

  it("should_keep_default_when_default_is_zero", () => {
    const field = introspectedOrderField("count", { type: "integer", default: ZERO });

    expect(field.default).toBe(ZERO);
  });

  it("should_omit_default_when_default_is_null", () => {
    const field = introspectedOrderField("note", { type: ["string", "null"], default: null });

    expect("default" in field).toBe(false);
  });
});
