import { describe, expect, it } from "vitest";
import { resolveConfig, validateConfig } from "../../src/index.js";
import { createRestAdapter, introspectOpenApi } from "../../src/openapi/index.js";
import { presets } from "../../src/openapi/presets.js";

const ENDPOINTS = {
  specUrl: "https://api.example.com/openapi.json",
  baseUrl: "https://api.example.com",
};
const SORT_PATTERN = "^-?(?:id|name)(?:,-?(?:id|name))*$";
const OPERATOR_MAPPING = {
  ...presets.laravel,
  filter: {
    param: "filter[{field}][{op}]",
    ops: { eq: "", in: "", gt: "gt" },
    opStyle: "param-template",
    arraySeparator: ",",
  },
};

const item = {
  type: "object",
  required: ["id"],
  properties: { id: { type: "integer" }, name: { type: "string" }, total: { type: "number" } },
};

function json(schema: unknown) {
  return { description: "OK", content: { "application/json": { schema } } };
}

function query(name: string, schema: unknown = { type: "string" }, extra: object = {}) {
  return { name, in: "query", schema, ...extra };
}

function specWith(parameters?: readonly unknown[], components: object = {}) {
  return {
    openapi: "3.1.0",
    paths: {
      "/things": {
        get: {
          ...(parameters !== undefined && { parameters }),
          responses: { "200": json({ type: "array", items: item }) },
        },
      },
      "/things/{id}": { get: { responses: { "200": json(item) } } },
    },
    components,
  };
}

function things(spec: unknown, mapping?: string | Record<string, unknown>) {
  const config = introspectOpenApi(spec, {
    ...ENDPOINTS,
    ...(mapping !== undefined && { mapping }),
  });
  const resource = config.resources.find((r) => r.name === "things");
  if (resource === undefined) throw new Error("missing resource things");
  return resource;
}

function fieldFlags(
  spec: unknown,
  key: "sortable" | "filterOps",
  mapping?: string | Record<string, unknown>,
) {
  return Object.fromEntries(things(spec, mapping).fields.map((f) => [f.name, f[key]]));
}

describe("list capabilities from openapi", () => {
  it("should_derive_sortable_fields_from_sort_pattern", () => {
    const spec = specWith([query("sort", { type: "string", pattern: SORT_PATTERN })]);

    expect(fieldFlags(spec, "sortable")).toEqual({ id: true, name: true, total: false });
  });

  it("should_derive_sortable_fields_from_sort_enum_without_desc_prefix", () => {
    const spec = specWith([query("sort", { type: "string", enum: ["total", "-total"] })]);

    expect(fieldFlags(spec, "sortable")).toEqual({ id: false, name: false, total: true });
  });

  it("should_derive_sortable_fields_from_item_enum_when_sort_is_an_array", () => {
    const schema = { type: "array", items: { type: "string", enum: ["-name"] } };
    const spec = specWith([query("sort", schema)]);

    expect(fieldFlags(spec, "sortable")).toEqual({ id: false, name: true, total: false });
  });

  it("should_prefer_vendor_extension_when_sort_param_declares_it", () => {
    const param = query(
      "sort",
      { type: "string", pattern: SORT_PATTERN },
      { "x-admigo-sortable": ["total"] },
    );
    const spec = specWith([param]);

    expect(fieldFlags(spec, "sortable")).toEqual({ id: false, name: false, total: true });
  });

  it("should_read_sort_param_when_it_is_a_component_ref", () => {
    const spec = specWith([{ $ref: "#/components/parameters/Sort" }], {
      parameters: { Sort: query("sort", { type: "string", pattern: SORT_PATTERN }) },
    });

    expect(fieldFlags(spec, "sortable")).toEqual({ id: true, name: true, total: false });
  });

  it("should_leave_sortability_unknown_when_pattern_is_unrecognised", () => {
    const spec = specWith([query("sort", { type: "string", pattern: "^[a-z_,-]+$" })]);

    expect(fieldFlags(spec, "sortable")).toEqual({
      id: undefined,
      name: undefined,
      total: undefined,
    });
  });

  it("should_leave_sortability_unknown_when_pattern_alternatives_differ", () => {
    const pattern = "^-?(?:id|name)(?:,-?(?:id|total))*$";
    const spec = specWith([query("sort", { type: "string", pattern })]);

    expect(fieldFlags(spec, "sortable")).toEqual({
      id: undefined,
      name: undefined,
      total: undefined,
    });
  });

  it("should_mark_fields_unsortable_when_list_operation_declares_no_sort_param", () => {
    const spec = specWith([query("page", { type: "integer" })]);

    expect(fieldFlags(spec, "sortable")).toEqual({ id: false, name: false, total: false });
  });

  it("should_leave_sortability_unknown_when_list_operation_declares_no_params", () => {
    expect(fieldFlags(specWith(), "sortable")).toEqual({
      id: undefined,
      name: undefined,
      total: undefined,
    });
  });

  it("should_leave_sortability_unknown_when_an_unmapped_sort_param_is_declared", () => {
    const spec = specWith([query("order")]);

    expect(fieldFlags(spec, "sortable")).toEqual({
      id: undefined,
      name: undefined,
      total: undefined,
    });
  });

  it("should_disable_search_when_list_operation_lacks_search_param", () => {
    const spec = specWith([query("sort", { type: "string", pattern: SORT_PATTERN })]);

    expect(things(spec, "laravel").search).toBe(false);
  });

  it("should_enable_search_when_list_operation_declares_search_param", () => {
    const spec = specWith([query("filter[search]")]);

    expect(things(spec, "laravel").search).toBe(true);
  });

  it("should_use_search_param_of_generic_mapping_when_no_mapping_given", () => {
    expect(things(specWith([query("q")])).search).toBe(true);
    expect(things(specWith([query("filter[search]")])).listing?.search).toBe("filter[search]");
    expect(things(specWith([query("sort")])).search).toBe(false);
  });

  it("should_leave_search_unknown_when_list_operation_declares_no_params", () => {
    expect(things(specWith(), "laravel").search).toBeUndefined();
  });

  it("should_read_exclusive_range_bounds_from_lt_and_gt_suffixes", () => {
    const plain = { ...presets.laravel, filter: { ...presets.laravel.filter, param: "{field}" } };
    const spec = specWith([
      query("total_gt", { type: "number" }),
      query("total_lt", { type: "number" }),
    ]);

    expect(fieldFlags(spec, "filterOps", plain)).toMatchObject({ total: ["lt", "gt"] });
    expect(things(spec, plain).fields.map((field) => field.name)).toEqual(["id", "name", "total"]);
  });

  it("should_derive_filter_ops_per_field_from_declared_filter_params", () => {
    const spec = specWith([query("filter[name]"), query("filter[total][gt]", { type: "number" })]);

    expect(fieldFlags(spec, "filterOps", OPERATOR_MAPPING)).toEqual({
      id: [],
      name: ["eq", "in"],
      total: ["gt"],
    });
  });

  it("should_offer_in_only_when_the_shared_param_schema_admits_a_list_of_values", () => {
    const spec = specWith([
      query("filter[id]"),
      query("filter[name]", { type: "string", enum: ["lamp", "desk"] }),
      query("filter[total]", { type: "number" }),
    ]);

    expect(fieldFlags(spec, "filterOps", "laravel")).toEqual({
      id: ["eq", "in"],
      name: ["eq"],
      total: ["eq"],
    });
  });

  it("should_offer_in_when_the_param_declares_an_array_of_enum_values", () => {
    const spec = specWith([
      query("filter[name]", { type: "array", items: { type: "string", enum: ["lamp"] } }),
    ]);

    expect(fieldFlags(spec, "filterOps", "laravel")).toMatchObject({ name: ["eq", "in"] });
  });

  it("should_take_enum_values_from_a_mapped_filter_param", () => {
    const spec = specWith([query("filter[name]", { type: "string", enum: ["lamp", "desk"] })]);

    expect(things(spec, "laravel").fields.find((field) => field.name === "name")).toMatchObject({
      type: "enum",
      enumValues: ["lamp", "desk"],
    });
  });

  it("should_take_enum_values_from_a_mapped_array_filter_param", () => {
    const spec = specWith([
      query("filter[name]", { type: "array", items: { type: "string", enum: ["lamp"] } }),
    ]);

    expect(things(spec, "laravel").fields.find((field) => field.name === "name")).toMatchObject({
      type: "enum",
      enumValues: ["lamp"],
    });
  });

  it("should_mark_fields_unfilterable_when_every_declared_param_pages_sorts_or_searches", () => {
    const spec = specWith([
      query("sort", { type: "string", pattern: SORT_PATTERN }),
      query("page", { type: "integer" }),
      query("filter[search]"),
    ]);

    expect(fieldFlags(spec, "filterOps", "laravel")).toEqual({ id: [], name: [], total: [] });
  });

  it("should_leave_filter_ops_unknown_when_list_operation_declares_no_params", () => {
    expect(fieldFlags(specWith(), "filterOps", "laravel")).toEqual({
      id: undefined,
      name: undefined,
      total: undefined,
    });
  });

  it("should_leave_filter_ops_unknown_when_a_declared_param_is_not_understood", () => {
    const spec = specWith([
      query("sort", { type: "string", pattern: SORT_PATTERN }),
      query("filter", { type: "object" }, { style: "deepObject" }),
    ]);

    expect(fieldFlags(spec, "filterOps", "laravel")).toEqual({
      id: undefined,
      name: undefined,
      total: undefined,
    });
  });
});

describe("list mapping diagnostics", () => {
  it("should_leave_plain_parameters_unset_when_no_field_or_mapping_explains_them", () => {
    const generated = introspectOpenApi(
      specWith([
        query("status"),
        query("brand_id"),
        query("min_price"),
        query("page", { type: "integer" }),
        query("per_page", { type: "integer" }),
        query("sort"),
        query("filter[search]"),
        query("filter[name]"),
      ]),
      ENDPOINTS,
    );
    const config = resolveConfig(generated);
    const adapter = createRestAdapter(config, { mapping: "laravel" });

    const issues = validateConfig(config, { adapter });

    expect(issues).toEqual([]);
    expect(config.resources[0]?.listing?.ignored).toEqual(["status", "brand_id", "min_price"]);
  });

  it.each([
    ["sortBy", "sortDirection"],
    ["order_by", "order_direction"],
  ])("should_map_split_sort_when_parameters_are_%s_and_%s", (fieldParam, directionParam) => {
    const config = resolveConfig(
      introspectOpenApi(
        specWith([
          query(fieldParam, { type: "string", enum: ["name"] }),
          query(directionParam, { type: "string", enum: ["asc", "desc"] }),
        ]),
        ENDPOINTS,
      ),
    );

    const issues = validateConfig(config, { adapter: createRestAdapter(config) });

    expect(issues).toEqual([]);
    expect(config.resources[0]?.listing?.sort).toEqual({
      param: fieldParam,
      directionParam,
    });
  });

  it("should_map_a_lone_sort_by_enum_as_a_one_direction_sort_when_no_direction_param", () => {
    const config = resolveConfig(
      introspectOpenApi(
        specWith([query("sort_by", { type: ["string", "null"], enum: ["name", "total"] })]),
        ENDPOINTS,
      ),
    );
    const [things] = config.resources;

    const issues = validateConfig(config, { adapter: createRestAdapter(config) });

    expect(issues).toEqual([]);
    expect(things?.listing?.sort).toEqual({ param: "sort_by" });
    expect(things?.listing?.ignored).toBeUndefined();
    expect(
      Object.fromEntries(
        (things?.fields ?? []).map((f) => [f.name, [f.sortable, f.sortDirection]]),
      ),
    ).toEqual({ id: [false, undefined], name: [true, "desc"], total: [true, "desc"] });
  });

  it("should_send_the_bare_key_when_a_one_direction_sort_param_sorts", async () => {
    const urls: string[] = [];
    const config = resolveConfig(
      introspectOpenApi(
        specWith([query("sort_by", { type: "string", enum: ["name", "total"] })]),
        ENDPOINTS,
      ),
    );
    const adapter = createRestAdapter(config, {
      mapping: "laravel",
      fetch: (input) => {
        urls.push(String(input));
        return Promise.resolve(Response.json([]));
      },
    });

    await adapter.list(config.resources[0]!, {
      filters: [],
      sort: [{ field: "total", dir: "desc" }],
      page: { kind: "offset", page: 1, perPage: 25 },
    });

    expect(new URL(urls[0]!).searchParams.get("sort_by")).toBe("total");
  });

  it.each([
    query("filter", { type: "object", additionalProperties: true }, { style: "deepObject" }),
    query("filter[name][matches]"),
    query("filter[name]", { type: "object", additionalProperties: true }),
  ])("should_report_filter_shape_when_mapping_cannot_encode_%s", (parameter) => {
    const config = resolveConfig(introspectOpenApi(specWith([parameter]), ENDPOINTS));
    const adapter = createRestAdapter(config, { mapping: "laravel" });

    const issues = validateConfig(config, { adapter });

    expect(issues.map((issue) => issue.code)).toEqual(["adapter.configuration"]);
    expect(issues[0]?.message).toContain(parameter.name);
    expect(issues[0]?.message).toContain("explains 0 of 1");
  });

  it("should_clear_mapping_diagnostics_when_resource_list_params_are_configured", () => {
    const generated = introspectOpenApi(specWith([query("filter[name][matches]")]), ENDPOINTS);
    const config = resolveConfig(generated);
    const adapter = createRestAdapter(config, {
      resources: { things: { listParams: () => ({ "filter[name][matches]": "desk" }) } },
    });

    expect(validateConfig(config, { adapter })).toEqual([]);
  });

  it("should_leave_config_neutral_when_introspection_finds_unmapped_parameters", () => {
    const generated = introspectOpenApi(specWith([query("filter[name][matches]")]), ENDPOINTS);

    expect(generated).not.toHaveProperty("issues");
    expect(validateConfig(resolveConfig(generated))).toEqual([]);
  });

  it("should_use_adapter_mapping_when_it_differs_from_introspection_mapping", () => {
    const config = resolveConfig(introspectOpenApi(specWith([query("filter[name]")]), ENDPOINTS));

    expect(validateConfig(config, { adapter: createRestAdapter(config) })).toEqual([
      expect.objectContaining({ code: "adapter.configuration" }),
    ]);
    expect(
      validateConfig(config, { adapter: createRestAdapter(config, { mapping: "laravel" }) }),
    ).toEqual([]);
  });

  it("should_ignore_transport_parameters_when_they_are_declared_on_list_operation", () => {
    const generated = introspectOpenApi(
      specWith([
        query("validate_only"),
        query("validation_fields"),
        { name: "tenant", in: "path", schema: { type: "string" } },
        { name: "X-Tenant", in: "header", schema: { type: "string" } },
        query("page", { type: "integer" }),
        query("per_page", { type: "integer" }),
        query("sort"),
        query("q"),
      ]),
      ENDPOINTS,
    );
    const config = resolveConfig(generated);
    const adapter = createRestAdapter(config, {
      validateOnly: {
        query: { validate_only: "yes" },
        fields: { param: "validation_fields" },
        confirm: { header: "X-Validated" },
      },
    });

    expect(validateConfig(config, { adapter })).toEqual([]);
  });

  it("should_report_object_parameters_and_leave_plain_ones_unset", () => {
    const config = resolveConfig(
      introspectOpenApi(
        specWith([
          query("include"),
          query("locale"),
          query("direction"),
          query("filter_mode"),
          query("metadata", { type: "object", additionalProperties: true }),
        ]),
        ENDPOINTS,
      ),
    );

    const issues = validateConfig(config, { adapter: createRestAdapter(config) });

    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("explains 4 of 5");
    expect(issues[0]?.message).toContain('Unexplained parameters: "metadata"');
    expect(config.resources[0]?.listing?.ignored).toEqual([
      "include",
      "locale",
      "direction",
      "filter_mode",
    ]);
  });

  it("should_accept_filter_search_and_cursor_parameters_when_mapping_explains_them", () => {
    const config = resolveConfig(
      introspectOpenApi(
        specWith([
          query("filter[name]"),
          query("filter[total][gt]"),
          query("filter[search]"),
          query("after"),
          query("first"),
        ]),
        ENDPOINTS,
      ),
    );
    const mapping = {
      ...OPERATOR_MAPPING,
      filter: { ...OPERATOR_MAPPING.filter, opStyle: "param-template" },
      page: { kind: "cursor", afterParam: "after", firstParam: "first" },
    } as const;

    expect(validateConfig(config, { adapter: createRestAdapter(config, { mapping }) })).toEqual([]);
  });

  it("should_drop_mapping_diagnostics_when_resource_is_excluded", () => {
    const generated = introspectOpenApi(specWith([query("filter")]), ENDPOINTS);
    const config = resolveConfig(generated, { exclude: ["things"] });

    expect(validateConfig(config, { adapter: createRestAdapter(config) })).toEqual([]);
  });
});

describe("sort parameter pairs", () => {
  it("should_map_a_sort_by_and_sort_direction_pair", () => {
    const spec = {
      openapi: "3.1.0",
      info: { title: "t", version: "1" },
      paths: {
        "/users": {
          get: {
            parameters: [
              {
                name: "sort_by",
                in: "query",
                schema: { type: "string", enum: ["name", "created_at"] },
              },
              {
                name: "sort_direction",
                in: "query",
                schema: { type: "string", enum: ["asc", "desc"] },
              },
            ],
            responses: {
              "200": {
                description: "ok",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        data: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              id: { type: "integer" },
                              name: { type: "string" },
                              email: { type: "string" },
                              created_at: { type: "string", format: "date-time" },
                            },
                          },
                        },
                        meta: { type: "object", properties: { total: { type: "integer" } } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    };

    const config = introspectOpenApi(spec, {
      baseUrl: "http://api.test",
      specUrl: "http://api.test/spec.json",
      mapping: "laravel",
    });
    const users = config.resources.find((resource) => resource.name === "users");

    expect(users?.listing?.sort).toEqual({ param: "sort_by", directionParam: "sort_direction" });
    expect(users?.fields.find((field) => field.name === "name")?.sortable).toBe(true);
    expect(users?.fields.find((field) => field.name === "email")?.sortable).toBe(false);
  });
});

describe("laravel bracket operators", () => {
  it("should_offer_range_and_any_of_filters_declared_with_bracket_operators", async () => {
    const { default: spec } = await import("../fixtures/lumen-store.openapi.json", {
      with: { type: "json" },
    });
    const generated = introspectOpenApi(spec, { ...ENDPOINTS, mapping: "laravel" });
    const field = (resource: string, name: string) =>
      generated.resources
        .find((candidate) => candidate.name === resource)
        ?.fields.find((candidate) => candidate.name === name);

    expect(field("orders", "refunded")?.filterOps).toContain("gt");
    expect(field("products", "tags")?.filterOps).toContain("hasAny");
    expect(field("products", "tags")?.filterParams?.hasAny).toBe("filter[tags][in]");
  });
});
