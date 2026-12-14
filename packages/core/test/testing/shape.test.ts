import { describe, expect, it } from "vitest";
import type { FieldDef } from "../../src/model/index.js";
import { assertShape } from "../../src/testing/shape.js";
import { makeField } from "../factories.js";

const fixed = { kind: "belongsTo", resource: "users" } as const;
const polymorphic = {
  kind: "belongsTo",
  polymorphic: {
    location: "value",
    typeField: "type",
    idField: "id",
    resources: { users: "users" },
  },
} as const;

describe("contract field shapes", () => {
  it.each<{ field: Partial<FieldDef>; value: unknown }>([
    { field: { type: "relation", relation: fixed }, value: {} },
    { field: { type: "relation", relation: fixed }, value: "" },
    { field: { type: "relation", relation: fixed }, value: Infinity },
    { field: { type: "relation", relation: { ...fixed, embedding: "object" } }, value: 3 },
    { field: { type: "relation", relation: { ...fixed, embedding: "link" } }, value: "broken" },
    { field: { type: "relation", relation: polymorphic }, value: { type: "other", id: 1 } },
    { field: { type: "relation", relation: polymorphic }, value: { type: "users" } },
    { field: { type: "relation", relation: polymorphic }, value: 1 },
    { field: { type: "money", money: { scale: "minor" } }, value: 12.99 },
  ])("should_reject_incoherent_value_when_declared_shape_is_violated_%#", ({ field, value }) => {
    expect(() => assertShape({ value }, [makeField({ ...field, name: "value" })])).toThrow(/shape/);
  });

  it.each([
    { money: { scale: "minor", exponent: 6, encoding: "string" }, value: "-125437500" },
    { money: { scale: "minor" }, value: "1999" },
    { money: { scale: "decimal", encoding: "string" }, value: "19.99" },
  ] as const)("should_accept_money_strings_when_they_are_exact_%#", ({ money, value }) => {
    expect(() =>
      assertShape({ value }, [makeField({ name: "value", type: "money", money })]),
    ).not.toThrow();
  });

  it("should_reject_a_decimal_string_when_money_is_in_minor_units", () => {
    expect(() =>
      assertShape({ value: "12.5" }, [
        makeField({ name: "value", type: "money", money: { scale: "minor" } }),
      ]),
    ).toThrow(/shape/);
  });

  it.each(["file", "image"] as const)("should_accept_blob_when_field_type_is_%s", (type) => {
    expect(() =>
      assertShape({ value: new Blob(["file"]) }, [makeField({ name: "value", type })]),
    ).not.toThrow();
  });

  it("should_reject_unknown_sibling_discriminator_when_relation_uses_siblings", () => {
    const field = makeField({
      name: "owner_id",
      type: "relation",
      relation: {
        kind: "belongsTo",
        polymorphic: {
          ...polymorphic.polymorphic,
          location: "siblings",
          typeField: "owner_type",
          idField: "owner_id",
        },
      },
    });
    expect(() => assertShape({ owner_id: 1, owner_type: "other" }, [field])).toThrow(/shape/);
  });

  it("should_validate_embedded_children_when_relation_is_an_object", () => {
    const field = makeField({
      name: "owner",
      type: "relation",
      relation: { ...fixed, embedding: "object" },
      fields: [makeField({ name: "id", type: "integer", readOnly: true })],
    });
    expect(() => assertShape({ owner: { id: "wrong" } }, [field])).toThrow(/shape/);
  });

  it("should_allow_nested_unknown_keys_when_declared_children_match", () => {
    expect(() =>
      assertShape({ value: { id: 2, opaque: { any: true } } }, [
        makeField({
          name: "value",
          type: "object",
          fields: [makeField({ name: "id", type: "integer", readOnly: true })],
        }),
      ]),
    ).not.toThrow();
  });

  it("should_validate_unknown_locales_when_translation_items_are_declared", () => {
    expect(() =>
      assertShape({ value: { en: "Hello", fr: 42 } }, [
        makeField({
          name: "value",
          type: "translatable",
          locales: ["en"],
          items: makeField({ type: "string" }),
        }),
      ]),
    ).toThrow(/shape.*fr/);
  });
});
