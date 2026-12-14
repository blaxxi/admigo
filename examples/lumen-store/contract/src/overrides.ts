import { defineConfig } from "@admigo/core";
import { presets } from "@admigo/core/openapi";
import type { RestAdapterOptions, RestQueryMapping } from "@admigo/core/openapi";

const mapping: RestQueryMapping = {
  ...presets.laravel,
  filter: {
    ...presets.laravel.filter,
    param: "filter[{field}][{op}]",
    ops: { eq: "", in: "", gt: "gt", hasAny: "in" },
    opStyle: "param-template",
  },
};

export const restOptions = {
  mapping,
  validateOnly: "precognition",
} as const satisfies RestAdapterOptions;

export const overrides = defineConfig({
  resources: {
    products: {
      fields: { price: { type: "money" } },
      globalSearch: { title: "display_name" },
      hiddenFields: ["meta"],
      validation: { rules: { kind: "record", path: "meta.rules", format: "fields" } },
    },
    customers: {
      fields: { email: { check: { operationId: "customers.checkEmail", idParam: "except" } } },
    },
    orders: { fields: { total: { type: "money" }, refunded: { type: "money" } } },
  },
  operations: {
    "orders.refund": {
      validation: {
        rules: {
          kind: "operation",
          operationId: "orders.refundRules",
          format: "jsonSchema",
          path: "data",
        },
      },
    },
  },
});
