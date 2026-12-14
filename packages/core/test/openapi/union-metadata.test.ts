import { describe, expect, it } from "vitest";
import { introspectOpenApi } from "../../src/openapi/index.js";
import lumenStoreSpec from "../fixtures/lumen-store.openapi.json" with { type: "json" };
import { introspectedOrderField } from "../order-field.js";

const CARD_REF = { $ref: "#/components/schemas/CardPayment" };
const INVOICE_REF = { $ref: "#/components/schemas/InvoicePayment" };
const PAYMENT_REF = { $ref: "#/components/schemas/Payment" };
const NULL_VARIANT = { type: "null" };
const PAYMENT_FIELD = "payment";
const DISCRIMINATOR = "method";

const paymentSchemas = {
  CardPayment: {
    type: "object",
    properties: {
      method: { type: "string", enum: ["card"] },
      brand: { type: "string" },
      last4: { type: "string" },
    },
    required: ["method", "brand"],
  },
  InvoicePayment: {
    type: "object",
    properties: {
      method: { type: "string", const: "invoice" },
      due_on: { type: "string", format: "date" },
    },
  },
  Payment: { oneOf: [CARD_REF, INVOICE_REF], discriminator: { propertyName: DISCRIMINATOR } },
};

function names(fields: readonly { readonly name: string }[] | undefined) {
  return fields?.map((f) => f.name);
}

describe("union field metadata", () => {
  it("should_expose_card_and_invoice_variants_when_lumen_order_payment_is_introspected", () => {
    const config = introspectOpenApi(lumenStoreSpec, {
      specUrl: "http://localhost:8080/docs/api.json",
      baseUrl: "http://localhost:8080/api",
    });

    const payment = config.resources
      .find((r) => r.name === "orders")
      ?.fields.find((f) => f.name === PAYMENT_FIELD);

    expect(payment?.union?.discriminator).toBe(DISCRIMINATOR);
    expect(payment?.union?.variants.map((v) => v.value)).toEqual(["card", "invoice"]);
    expect(payment?.union?.variants.map((v) => v.label)).toEqual(["Card", "Invoice"]);
    expect(names(payment?.union?.variants[0]?.fields)).toEqual(["brand", "last4"]);
    expect(payment?.union?.variants[1]?.fields.find((f) => f.name === "due_on")?.type).toBe("date");
  });

  it("should_read_value_from_const_or_enum_when_discriminator_has_no_mapping", () => {
    const schema = { anyOf: [PAYMENT_REF, NULL_VARIANT] };

    const field = introspectedOrderField(PAYMENT_FIELD, schema, paymentSchemas);

    expect(field.union?.variants.map((v) => v.value)).toEqual(["card", "invoice"]);
    expect(field.nullable).toBe(true);
  });

  it("should_prefer_mapping_over_const_when_both_name_the_value", () => {
    const schemas = {
      ...paymentSchemas,
      Payment: {
        oneOf: [CARD_REF, INVOICE_REF],
        discriminator: {
          propertyName: DISCRIMINATOR,
          mapping: { credit: CARD_REF.$ref, bill: INVOICE_REF.$ref },
        },
      },
    };

    const field = introspectedOrderField(PAYMENT_FIELD, PAYMENT_REF, schemas);

    expect(field.union?.variants.map((v) => v.value)).toEqual(["credit", "bill"]);
  });

  it("should_exclude_discriminator_and_keep_field_metadata_when_building_variant_fields", () => {
    const field = introspectedOrderField(PAYMENT_FIELD, PAYMENT_REF, paymentSchemas);

    const [card, invoice] = field.union?.variants ?? [];

    expect(card?.fields).toEqual([
      expect.objectContaining({ name: "brand", required: true }),
      expect.objectContaining({ name: "last4", required: false }),
    ]);
    expect(invoice?.fields).toEqual([expect.objectContaining({ name: "due_on", type: "date" })]);
  });

  it("should_omit_values_and_label_from_schema_name_when_union_has_no_discriminator", () => {
    const schema = { oneOf: [CARD_REF, INVOICE_REF] };

    const field = introspectedOrderField(PAYMENT_FIELD, schema, paymentSchemas);

    expect(field.union?.discriminator).toBeUndefined();
    expect(field.union?.variants.map((v) => v.value)).toEqual([undefined, undefined]);
    expect(field.union?.variants.map((v) => v.label)).toEqual(["Card payment", "Invoice payment"]);
    expect(names(field.union?.variants[0]?.fields)).toEqual(["method", "brand", "last4"]);
  });

  it("should_label_by_position_when_inline_variants_have_no_name_or_value", () => {
    const schema = {
      oneOf: [
        { type: "object", properties: { iban: { type: "string" } } },
        { type: "object", properties: { email: { type: "string" } } },
      ],
    };

    const field = introspectedOrderField("payout", schema);

    expect(field.union?.variants.map((v) => v.label)).toEqual(["Variant 1", "Variant 2"]);
  });

  it("should_not_add_union_when_variants_are_scalars", () => {
    const schema = { anyOf: [{ type: "string" }, { type: "integer" }] };

    const field = introspectedOrderField("reference", schema);

    expect(field.union).toBeUndefined();
  });

  it("should_type_nested_union_as_json_without_metadata_when_variant_holds_a_union", () => {
    const schemas = {
      ...paymentSchemas,
      CardPayment: {
        type: "object",
        properties: { method: { const: "card" }, backup: PAYMENT_REF },
      },
    };

    const field = introspectedOrderField(PAYMENT_FIELD, PAYMENT_REF, schemas);

    const backup = field.union?.variants[0]?.fields.find((f) => f.name === "backup");
    expect(backup).toMatchObject({ type: "json" });
    expect(backup?.union).toBeUndefined();
  });

  it("should_terminate_when_union_variants_reference_the_union_itself", () => {
    const schemas = {
      Payment: { oneOf: [PAYMENT_REF, CARD_REF], discriminator: { propertyName: DISCRIMINATOR } },
      CardPayment: paymentSchemas.CardPayment,
    };

    const field = introspectedOrderField(PAYMENT_FIELD, PAYMENT_REF, schemas);

    expect(field.union?.variants.map((v) => v.value)).toEqual(["card"]);
  });

  it("should_match_mapping_when_it_names_schemas_without_a_ref_path", () => {
    const schemas = {
      ...paymentSchemas,
      Payment: {
        oneOf: [CARD_REF, INVOICE_REF],
        discriminator: {
          propertyName: DISCRIMINATOR,
          mapping: { credit: "CardPayment", bill: "InvoicePayment" },
        },
      },
    };

    const field = introspectedOrderField(PAYMENT_FIELD, PAYMENT_REF, schemas);

    expect(field.union?.variants.map((v) => v.value)).toEqual(["credit", "bill"]);
  });

  it("should_fall_back_to_const_when_mapping_covers_only_some_variants", () => {
    const schemas = {
      ...paymentSchemas,
      Payment: {
        oneOf: [CARD_REF, INVOICE_REF],
        discriminator: { propertyName: DISCRIMINATOR, mapping: { credit: CARD_REF.$ref } },
      },
    };

    const field = introspectedOrderField(PAYMENT_FIELD, PAYMENT_REF, schemas);

    expect(field.union?.variants.map((v) => v.value)).toEqual(["credit", "invoice"]);
  });

  it("should_type_invoice_number_field_when_variant_declares_it", () => {
    const schemas = {
      ...paymentSchemas,
      InvoicePayment: {
        type: "object",
        properties: { method: { const: "invoice" }, number: { type: "string" } },
      },
    };

    const field = introspectedOrderField(PAYMENT_FIELD, PAYMENT_REF, schemas);

    const invoice = field.union?.variants[1];
    expect(invoice?.fields).toEqual([expect.objectContaining({ name: "number", type: "string" })]);
  });

  it("should_not_add_union_when_variants_mix_objects_and_scalars", () => {
    const schema = { oneOf: [CARD_REF, { type: "string" }] };

    const field = introspectedOrderField(PAYMENT_FIELD, schema, paymentSchemas);

    expect(field.union).toBeUndefined();
  });

  it("should_keep_one_variant_when_the_same_ref_is_listed_twice", () => {
    const schema = { oneOf: [CARD_REF, CARD_REF, INVOICE_REF] };

    const field = introspectedOrderField(PAYMENT_FIELD, schema, paymentSchemas);

    expect(field.union?.variants.map((v) => v.label)).toEqual(["Card payment", "Invoice payment"]);
  });
});
