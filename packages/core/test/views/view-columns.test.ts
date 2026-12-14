import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/config/resolve.js";
import { validateConfig } from "../../src/config/validate/index.js";
import { createQuery } from "../../src/query/create.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";

const due = makeField({ name: "due_on", type: "date" });
const details = makeField({ name: "details", type: "object", fields: [due] });
const payment = makeField({
  name: "payment",
  type: "json",
  union: {
    discriminator: "method",
    variants: [
      { value: "card", label: "Card", fields: [makeField({ name: "details" })] },
      { value: "invoice", label: "Invoice", fields: [due, details] },
    ],
  },
});
const generated = makeGenerated({
  resources: [
    makeResource({
      fields: [
        makeField({ name: "id", type: "integer" }),
        makeField({ name: "title" }),
        makeField({ name: "legacy.code" }),
        makeField({ name: "opaque", type: "json" }),
        makeField({ name: "untyped", type: "object" }),
        payment,
        makeField({ name: "address", type: "object", fields: [details, payment] }),
        makeField({
          name: "customer",
          type: "relation",
          relation: { kind: "belongsTo", resource: "products", embedding: "object" },
          fields: [details],
        }),
        makeField({
          name: "lines",
          type: "list",
          items: makeField({ name: "line", type: "object", fields: [due, payment] }),
        }),
        makeField({
          name: "content",
          type: "translatable",
          locales: ["en", "pt"],
          items: makeField({ name: "translation", type: "object", fields: [due] }),
        }),
      ],
    }),
  ],
});

function configFor(column: string) {
  return resolveConfig(generated, {
    resources: {
      products: {
        views: [
          {
            id: "all",
            resource: "products",
            name: "All",
            scope: "global",
            query: createQuery(),
            columns: [column],
          },
        ],
      },
    },
  });
}

describe("view column paths", () => {
  it.each([
    "title",
    "legacy.code",
    "payment",
    "payment.method",
    "payment.due_on",
    "payment.details.due_on",
    "address.details.due_on",
    "address.payment.due_on",
    "customer.details.due_on",
    "lines.0.due_on",
    "lines.12.payment.details.due_on",
    "content.pt.due_on",
  ])("should_accept_column_when_schema_declares_%s", (column) => {
    expect(validateConfig(configFor(column))).toEqual([]);
  });

  it.each([
    "missing",
    "missing.due_on",
    "payment.unknown",
    "payment.details.unknown",
    "payment.due_on.unknown",
    "payment.method.unknown",
    "address.missing.due_on",
    "customer.unknown",
    "title.length",
    "opaque.due_on",
    "untyped.due_on",
    "lines.due_on",
    "lines.-1.due_on",
    "lines.01.due_on",
    "lines.0.unknown",
    "content.unknown.due_on",
    "content.pt.unknown",
    "payment.",
    "payment..due_on",
  ])("should_report_unknown_column_when_schema_lacks_%s", (column) => {
    expect(validateConfig(configFor(column))).toEqual([
      {
        code: "view.unknownColumn",
        resource: "products",
        field: "",
        path: "resources.products.views.all.columns[0]",
        message: `View column references unknown field "${column}"`,
      },
    ]);
  });

  it("should_accept_variant_column_when_overrides_supply_the_union", () => {
    const config = resolveConfig(
      makeGenerated({
        resources: [
          makeResource({
            fields: [makeField({ name: "payment", type: "json" })],
          }),
        ],
      }),
      {
        resources: {
          products: {
            fields: { payment: { union: payment.union } },
            views: [
              {
                id: "all",
                resource: "products",
                name: "All",
                scope: "global",
                query: createQuery(),
                columns: ["payment.due_on"],
              },
            ],
          },
        },
      },
    );
    expect(validateConfig(config)).toEqual([]);
  });
});
