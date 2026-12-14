import { describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/validate/index.js";
import { makeCatalog, makeField, makeOperation, makeResource } from "../factories.js";

const plan = makeField({ name: "plan", type: "enum", enumValues: ["basic", "pro"] });
const seats = makeField({ name: "seats", type: "integer" });

function plansField(key: string) {
  return makeField({
    name: "plans",
    type: "list",
    items: makeField({ name: "plans", type: "object", fields: [plan, seats] }),
    catalog: { key },
  });
}

describe("cross-field metadata", () => {
  it("should_accept_rules_that_name_sibling_fields", () => {
    const resources = [
      makeResource({
        fields: [
          makeField({ name: "since", type: "date" }),
          makeField({ name: "days", type: "integer", exclusiveWith: ["since"] }),
          plansField("plan"),
        ],
      }),
    ];

    expect(validateConfig(makeCatalog(resources))).toEqual([]);
  });

  it("should_reject_a_rule_that_names_no_sibling_field", () => {
    const resources = [
      makeResource({
        fields: [makeField({ name: "days", type: "integer", maximumFrom: "price" })],
      }),
    ];

    expect(validateConfig(makeCatalog(resources))).toEqual([
      expect.objectContaining({
        code: "field.invalidMetadata",
        path: "resources.products.fields.days.maximumFrom",
      }),
    ]);
  });

  it("should_reject_a_body_field_rule_that_names_no_sibling_field", () => {
    const operation = makeOperation({
      id: "setPlan",
      method: "put",
      body: {
        contentTypes: ["application/json"],
        fieldsByContentType: {},
        required: true,
        fields: [makeField({ name: "free", type: "integer", requiredTogether: ["per"] })],
      },
    });

    expect(validateConfig(makeCatalog([makeResource()], [operation]))).toEqual([
      expect.objectContaining({
        code: "field.invalidMetadata",
        path: "operations.setPlan.fields.free.requiredTogether",
      }),
    ]);
  });

  it("should_reject_a_catalog_key_that_is_no_enum_item_field", () => {
    const resources = [makeResource({ fields: [plansField("seats")] })];

    expect(validateConfig(makeCatalog(resources))).toEqual([
      expect.objectContaining({
        code: "field.invalidMetadata",
        path: "resources.products.fields.plans.catalog.key",
      }),
    ]);
  });
});
