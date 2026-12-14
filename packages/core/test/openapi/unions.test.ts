import { describe, expect, it } from "vitest";
import { introspectedOrderField } from "../order-field.js";

const NULL_VARIANT = { type: "null" };
const CARD_REF = { $ref: "#/components/schemas/CardPayment" };
const INVOICE_REF = { $ref: "#/components/schemas/InvoicePayment" };
const PAYMENT_REF = { $ref: "#/components/schemas/Payment" };
const MINIMUM = 0;

const paymentSchemas = {
  CardPayment: {
    type: "object",
    properties: { method: { type: "string", enum: ["card"] }, last4: { type: "string" } },
    required: ["method", "last4"],
  },
  InvoicePayment: {
    type: "object",
    properties: { method: { type: "string", enum: ["invoice"] }, due_on: { type: "string" } },
    required: ["method", "due_on"],
  },
  Payment: {
    oneOf: [CARD_REF, INVOICE_REF],
    discriminator: { propertyName: "method" },
  },
};

describe("union field types", () => {
  it("should_type_as_nullable_json_when_nullable_ref_to_discriminated_object_union", () => {
    const schema = { anyOf: [PAYMENT_REF, NULL_VARIANT] };

    const field = introspectedOrderField("payment", schema, paymentSchemas);

    expect(field).toMatchObject({ type: "json", nullable: true });
  });

  it("should_type_as_nullable_json_when_one_of_object_refs_includes_null", () => {
    const schema = { oneOf: [CARD_REF, INVOICE_REF, NULL_VARIANT] };

    const field = introspectedOrderField("payment", schema, paymentSchemas);

    expect(field).toMatchObject({ type: "json", nullable: true });
  });

  it("should_type_as_json_when_one_of_inline_objects_has_no_discriminator", () => {
    const schema = {
      oneOf: [
        { type: "object", properties: { iban: { type: "string" } } },
        { properties: { email: { type: "string" } } },
      ],
    };

    const field = introspectedOrderField("payout", schema);

    expect(field).toMatchObject({ type: "json", nullable: false });
  });

  it("should_type_as_nullable_object_when_any_of_object_and_null", () => {
    const schema = {
      anyOf: [{ type: "object", properties: { note: { type: "string" } } }, NULL_VARIANT],
    };

    const field = introspectedOrderField("meta", schema);

    expect(field).toMatchObject({ type: "object", nullable: true });
  });

  it("should_keep_primitive_type_when_union_variants_share_it", () => {
    const schema = { oneOf: [{ type: "integer" }, { type: "integer", minimum: MINIMUM }] };

    const field = introspectedOrderField("quantity", schema);

    expect(field).toMatchObject({ type: "integer", nullable: false });
  });

  it("should_type_as_nullable_string_when_scalar_union_mixes_types", () => {
    const schema = { anyOf: [{ type: "string" }, { type: "integer" }, NULL_VARIANT] };

    const field = introspectedOrderField("reference", schema);

    expect(field).toMatchObject({ type: "string", nullable: true });
  });

  it("should_type_as_nullable_json_when_union_mixes_objects_and_primitives", () => {
    const schema = { oneOf: [CARD_REF, { type: "string" }, NULL_VARIANT] };

    const field = introspectedOrderField("payment", schema, paymentSchemas);

    expect(field).toMatchObject({ type: "json", nullable: true });
  });

  it("should_type_items_as_json_when_array_items_are_object_union", () => {
    const schema = { type: "array", items: PAYMENT_REF };

    const field = introspectedOrderField("payments", schema, paymentSchemas);

    expect(field.type).toBe("list");
    expect(field.items?.type).toBe("json");
    expect(field.items?.union?.variants).toHaveLength(2);
  });
});
