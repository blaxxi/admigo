import { describe, expect, it } from "vitest";
import { defineConfig } from "../../src/config/define.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { parseConfigOverrides, parseGeneratedConfig } from "../../src/config/parse.js";
import type { ConfigOverrides, GeneratedConfig, ManualResource } from "../../src/config/types.js";
import { AdminError } from "../../src/errors.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import type { SavedView } from "../../src/model/index.js";
import { validateConfig } from "../../src/config/validate/index.js";
import { createQuery } from "../../src/query/create.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";
import { makeCatalog, makeField, makeGenerated, makeResource } from "../factories.js";
import lumenSpec from "../fixtures/lumen.openapi.json" with { type: "json" };

const BASE = "https://api.test";
const SPEC_URL = `${BASE}/spec`;
const CUSTOM_KIND = "graphql";
const REST_CONFIG: GeneratedConfig = {
  version: 1,
  dataSource: { kind: "rest", baseUrl: BASE },
  resources: [],
  operations: [],
};
const MANUAL_ORDERS: ManualResource = {
  label: "Orders",
  path: "/orders",
  idField: "id",
  fields: [makeField({ name: "id", type: "integer", label: "ID", readOnly: true })],
  operations: { list: true, get: true, create: true, update: true, delete: true },
};

describe("rest data source", () => {
  it("should_parse_config_when_kind_is_rest_without_spec", () => {
    expect(parseGeneratedConfig(REST_CONFIG)).toEqual(REST_CONFIG);
  });

  it("should_reject_config_when_kind_is_rest_with_spec_url", () => {
    const input = { ...REST_CONFIG, dataSource: { kind: "rest", baseUrl: BASE, specUrl: "x" } };

    expect(() => resolveConfig(input)).toThrow(/specUrl/);
  });

  it("should_reject_config_when_kind_is_openapi_without_spec_url", () => {
    const input = { ...REST_CONFIG, dataSource: { kind: "openapi", baseUrl: BASE } };

    expect(() => resolveConfig(input)).toThrow(/dataSource\.specUrl/);
  });

  it("should_resolve_config_when_kind_is_custom", () => {
    const input = { ...REST_CONFIG, dataSource: { kind: CUSTOM_KIND, baseUrl: BASE } };

    const out = resolveConfig(input);

    expect(out.dataSource).toEqual({ kind: CUSTOM_KIND, baseUrl: BASE });
  });

  it("should_keep_spec_url_when_custom_kind_has_one", () => {
    const dataSource = { kind: CUSTOM_KIND, baseUrl: BASE, specUrl: SPEC_URL };

    const out = resolveConfig({ ...REST_CONFIG, dataSource });

    expect(out.dataSource).toEqual({ ...dataSource });
  });

  it("should_switch_to_custom_kind_when_override_names_it", () => {
    const overrides = defineConfig({ dataSource: { kind: CUSTOM_KIND } });

    const out = resolveConfig(REST_CONFIG, overrides);

    expect(out.dataSource.kind).toBe(CUSTOM_KIND);
  });

  it("should_reject_config_when_kind_is_empty", () => {
    const input = { ...REST_CONFIG, dataSource: { kind: "", baseUrl: BASE } };

    expect(() => resolveConfig(input)).toThrow(/dataSource\.kind/);
  });

  it("should_keep_openapi_config_parsing_when_introspected", () => {
    const generated = introspectOpenApi(lumenSpec, { specUrl: `${BASE}/spec`, baseUrl: BASE });

    expect(parseGeneratedConfig(generated)).toEqual(generated);
  });

  it("should_resolve_rest_config_when_no_overrides", () => {
    const out = resolveConfig(REST_CONFIG, {});

    expect(out.dataSource).toEqual({ kind: "rest", baseUrl: BASE });
  });

  it("should_override_base_url_when_kind_is_rest", () => {
    const out = resolveConfig(REST_CONFIG, { dataSource: { baseUrl: "http://localhost" } });

    expect(out.dataSource).toEqual({
      kind: "rest",
      baseUrl: "http://localhost",
    });
  });

  it("should_switch_to_openapi_when_override_gives_kind_and_spec_url", () => {
    const out = resolveConfig(REST_CONFIG, {
      dataSource: { kind: "openapi", specUrl: `${BASE}/spec` },
    });

    expect(out.dataSource).toMatchObject({ kind: "openapi", specUrl: `${BASE}/spec` });
  });

  it.each([{}, { kind: "rest" as const }])(
    "should_throw_when_spec_url_given_for_rest_kind_%j",
    (extra) => {
      const dataSource = { specUrl: `${BASE}/spec`, ...extra };

      expect(() => resolveConfig(REST_CONFIG, { dataSource })).toThrow(/rest.*specUrl/);
    },
  );

  it("should_throw_when_override_kind_is_openapi_without_spec_url", () => {
    expect(() => resolveConfig(REST_CONFIG, { dataSource: { kind: "openapi" } })).toThrow(
      AdminError,
    );
  });
});

describe("resource origin", () => {
  it("should_mark_resources_openapi_when_introspected", () => {
    const generated = introspectOpenApi(lumenSpec, { specUrl: `${BASE}/spec`, baseUrl: BASE });

    expect(generated.resources.length).toBeGreaterThan(0);
    expect(generated.resources.every((r) => r.origin === "openapi")).toBe(true);
  });

  it.each(["openapi", "code", "probe", "manual"] as const)(
    "should_parse_resource_when_origin_is_%s",
    (origin) => {
      const input = makeGenerated({ resources: [makeResource({ origin })] });

      expect(parseGeneratedConfig(input).resources[0]?.origin).toBe(origin);
    },
  );

  it("should_reject_resource_when_source_is_unknown", () => {
    const input = { ...makeGenerated(), resources: [{ ...makeResource(), source: "guess" }] };

    expect(() => resolveConfig(input)).toThrow(/source/);
  });

  it("should_keep_generated_source_when_override_applies", () => {
    const generated = makeGenerated({ resources: [makeResource({ origin: "code" })] });

    const out = resolveConfig(generated, { resources: { products: { label: "Catalog" } } });

    expect(out.resources[0]?.origin).toBe("code");
  });
});

function makeOrdersView(overrides: Partial<SavedView> = {}): SavedView {
  return {
    id: "all",
    resource: "orders",
    name: "All",
    scope: "global",
    query: createQuery(),
    ...overrides,
  };
}

describe("manual resources", () => {
  const overrides: ConfigOverrides = { resources: { orders: MANUAL_ORDERS } };

  it("should_add_resource_marked_manual_when_override_is_full_and_unknown", () => {
    const out = resolveConfig(REST_CONFIG, overrides);

    expect(out.resources).toEqual([{ ...MANUAL_ORDERS, name: "orders", origin: "manual" }]);
  });

  it("should_parse_overrides_when_resource_is_full", () => {
    expect(parseConfigOverrides(overrides)).toEqual(overrides);
  });

  it("should_still_parse_partial_override_when_resource_is_unknown", () => {
    const partial = { resources: { ghost: { label: "Ghost" } } };

    expect(parseConfigOverrides(partial)).toEqual(partial);
  });

  it("should_reject_overrides_when_full_resource_has_unknown_key", () => {
    const input = { resources: { orders: { ...MANUAL_ORDERS, colour: "red" } } };

    expect(() => resolveConfig(REST_CONFIG, input)).toThrow(/resources\.orders/);
  });

  it("should_reject_overrides_when_full_resource_lacks_operations_flag", () => {
    const incomplete = { label: "Orders", path: "/orders", idField: "id", fields: [] };

    expect(() => resolveConfig(REST_CONFIG, { resources: { orders: incomplete } })).toThrow(
      /resources\.orders\.operations/,
    );
  });

  it("should_ignore_partial_override_when_resource_is_unknown", () => {
    const out = resolveConfig(REST_CONFIG, { resources: { ghost: { label: "Ghost" } } });

    expect(out.resources).toEqual([]);
  });

  it("should_keep_generated_resource_when_manual_collides_without_exclude", () => {
    const generated = makeGenerated({ resources: [makeResource({ name: "orders" })] });

    const out = resolveConfig(generated, overrides);

    expect(out.resources).toEqual(generated.resources);
  });

  it("should_report_collision_when_manual_resource_is_also_generated", () => {
    const generated = makeGenerated({ resources: [makeResource({ name: "orders" })] });
    const config = resolveConfig(generated, overrides);

    const issues = validateConfig(config, { overrides });

    expect(issues).toEqual([
      {
        resource: "orders",
        field: "",
        path: "resources.orders",
        code: "override.duplicateResource",
        message:
          'Resource orders is declared manually and also generated. Add "orders" to exclude so the manual definition replaces the generated one.',
      },
    ]);
  });

  it("should_hide_fields_of_a_manual_resource_when_a_policy_lists_them", () => {
    const generated = makeGenerated({ resources: [] });
    const withPolicy = {
      resources: {
        orders: {
          ...MANUAL_ORDERS,
          fields: [makeField({ name: "id" }), makeField({ name: "secret" })],
          hiddenFields: ["secret"],
        },
      },
    };

    const config = resolveConfig(generated, withPolicy);

    expect(config.resources[0]?.fields.map((field) => field.name)).toEqual(["id"]);
  });

  it("should_replace_generated_resource_when_manual_is_declared_and_excluded", () => {
    const generated = makeGenerated({ resources: [makeResource({ name: "orders" })] });
    const withExclude = { ...overrides, exclude: ["orders"] };

    const config = resolveConfig(generated, withExclude);

    expect(config.resources).toEqual([{ ...MANUAL_ORDERS, name: "orders", origin: "manual" }]);
    expect(validateConfig(config, { overrides: withExclude })).toEqual([]);
  });

  it("should_add_manual_resource_when_name_is_excluded_without_generated_counterpart", () => {
    const withExclude = { ...overrides, exclude: ["orders"] };

    const config = resolveConfig(REST_CONFIG, withExclude);

    expect(config.resources).toEqual([{ ...MANUAL_ORDERS, name: "orders", origin: "manual" }]);
    expect(validateConfig(config, { overrides: withExclude })).toEqual([]);
  });

  it("should_not_report_unknown_override_when_name_is_excluded", () => {
    const issues = validateConfig(makeCatalog([]), {
      overrides: { resources: { ghost: { label: "Ghost" } }, exclude: ["ghost"] },
    });

    expect(issues).toEqual([]);
  });

  it("should_keep_views_on_resource_when_manual_has_views", () => {
    const views = [makeOrdersView()];

    const out = resolveConfig(REST_CONFIG, { resources: { orders: { ...MANUAL_ORDERS, views } } });

    expect(out.resources[0]?.views).toEqual(views);
  });

  it("should_put_override_views_on_generated_resource", () => {
    const generated = makeGenerated({ resources: [makeResource({ name: "orders" })] });
    const views = [makeOrdersView()];

    const out = resolveConfig(generated, { resources: { orders: { views } } });

    expect(out.resources[0]?.views).toEqual(views);
  });

  it("should_parse_generated_resource_when_it_declares_views", () => {
    const views = [makeOrdersView()];
    const input = makeGenerated({ resources: [makeResource({ name: "orders", views })] });

    expect(parseGeneratedConfig(input).resources[0]?.views).toEqual(views);
  });

  it("should_parse_manual_resource_when_it_declares_views", () => {
    const input = { resources: { orders: { ...MANUAL_ORDERS, views: [makeOrdersView()] } } };

    expect(parseConfigOverrides(input)).toEqual(input);
  });

  it("should_report_view_problems_when_manual_resource_has_bad_views", () => {
    const views = [makeOrdersView(), makeOrdersView({ resource: "other" })];
    const overridesWithViews = { orders: { ...MANUAL_ORDERS, views } };
    const config = resolveConfig(REST_CONFIG, { resources: overridesWithViews });

    const messages = validateConfig(config, { overrides: { resources: overridesWithViews } }).map(
      (i) => i.message,
    );

    expect(messages).toEqual([
      'Duplicate view id "all"',
      'View resource "other" does not match "orders"',
    ]);
  });

  it("should_name_path_when_full_resource_lacks_path", () => {
    const withoutPath = {
      label: "Orders",
      idField: "id",
      fields: [],
      operations: MANUAL_ORDERS.operations,
    };

    expect(() => resolveConfig(REST_CONFIG, { resources: { orders: withoutPath } })).toThrow(
      /resources\.orders\.path/,
    );
  });

  it("should_report_unknown_override_when_partial_override_has_no_resource", () => {
    const issues = validateConfig(makeCatalog([]), {
      overrides: { resources: { ghost: { label: "Ghost" } } },
    });

    expect(issues).toEqual([
      {
        resource: "ghost",
        field: "",
        path: "resources.ghost",
        code: "override.unknownResource",
        message: 'Unknown resource override "ghost"',
      },
    ]);
  });

  it("should_not_report_unknown_override_when_manual_resource_resolved", () => {
    const config = resolveConfig(REST_CONFIG, overrides);

    expect(validateConfig(config, { overrides })).toEqual([]);
  });

  it("should_list_orders_through_adapter_when_resource_is_manual", async () => {
    const config = resolveConfig(REST_CONFIG, overrides);
    const fake = fakeFetch({
      [`GET ${BASE}/orders?page=1&per_page=25`]: () =>
        jsonResponse({ data: [{ id: 1 }], meta: { total: 1 } }),
    });
    const adapter = createRestAdapter(config, { fetch: fake.fetch });

    const result = await adapter.list(config.resources[0]!, createQuery());

    expect(result.items).toEqual([{ id: 1 }]);
  });
});
