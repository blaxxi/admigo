import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig } from "../../src/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const ROW = { id: 1, min_seats: 2, max_seats: 4, low: true, versions: [{ id: 1 }, { id: 2 }] };
const PRODUCTS = makeResource({
  name: "products",
  path: "/products",
  fields: [
    makeField({ name: "id", type: "integer" }),
    makeField({ name: "min_seats", type: "integer" }),
    makeField({ name: "max_seats", type: "integer" }),
    makeField({ name: "low", type: "boolean" }),
    makeField({ name: "versions", type: "json" }),
  ],
});
const APPROVE = makeOperation({
  id: "products.approve",
  path: "/products/{product}/approve",
  method: "post",
  resource: "products",
  scope: "member",
  body: {
    contentTypes: ["application/json"],
    fields: [makeField({ name: "idempotency_key" }), makeField({ name: "note" })],
    fieldsByContentType: {},
    required: true,
  },
});

function admin(adapter = fakeAdapter({ get: () => Promise.resolve(ROW) })) {
  const config = resolveConfig(makeGenerated({ resources: [PRODUCTS], operations: [APPROVE] }), {
    resources: {
      products: {
        fields: {
          seats: { type: "string", derive: { template: "{min_seats}–{max_seats}" } },
          shelves: { type: "string", derive: { template: "{max_shelves} shelves" } },
          editions: { type: "integer", derive: { count: "versions" } },
          own_version: {
            type: "integer",
            derive: {
              find: "versions",
              where: { field: "id", op: "eq", valueField: "$parent.id" },
              value: "id",
            },
          },
          stock: {
            type: "enum",
            enumValues: ["Low", "OK"],
            derive: {
              cases: [{ when: { field: "low", op: "eq", value: true }, value: "Low" }],
              otherwise: "OK",
            },
          },
        },
      },
    },
  });
  return { admin: createAdmin(config, { adapter: adapter.adapter }), adapter };
}

describe("derived fields", () => {
  it("should_fill_derived_values_on_read_records", async () => {
    expect(await admin().admin.resource("products").get(1)).toMatchObject({
      seats: "2–4",
      shelves: null,
      own_version: 1,
      stock: "Low",
      editions: 2,
    });
  });

  it("should_keep_derived_fields_out_of_forms", () => {
    const names = admin()
      .admin.resource("products")
      .form("update")
      .fields.map((f) => f.name);
    expect(names).not.toContain("seats");
  });
});

describe("idempotency keys", () => {
  it("should_send_a_fresh_idempotency_key_when_a_body_declares_one", async () => {
    const { admin: built, adapter } = admin();
    await built.invoke("products.approve", { path: { product: 1 }, body: { note: "ok" } });
    const sent = adapter.calls.find((call) => call.method === "invoke")?.args[1] as {
      body: Record<string, unknown>;
    };
    expect(sent.body).toMatchObject({ note: "ok", idempotency_key: expect.any(String) });
  });
});
