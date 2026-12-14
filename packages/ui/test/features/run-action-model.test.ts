import { describe, expect, it } from "vitest";
import lumenStoreSpec from "../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };
import { createTestAdmin } from "../factories";
import { invokeInput } from "../../src/features/edit-record/model/invoke-input";
import { actionsAt } from "../../src/features/edit-record/model/placement";

const ORDER_ID = 22;

describe("action placement", () => {
  it("should_place_refund_in_rows_and_details_and_skip_read_operations", () => {
    const admin = createTestAdmin();
    const orders = admin.resource("orders");

    const row = actionsAt(admin, orders, "row").map(({ action }) => action.operationId);
    const detail = actionsAt(admin, orders, "detail").map(({ action }) => action.operationId);

    expect(row).toEqual(["orders.refund"]);
    expect(detail).toEqual(["orders.refund"]);
    expect(actionsAt(admin, orders, "list")).toEqual([]);
  });

  it("should_leave_operations_on_a_field_or_relation_to_that_field", () => {
    const admin = createTestAdmin();
    const products = admin.resource("products");

    const row = actionsAt(admin, products, "row").map(({ action }) => action.operationId);
    const list = actionsAt(admin, products, "list").map(({ action }) => action.operationId);

    expect(row).toEqual([]);
    expect(list).toEqual(["products.reindex"]);
  });

  it("should_keep_a_field_operation_that_the_config_places_as_an_action", () => {
    const admin = createTestAdmin([], {
      operations: {
        "products.tags.update": {
          placement: ["detail"],
          variants: [{ label: "Clear tags", input: { tags: "" } }],
        },
      },
    });

    const detail = actionsAt(admin, admin.resource("products"), "detail");

    expect(detail.map(({ action }) => action.label)).toEqual(["Clear tags"]);
  });

  it("should_leave_an_operation_that_checks_a_field_to_that_field", () => {
    const admin = createTestAdmin([], {
      resources: {
        customers: { fields: { email: { check: { operationId: "customers.checkEmail" } } } },
      },
    });

    const list = actionsAt(admin, admin.resource("customers"), "list");

    expect(list.map(({ action }) => action.operationId)).toEqual([]);
  });

  it("should_mark_actions_with_body_fields_as_needing_a_form", () => {
    const admin = createTestAdmin();

    const [refund] = actionsAt(admin, admin.resource("orders"), "detail");
    const [archive] = actionsAt(admin, admin.resource("products"), "bulk");

    expect(refund?.needsForm).toBe(true);
    expect(archive?.action.operationId).toBe("products.bulkArchive");
    expect(archive?.needsForm).toBe(false);
  });

  it("should_hide_an_action_when_its_visible_when_rule_fails", () => {
    const admin = createTestAdmin([], {
      operations: {
        "orders.refund": { visibleWhen: { field: "status", op: "eq", value: "paid" } },
      },
    });
    const orders = admin.resource("orders");

    expect(actionsAt(admin, orders, "detail", { status: "pending" })).toEqual([]);
    expect(actionsAt(admin, orders, "detail", { status: "paid" })).toHaveLength(1);
  });
});

describe("action invocation input", () => {
  it("should_send_the_record_id_in_the_single_path_param_and_the_form_values", () => {
    const admin = createTestAdmin();
    const [refund] = actionsAt(admin, admin.resource("orders"), "detail");
    if (refund === undefined) throw new Error("No refund action.");

    const input = invokeInput(refund.operation, { kind: "record", id: ORDER_ID }, { amount: 5 });

    expect(input).toEqual({ path: { order: ORDER_ID }, body: { amount: 5 } });
  });

  it("should_send_a_fixed_body_field_with_the_form_values", () => {
    const admin = createTestAdmin([], {
      operations: { "orders.refund": { fields: { reason: { fixed: "late" } } } },
    });
    const [refund] = actionsAt(admin, admin.resource("orders"), "detail");
    if (refund === undefined) throw new Error("No refund action.");

    const input = invokeInput(refund.operation, { kind: "record", id: ORDER_ID }, { amount: 5 });

    expect(input).toEqual({ path: { order: ORDER_ID }, body: { amount: 5, reason: "late" } });
  });

  it("should_send_ids_from_an_id_selection_when_the_body_takes_ids", () => {
    const admin = createTestAdmin();
    const [archive] = actionsAt(admin, admin.resource("products"), "bulk");
    if (archive === undefined) throw new Error("No archive action.");

    const input = invokeInput(
      archive.operation,
      { kind: "selection", selection: { kind: "ids", ids: [1, 2] } },
      {},
    );

    expect(input).toEqual({ body: { ids: [1, 2] } });
  });
});

describe("path parameters from the record", () => {
  const param = (name: string, key?: string) => ({
    name,
    in: "path" as const,
    required: true,
    ...(key === undefined ? {} : { key }),
    field: {
      name,
      type: "string" as const,
      label: name,
      nullable: false,
      readOnly: false,
      required: true,
    },
  });
  const operation = (path: string, params: ReturnType<typeof param>[]) => ({
    id: "op",
    method: "post" as const,
    path,
    label: "Op",
    tags: [],
    params,
    scope: "member" as const,
  });

  it("should_fill_a_keyed_path_param_from_the_record", () => {
    const bundles = operation("/products/{product}/bundles", [param("product", "id")]);
    const input = invokeInput(
      bundles,
      { kind: "record", id: "shelf", record: { id: 7, slug: "shelf" } },
      {},
    );
    expect(input).toEqual({ path: { product: 7 } });
  });

  it("should_fill_parent_params_from_the_parent_and_the_own_param_from_the_id", () => {
    const revoke = operation("/users/{user}/grants/{billingGrant}/revoke", [
      param("user"),
      param("billingGrant"),
    ]);
    const input = invokeInput(
      revoke,
      { kind: "record", id: 3, record: { id: 3 }, parent: { user: 9 } },
      {},
    );
    expect(input).toEqual({ path: { user: 9, billingGrant: 3 } });
  });

  it("should_send_a_picked_id_beside_the_record_id", () => {
    const attach = operation("/bank-transfers/{bankTransfer}/{userPayment}", [
      param("bankTransfer"),
      param("userPayment"),
    ]);
    const input = invokeInput(
      attach,
      { kind: "record", id: 4, record: { id: 4 } },
      { userPayment: 11 },
    );
    expect(input).toEqual({ path: { bankTransfer: 4, userPayment: 11 } });
  });
});

describe("downloads of the listed rows", () => {
  const brand = {
    name: "brand",
    in: "query" as const,
    required: false,
    field: {
      name: "brand",
      type: "string" as const,
      label: "Brand",
      nullable: true,
      readOnly: false,
      required: false,
    },
  };
  const exporting = {
    id: "waitlist.export",
    method: "get" as const,
    path: "/waitlist/export",
    label: "Export",
    tags: [],
    params: [brand],
    scope: "collection" as const,
    download: true as const,
  };

  it("should_send_the_list_filters_as_the_download_query", () => {
    const input = invokeInput(
      exporting,
      {
        kind: "list",
        filters: [
          { field: "brand", op: "eq", value: "north" },
          { field: "country", op: "eq", value: "PL" },
        ],
      },
      {},
    );

    expect(input).toEqual({ query: { brand: "north" } });
  });

  it("should_place_a_download_on_the_list_and_skip_other_reads", () => {
    const spec = structuredClone(lumenStoreSpec) as unknown as {
      paths: Record<string, unknown>;
    };
    spec.paths["/products/export"] = {
      get: {
        operationId: "products.export",
        responses: { "200": { description: "CSV", content: { "text/csv": {} } } },
      },
    };
    spec.paths["/products/stats"] = {
      get: {
        operationId: "products.stats",
        responses: { "200": { description: "OK", content: { "application/json": {} } } },
      },
    };
    const admin = createTestAdmin([], {}, {}, spec as never);

    const placed = actionsAt(admin, admin.resource("products"), "list").map(
      ({ action }) => action.operationId,
    );
    expect(placed).toContain("products.export");
    expect(placed).not.toContain("products.stats");
  });
});
