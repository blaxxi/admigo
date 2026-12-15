import { describe, expect, it } from "vitest";
import { AdminError, resolveConfig, validateConfig } from "../../src/index.js";
import type { RelationDef } from "../../src/model/index.js";
import { introspectOpenApi } from "../../src/openapi/index.js";
import {
  makeCatalog,
  makeField,
  makeGenerated,
  makeOperation,
  makeResource,
} from "../factories.js";
import lumenStoreSpec from "../fixtures/lumen-store.openapi.json" with { type: "json" };

const LUMEN_SPEC_URL = "http://localhost:8080/docs/api.json";
const LUMEN_BASE_URL = "http://localhost:8080/api";
const UNKNOWN_FIELD = "ghost";

function setup() {
  return makeGenerated({
    resources: [
      makeResource({
        name: "products",
        fields: [
          makeField({ name: "weight", type: "number", label: "Weight" }),
          makeField({ name: "password_hash" }),
        ],
      }),
      makeResource({ name: "audit_logs", label: "Audit logs" }),
    ],
  });
}

describe("resolveConfig", () => {
  it("should_order_resources_by_override_when_order_is_set", () => {
    const manual = { label: "Reports", path: "/reports", idField: "id", fields: [] };
    const generated = makeGenerated({
      resources: ["alpha", "beta", "gamma"].map((name) => makeResource({ name })),
    });

    const out = resolveConfig(generated, {
      order: ["gamma", "reports", "alpha"],
      resources: { reports: { ...manual, operations: makeResource().operations } },
    });

    expect(out.resources.map((r) => r.name)).toEqual(["gamma", "reports", "alpha", "beta"]);
  });

  it("should_throw_when_order_names_unknown_or_excluded_resource", () => {
    const generated = makeGenerated({
      resources: ["alpha", "beta"].map((name) => makeResource({ name })),
    });

    expect(() => resolveConfig(generated, { order: ["ghost"] })).toThrow(/ghost/);
    expect(() => resolveConfig(generated, { order: ["beta"], exclude: ["beta"] })).toThrow(
      AdminError,
    );
  });

  it("should_reject_duplicate_names_when_order_repeats_a_resource", () => {
    const generated = makeGenerated({ resources: [makeResource({ name: "alpha" })] });

    expect(() => resolveConfig(generated, { order: ["alpha", "alpha"] })).toThrow(AdminError);
  });

  it("should_override_search_when_resource_override_sets_it", () => {
    const generated = makeGenerated({
      resources: [makeResource({ name: "alpha", search: false })],
    });

    const out = resolveConfig(generated, { resources: { alpha: { search: true } } });

    expect(out.resources[0]?.search).toBe(true);
  });

  it("should_override_label_when_resource_override_given", () => {
    const out = resolveConfig(setup(), { resources: { products: { label: "Catalog" } } });
    expect(out.resources.find((r) => r.name === "products")?.label).toBe("Catalog");
  });

  it("should_keep_bulk_settings_on_resource_when_resource_override_sets_them", () => {
    const bulk = { deleteOperationId: "products.purge", maxSelectable: 50 };

    const out = resolveConfig(setup(), { resources: { products: { bulk } } });

    expect(out.resources[0]?.bulk).toEqual(bulk);
    expect(out.resources[1]).not.toHaveProperty("bulk");
  });

  it("should_override_field_type_when_field_override_given", () => {
    const out = resolveConfig(setup(), {
      resources: { products: { fields: { weight: { type: "money" } } } },
    });
    const weight = out.resources[0]?.fields.find((f) => f.name === "weight");
    expect(weight).toEqual(makeField({ name: "weight", type: "money", label: "Weight" }));
  });

  it("should_keep_a_lifecycle_when_a_field_override_declares_one", () => {
    const lifecycle = {
      transitions: { planned: ["dispatched", "cancelled"], dispatched: ["delivered"] },
      actions: { dispatched: "Dispatch", delivered: "Mark delivered" },
      steps: { delayed: { dispatched: "Resume trip" } },
    };
    const out = resolveConfig(
      makeGenerated({
        resources: [
          makeResource({
            name: "trips",
            fields: [
              makeField({
                name: "status",
                type: "enum",
                enumValues: ["planned", "dispatched", "delivered", "cancelled"],
              }),
            ],
          }),
        ],
      }),
      { resources: { trips: { fields: { status: { lifecycle } } } } },
    );

    expect(out.resources[0]?.fields[0]?.lifecycle).toEqual(lifecycle);
  });

  it("should_remove_fields_when_hidden_fields_given", () => {
    const out = resolveConfig(setup(), {
      resources: { products: { hiddenFields: ["password_hash"] } },
    });
    expect(out.resources[0]?.fields.map((f) => f.name)).toEqual(["weight"]);
  });

  it("should_override_idField_and_operations_when_given", () => {
    const out = resolveConfig(setup(), {
      resources: { products: { idField: "sku", operations: { delete: false } } },
    });
    expect(out.resources[0]?.idField).toBe("sku");
    expect(out.resources[0]?.operations).toEqual({
      list: true,
      get: true,
      create: true,
      update: true,
      delete: false,
    });
  });

  it("should_drop_resource_when_excluded", () => {
    const out = resolveConfig(setup(), { exclude: ["audit_logs"] });
    expect(out.resources.map((r) => r.name)).toEqual(["products"]);
  });

  it("should_ignore_override_for_unknown_resource_when_not_generated", () => {
    const generated = setup();
    const out = resolveConfig(generated, { resources: { ghost: { label: "Boo" } } });
    expect(out.resources).toEqual(generated.resources);
  });

  it("should_ignore_field_override_when_field_not_generated", () => {
    const generated = setup();
    const out = resolveConfig(generated, {
      resources: { products: { fields: { ghost: { label: "Ghost" } } } },
    });
    expect(out.resources).toEqual(generated.resources);
  });

  it("should_keep_data_source_neutral_when_resolving_config", () => {
    expect(resolveConfig(setup(), {}).dataSource).not.toHaveProperty("mapping");
  });

  it("should_use_data_source_overrides_when_given", () => {
    const out = resolveConfig(setup(), {
      dataSource: { baseUrl: "http://localhost:3000" },
    });
    expect(out.dataSource).toEqual({
      ...setup().dataSource,
      baseUrl: "http://localhost:3000",
    });
  });

  it("should_not_mutate_inputs_when_resolving", () => {
    const generated = setup();
    const overrides = {
      resources: { products: { label: "Catalog", hiddenFields: ["password_hash"] } },
      exclude: ["audit_logs"],
    };
    const g = structuredClone(generated);
    const o = structuredClone(overrides);
    resolveConfig(generated, overrides);
    expect(generated).toEqual(g);
    expect(overrides).toEqual(o);
  });

  it("should_keep_generated_data_source_when_override_value_is_undefined", () => {
    const generated = setup();

    const out = resolveConfig(generated, { dataSource: { baseUrl: undefined } });

    expect(out.dataSource.baseUrl).toBe(generated.dataSource.baseUrl);
  });

  it("should_keep_generated_field_value_when_field_override_value_is_undefined", () => {
    const generated = setup();

    const out = resolveConfig(generated, {
      resources: { products: { fields: { weight: { type: undefined, label: "Cost" } } } },
    });

    const weight = out.resources[0]?.fields.find((f) => f.name === "weight");
    expect(weight).toEqual(makeField({ name: "weight", type: "number", label: "Cost" }));
  });

  it("should_keep_generated_operation_when_operation_override_is_undefined", () => {
    const generated = setup();

    const out = resolveConfig(generated, {
      resources: { products: { operations: { delete: undefined, create: false } } },
    });

    expect(out.resources[0]?.operations.delete).toBe(true);
    expect(out.resources[0]?.operations.create).toBe(false);
  });

  it("should_override_a_nested_item_field_when_the_key_is_a_dotted_path", () => {
    const generated = makeGenerated({
      resources: [
        makeResource({
          name: "chats",
          fields: [
            makeField({
              name: "messages",
              type: "list",
              items: makeField({
                name: "message",
                type: "object",
                fields: [
                  makeField({ name: "role", type: "enum", enumValues: ["user", "assistant"] }),
                  makeField({
                    name: "attempt",
                    type: "object",
                    fields: [makeField({ name: "latency_ms", type: "integer" })],
                  }),
                ],
              }),
            }),
          ],
        }),
      ],
    });

    const out = resolveConfig(generated, {
      resources: {
        chats: {
          fields: {
            "messages.role": { enumLabels: { user: "Question", assistant: "Answer" } },
            "messages.attempt.latency_ms": { format: "duration", unit: "ms" },
          },
        },
      },
    });

    const message = out.resources[0]?.fields[0]?.items;
    const role = message?.fields?.find((field) => field.name === "role");
    const latency = message?.fields?.find((field) => field.name === "attempt")?.fields?.[0];
    expect(out.resources[0]?.fields.map((field) => field.name)).toEqual(["messages"]);
    expect(role?.enumLabels).toEqual({ user: "Question", assistant: "Answer" });
    expect(role?.enumValues).toEqual(["user", "assistant"]);
    expect(latency).toMatchObject({ name: "latency_ms", format: "duration", unit: "ms" });
  });

  it("should_drop_field_when_hidden_and_overridden", () => {
    const out = resolveConfig(setup(), {
      resources: {
        products: { hiddenFields: ["weight"], fields: { weight: { type: "money" } } },
      },
    });

    expect(out.resources[0]?.fields.map((f) => f.name)).toEqual(["password_hash"]);
  });

  it("should_drop_resource_when_excluded_and_overridden", () => {
    const out = resolveConfig(setup(), {
      exclude: ["audit_logs"],
      resources: { audit_logs: { label: "Logs" } },
    });

    expect(out.resources.map((r) => r.name)).toEqual(["products"]);
  });

  it("should_override_operation_label_when_operation_override_given", () => {
    const generated = makeGenerated({ operations: [makeOperation()] });

    const out = resolveConfig(generated, {
      operations: { "products.bulkArchive": { label: "Archive selected" } },
    });

    expect(out.operations[0]?.label).toBe("Archive selected");
  });

  it("should_apply_operation_field_overrides_to_its_query_params", () => {
    const param = {
      name: "period",
      in: "query" as const,
      required: false,
      field: makeField({ name: "period", type: "enum", enumValues: ["all", "year"] }),
    };
    const generated = makeGenerated({ operations: [makeOperation({ params: [param] })] });

    const config = resolveConfig(generated, {
      operations: {
        [makeOperation().id]: { fields: { period: { enumLabels: { all: "All time" } } } },
      },
    });

    expect(config.operations[0]?.params[0]?.field.enumLabels).toEqual({ all: "All time" });
  });

  it("should_override_the_items_of_a_list_field_through_its_brackets", () => {
    const resource = makeResource({
      fields: [
        makeField({ name: "accessories", type: "list", items: makeField({ name: "slug" }) }),
      ],
    });
    const relation = { resource: "products", kind: "belongsTo" as const };

    const config = resolveConfig(makeGenerated({ resources: [resource] }), {
      resources: { [resource.name]: { fields: { "accessories[]": { relation } } } },
    });

    expect(config.resources[0]?.fields[0]?.items?.relation).toEqual(relation);
  });

  it("should_keep_the_refetch_delays_of_an_operation", () => {
    const delays = [0, 3000];
    const generated = makeGenerated({ operations: [makeOperation()] });

    const out = resolveConfig(generated, {
      operations: { "products.bulkArchive": { refetchAfter: delays } },
    });

    expect(out.operations[0]?.refetchAfter).toEqual(delays);
  });

  it("should_drop_operation_when_hidden", () => {
    const generated = makeGenerated({
      operations: [makeOperation(), makeOperation({ id: "me", resource: undefined })],
    });

    const out = resolveConfig(generated, {
      operations: { "products.bulkArchive": { hidden: true } },
    });

    expect(out.operations.map((o) => o.id)).toEqual(["me"]);
  });

  it("should_ignore_operation_override_when_id_is_stale", () => {
    const generated = makeGenerated({ operations: [makeOperation()] });

    const out = resolveConfig(generated, {
      operations: { gone: { hidden: true }, constructor: { label: "x" } },
    });

    expect(out.operations).toEqual([makeOperation()]);
  });

  it("should_drop_operations_when_their_resource_is_excluded", () => {
    const generated = makeGenerated({
      resources: [makeResource({ name: "products" }), makeResource({ name: "orders" })],
      operations: [makeOperation(), makeOperation({ id: "me", resource: undefined })],
    });

    const out = resolveConfig(generated, { exclude: ["products"] });

    expect(out.operations.map((o) => o.id)).toEqual(["me"]);
  });

  describe("relations", () => {
    const ordersRelation: RelationDef = {
      name: "orders",
      label: "Orders",
      resource: "orders",
      foreignKey: "customer_id",
      kind: "hasMany",
    };
    const reviewsRelation: RelationDef = {
      ...ordersRelation,
      name: "reviews",
      label: "Reviews",
      resource: "reviews",
    };

    function withRelations() {
      return makeGenerated({
        resources: [
          makeResource({ name: "customers", relations: [ordersRelation, reviewsRelation] }),
          makeResource({ name: "orders" }),
          makeResource({ name: "reviews" }),
        ],
      });
    }

    function relationsOf(config: ReturnType<typeof resolveConfig>) {
      return config.resources.find((r) => r.name === "customers")?.relations;
    }

    it("should_rename_relation_when_label_override_given", () => {
      const out = resolveConfig(withRelations(), {
        resources: { customers: { relations: { orders: { label: "Purchases" } } } },
      });

      expect(relationsOf(out)?.map((r) => r.label)).toEqual(["Purchases", "Reviews"]);
    });

    it("should_keep_an_empty_relation_shown_when_show_empty_is_set", () => {
      const out = resolveConfig(withRelations(), {
        resources: { customers: { relations: { orders: { showEmpty: true } } } },
      });

      expect(relationsOf(out)?.map((r) => r.showEmpty)).toEqual([true, undefined]);
    });

    it("should_page_a_related_list_and_word_its_list_link_when_set", () => {
      const pageSize = 10;
      const out = resolveConfig(withRelations(), {
        resources: {
          customers: { relations: { orders: { pageSize, moreLabel: "Open full list" } } },
        },
      });

      expect(relationsOf(out)?.[0]).toMatchObject({ pageSize, moreLabel: "Open full list" });
    });

    it("should_name_the_url_param_that_keeps_a_related_list_page", () => {
      const out = resolveConfig(withRelations(), {
        resources: { customers: { relations: { orders: { url: { page: "ordersPage" } } } } },
      });

      expect(relationsOf(out)?.map((r) => r.url)).toEqual([{ page: "ordersPage" }, undefined]);
    });

    it("should_give_a_related_list_its_own_empty_copy", () => {
      const empty = { title: "No orders yet", description: "Orders show here once placed." };
      const out = resolveConfig(withRelations(), {
        resources: { customers: { relations: { orders: { showEmpty: true, empty } } } },
      });

      expect(relationsOf(out)?.[0]?.empty).toEqual(empty);
    });

    it("should_keep_the_settings_of_a_relation_the_config_does_not_declare", () => {
      const out = resolveConfig(withRelations(), {
        resources: {
          customers: {
            relations: { notes_customer: { showEmpty: true, pageSize: 5, hidden: false } },
          },
        },
      });
      const customers = out.resources.find((r) => r.name === "customers");

      expect(customers?.relationSettings).toEqual({
        notes_customer: { showEmpty: true, pageSize: 5 },
      });
    });

    it("should_give_a_related_list_a_filter_bar_when_filters_is_set", () => {
      const out = resolveConfig(withRelations(), {
        resources: { customers: { relations: { orders: { filters: true } } } },
      });

      expect(relationsOf(out)?.map((r) => r.filters)).toEqual([true, undefined]);
    });

    it("should_remove_relation_when_hidden_override_given", () => {
      const out = resolveConfig(withRelations(), {
        resources: { customers: { relations: { reviews: { hidden: true } } } },
      });

      expect(relationsOf(out)?.map((r) => r.name)).toEqual(["orders"]);
    });

    it("should_ignore_override_when_relation_name_is_stale", () => {
      const out = resolveConfig(withRelations(), {
        resources: { customers: { relations: { invoices: { hidden: true, label: "Gone" } } } },
      });

      expect(relationsOf(out)).toEqual([ordersRelation, reviewsRelation]);
    });

    it("should_remove_relation_when_child_resource_is_excluded", () => {
      const out = resolveConfig(withRelations(), { exclude: ["reviews"] });

      expect(relationsOf(out)?.map((r) => r.name)).toEqual(["orders"]);
    });

    it("should_leave_relations_unset_when_resource_has_none", () => {
      const out = resolveConfig(setup(), {});

      expect(out.resources[0]).not.toHaveProperty("relations");
    });
  });
});

describe("resolveConfig input parsing", () => {
  it("should_throw_admin_error_with_path_when_generated_config_is_invalid", () => {
    const field = { ...makeField(), type: "bogus" };
    const generated = { ...makeGenerated(), resources: [{ ...makeResource(), fields: [field] }] };

    const act = () => resolveConfig(generated);

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/^Invalid admin\.generated config: resources\.0\.fields\.0\.type: /);
  });

  it("should_throw_admin_error_when_overrides_are_invalid", () => {
    const overrides = { exclued: ["audit_logs"] };

    const act = () => resolveConfig(setup(), overrides);

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/^Invalid admin config overrides: \(root\): .*exclued/);
  });

  it("should_default_operations_when_generated_config_omits_them", () => {
    const generated: Record<string, unknown> = { ...setup() };
    delete generated["operations"];

    const out = resolveConfig(generated);

    expect(out.operations).toEqual([]);
    expect(out.actions).toEqual([]);
  });

  it("should_resolve_lumen_fixture_when_given_introspected_spec", () => {
    const generated = introspectOpenApi(lumenStoreSpec, {
      specUrl: LUMEN_SPEC_URL,
      baseUrl: LUMEN_BASE_URL,
    });

    const out = resolveConfig(generated);
    const typed = (fields: readonly { name: string; type: string }[] | undefined) =>
      (fields ?? []).map(({ name, type }) => `${name}:${type}`);

    expect(out.resources.map((resource) => resource.name)).toEqual(
      generated.resources.map((resource) => resource.name),
    );
    expect(typed(out.resources.find((r) => r.name === "products")?.fields)).toContain(
      "image_url:image",
    );
    expect(typed(out.resources.find((r) => r.name === "customers")?.fields)).toContain(
      "email:email",
    );
    expect(typed(out.resources.find((r) => r.name === "orders")?.fields)).toEqual(
      expect.arrayContaining(["total:money", "refunded:money"]),
    );
    const refined = [
      "image_url",
      "email",
      "price",
      "revenue",
      "total",
      "refunded",
      "refunds",
      "lines",
      "images",
    ];
    const images = out.resources
      .find((r) => r.name === "products")
      ?.fields.find((field) => field.name === "images");
    expect(typed(images?.items?.fields)).toContain("url:image");
    const unrefined = (field: { name: string }) => !refined.includes(field.name);
    expect(
      out.resources.map((resource) => ({
        ...resource,
        fields: resource.fields.filter(unrefined),
      })),
    ).toEqual(
      generated.resources.map((resource) => ({
        ...resource,
        fields: resource.fields.filter(unrefined),
      })),
    );
    expect(out.operations).toEqual(generated.operations);
  });
});

describe("validateConfig", () => {
  it("should_report_issues_when_validate_config_is_called", () => {
    const resource = makeResource({
      fields: [makeField({ visibleWhen: { field: UNKNOWN_FIELD, op: "empty" } })],
    });

    const issues = validateConfig(makeCatalog([resource]));

    expect(issues).toEqual([
      {
        resource: resource.name,
        field: "title",
        path: `resources.${resource.name}.fields.title.visibleWhen`,
        code: "rule.unknownField",
        message: expect.stringContaining(UNKNOWN_FIELD),
      },
    ]);
  });
});
