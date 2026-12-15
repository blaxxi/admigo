import { describe, expect, expectTypeOf, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { buildSearchParams, parseListResponse, resolveMapping } from "../../src/openapi/mapping.js";
import { presets } from "../../src/openapi/presets.js";
import { type RestQueryMapping } from "../../src/openapi/index.js";
import type { Query } from "../../src/model/index.js";
import { makeField } from "../factories.js";

function makeQuery(overrides: Partial<Query> = {}): Query {
  return {
    filters: [],
    sort: [],
    page: { kind: "offset", page: 1, perPage: 25 },
    ...overrides,
  };
}

function makeMapping(filter: Partial<RestQueryMapping["filter"]>): RestQueryMapping {
  return { ...presets.generic, filter: { ...presets.generic.filter, ...filter } };
}

describe("buildSearchParams", () => {
  it("should_build_laravel_params_when_filter_sort_page_given", () => {
    const query = makeQuery({
      filters: [{ field: "status", op: "eq", value: "active" }],
      sort: [
        { field: "price", dir: "desc" },
        { field: "name", dir: "asc" },
      ],
      page: { kind: "offset", page: 2, perPage: 50 },
    });

    const params = buildSearchParams(query, presets.laravel);

    expect(params.toString()).toBe(
      "filter%5Bstatus%5D=active&sort=-price%2Cname&page=2&per_page=50",
    );
  });

  it("should_send_choice_filters_as_a_list_of_objects_when_the_api_takes_one", () => {
    const query = makeQuery({
      filters: [
        { field: "status", op: "in", value: ["complete", "rendering"] },
        { field: "locale", op: "notIn", value: ["en"] },
        { field: "product", op: "eq", value: "shelf" },
      ],
    });
    const mapping: RestQueryMapping = {
      ...presets.laravel,
      filterList: {
        param: "filters",
        field: "field",
        values: "values",
        exclude: "exclude",
        fields: ["status", "locale"],
      },
    };

    const params = buildSearchParams(query, mapping);

    expect([...params.entries()].slice(0, 7)).toEqual([
      ["filters[0][field]", "status"],
      ["filters[0][values][0]", "complete"],
      ["filters[0][values][1]", "rendering"],
      ["filters[0][exclude]", "0"],
      ["filters[1][field]", "locale"],
      ["filters[1][values][0]", "en"],
      ["filters[1][exclude]", "1"],
    ]);
    expect(params.get("filter[product]")).toBe("shelf");
  });

  it("should_join_array_when_in_filter_given", () => {
    const query = makeQuery({
      filters: [{ field: "status", op: "in", value: ["draft", "active"] }],
    });

    const params = buildSearchParams(query, presets.generic);

    expect(params.get("status_in")).toBe("draft,active");
  });

  it("should_encode_reserved_characters_when_value_has_them", () => {
    const value = "A&B = ü";
    const query = makeQuery({ filters: [{ field: "name", op: "eq", value }] });

    const params = buildSearchParams(query, presets.generic);

    expect(new URLSearchParams(params.toString()).get("name")).toBe(value);
  });

  it("should_throw_when_operator_unsupported", () => {
    const query = makeQuery({ filters: [{ field: "price", op: "gt", value: 5 }] });

    expect(() => buildSearchParams(query, presets.laravel)).toThrow(AdminError);
    expect(() => buildSearchParams(query, presets.laravel)).toThrow(/gt/);
  });

  it("should_build_cursor_params_when_cursor_page_given", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      page: { kind: "cursor", afterParam: "after", firstParam: "first" },
    };
    const query = makeQuery({ page: { kind: "cursor", first: 20, after: "abc" } });

    const params = buildSearchParams(query, mapping);

    expect(params.toString()).toBe("after=abc&first=20");
  });

  it("should_omit_after_param_when_cursor_has_no_after", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      page: { kind: "cursor", afterParam: "after", firstParam: "first" },
    };
    const query = makeQuery({ page: { kind: "cursor", first: 20 } });

    expect(buildSearchParams(query, mapping).toString()).toBe("first=20");
  });

  it("should_append_op_token_to_name_when_style_is_suffix", () => {
    const query = makeQuery({ filters: [{ field: "price", op: "gte", value: 5 }] });

    const params = buildSearchParams(query, presets.generic);

    expect(params.toString()).toBe("price_gte=5&page=1&per_page=25");
  });

  it("should_prepend_op_token_to_value_when_style_is_value_prefix", () => {
    const mapping = makeMapping({ opStyle: "value-prefix", ops: { gt: "gt.", eq: "" } });
    const query = makeQuery({
      filters: [
        { field: "price", op: "gt", value: 5 },
        { field: "name", op: "eq", value: "x" },
      ],
    });

    const params = buildSearchParams(query, mapping);

    expect(params.getAll("price")).toEqual(["gt.5"]);
    expect(params.get("name")).toBe("x");
  });

  it("should_fill_op_placeholder_when_style_is_param_template", () => {
    const mapping = makeMapping({
      param: "filter[{field}][{op}]",
      opStyle: "param-template",
      ops: { gt: "gt", eq: "" },
    });
    const query = makeQuery({
      filters: [
        { field: "price", op: "gt", value: 5 },
        { field: "status", op: "eq", value: "a" },
      ],
    });

    const params = buildSearchParams(query, mapping);

    expect(params.get("filter[price][gt]")).toBe("5");
    expect(params.get("filter[status]")).toBe("a");
  });

  it("should_encode_boolean_with_token_when_is_null_given", () => {
    const mapping = makeMapping({ ops: { isNull: "_null" } });
    const query = makeQuery({
      filters: [
        { field: "deletedAt", op: "isNull", value: true },
        { field: "email", op: "isNull", value: false },
      ],
    });

    const params = buildSearchParams(query, mapping);

    expect(params.get("deletedAt_null")).toBe("true");
    expect(params.get("email_null")).toBe("false");
  });

  it("should_throw_when_is_null_unsupported", () => {
    const query = makeQuery({ filters: [{ field: "a", op: "isNull", value: true }] });

    expect(() => buildSearchParams(query, presets.generic)).toThrow(/isNull/);
  });

  it("should_serialize_date_as_iso_when_value_is_date", () => {
    const date = new Date("2026-01-02T03:04:05.000Z");
    const query = makeQuery({ filters: [{ field: "at", op: "eq", value: date }] });

    expect(buildSearchParams(query, presets.generic).get("at")).toBe(date.toISOString());
  });

  it("should_throw_admin_error_when_filter_date_is_invalid", () => {
    const query = makeQuery({ filters: [{ field: "at", op: "eq", value: new Date(Number.NaN) }] });

    const act = () => buildSearchParams(query, presets.generic);

    expect(act).toThrow(AdminError);
    expect(act).toThrow("Filter value must be a valid date");
  });

  it("should_send_a_sort_field_and_direction_pair_when_the_api_takes_two_params", () => {
    const mapping: RestQueryMapping = {
      ...presets.laravel,
      sort: { ...presets.laravel.sort, param: "sort_by", directionParam: "sort_direction" },
    };
    const query = makeQuery({ sort: [{ field: "created_at", dir: "desc" }] });

    const params = buildSearchParams(query, mapping, [
      {
        name: "created_at",
        type: "datetime",
        label: "Created",
        nullable: false,
        readOnly: true,
        required: false,
        sortKey: "created",
      },
    ]);

    expect(params.get("sort_by")).toBe("created");
    expect(params.get("sort_direction")).toBe("desc");
  });

  it("should_add_search_param_between_filters_and_sort_when_search_given", () => {
    const query = makeQuery({
      search: "shoe",
      filters: [{ field: "a", op: "eq", value: 1 }],
      sort: [{ field: "n", dir: "asc" }],
    });

    const params = buildSearchParams(query, presets.generic);

    expect(params.toString()).toBe("a=1&q=shoe&sort=n&page=1&per_page=25");
  });

  it("should_omit_search_and_sort_when_none_given", () => {
    const params = buildSearchParams(makeQuery(), presets.generic);

    expect(params.toString()).toBe("page=1&per_page=25");
  });

  it("should_use_bracketed_page_params_when_mapping_declares_them", () => {
    const params = buildSearchParams(makeQuery(), {
      ...presets.laravel,
      search: undefined,
      page: { kind: "offset", pageParam: "page[number]", perPageParam: "page[size]" },
    });

    expect(params.toString()).toBe("page%5Bnumber%5D=1&page%5Bsize%5D=25");
  });
});

describe("buildSearchParams declared array params", () => {
  const fields = [makeField({ name: "ids", filterParams: { in: "ids" } })];
  const query = makeQuery({ filters: [{ field: "ids", op: "in", value: [1, 2] }] });

  it.each([
    ["brackets", "ids%5B%5D=1&ids%5B%5D=2"],
    ["repeat", "ids=1&ids=2"],
    ["join", "ids=1%2C2"],
  ] as const)("should_send_an_in_filter_as_%s_when_the_mapping_says_so", (arrayParams, sent) => {
    const params = buildSearchParams(query, makeMapping({ arrayParams }), fields);

    expect(params.toString()).toBe(`${sent}&page=1&per_page=25`);
  });

  it("should_repeat_a_bracketed_param_name_when_the_mapping_brackets", () => {
    const bracketed = [makeField({ name: "ids", filterParams: { in: "ids[]" } })];

    const params = buildSearchParams(query, makeMapping({ arrayParams: "brackets" }), bracketed);

    expect(params.toString()).toBe("ids%5B%5D=1&ids%5B%5D=2&page=1&per_page=25");
  });
});

describe("buildSearchParams operator keyed params", () => {
  it("should_join_the_values_of_an_operator_keyed_param_when_the_mapping_brackets", () => {
    const tags = [
      makeField({ name: "tags", type: "list", filterParams: { hasAny: "filter[tags][in]" } }),
    ];
    const query = makeQuery({ filters: [{ field: "tags", op: "hasAny", value: [7, 9] }] });

    const params = buildSearchParams(query, makeMapping({ arrayParams: "brackets" }), tags);

    expect(params.get("filter[tags][in]")).toBe("7,9");
  });
});

describe("buildSearchParams hardening", () => {
  it("should_throw_when_is_null_value_not_boolean", () => {
    const mapping = makeMapping({ ops: { isNull: "_null" } });
    const query = makeQuery({ filters: [{ field: "a", op: "isNull", value: "yes" }] });

    expect(() => buildSearchParams(query, mapping)).toThrow(AdminError);
  });

  it("should_throw_when_page_kind_mismatches_mapping", () => {
    const query = makeQuery({ page: { kind: "cursor", first: 5 } });

    expect(() => buildSearchParams(query, presets.generic)).toThrow(AdminError);
  });

  it("should_omit_search_when_search_is_empty_string", () => {
    const params = buildSearchParams(makeQuery({ search: "" }), presets.generic);

    expect(params.has("q")).toBe(false);
  });

  it("should_throw_when_search_given_but_mapping_has_no_search", () => {
    const query = makeQuery({ search: "shoe" });

    expect(() =>
      buildSearchParams(query, {
        ...presets.laravel,
        search: undefined,
        page: { kind: "offset", pageParam: "page[number]", perPageParam: "page[size]" },
      }),
    ).toThrow("Search is not supported by this API");
  });

  it("should_keep_dollar_sequences_literal_when_field_has_them", () => {
    const field = "a$&b$'c";
    const query = makeQuery({ filters: [{ field, op: "eq", value: 1 }] });

    expect(buildSearchParams(query, presets.generic).get(field)).toBe("1");
  });

  it("should_keep_dollar_sequences_literal_when_token_has_them", () => {
    const mapping = makeMapping({
      param: "f[{field}][{op}]",
      opStyle: "param-template",
      ops: { gt: "$&" },
    });
    const query = makeQuery({ filters: [{ field: "x", op: "gt", value: 1 }] });

    expect(buildSearchParams(query, mapping).get("f[x][$&]")).toBe("1");
  });

  it("should_throw_when_filter_value_is_plain_object", () => {
    const query = makeQuery({ filters: [{ field: "a", op: "eq", value: { nested: 1 } }] });

    const act = () => buildSearchParams(query, presets.generic);

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/plain object/);
  });

  it("should_throw_when_in_filter_array_contains_plain_object", () => {
    const query = makeQuery({ filters: [{ field: "a", op: "in", value: [1, { x: 2 }] }] });

    expect(() => buildSearchParams(query, presets.generic)).toThrow(/plain object/);
  });

  it.each(["lt", "lte", "gt", "gte", "contains", "startsWith"] as const)(
    "should_point_to_is_null_when_%s_value_is_null",
    (op) => {
      const mapping = makeMapping({ ops: { [op]: `_${op}` } });
      const query = makeQuery({ filters: [{ field: "a", op, value: null }] });

      const act = () => buildSearchParams(query, mapping);

      expect(act).toThrow(AdminError);
      expect(act).toThrow(/isNull/);
    },
  );

  it("should_point_to_is_null_when_in_array_contains_null", () => {
    const query = makeQuery({ filters: [{ field: "a", op: "in", value: [1, null] }] });

    const act = () => buildSearchParams(query, presets.generic);

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/isNull/);
  });

  it.each(["eq", "neq"] as const)("should_point_to_is_null_when_%s_value_is_null", (op) => {
    const query = makeQuery({ filters: [{ field: "a", op, value: null }] });

    const act = () => buildSearchParams(query, presets.generic);

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/isNull/);
  });
});

describe("presets immutability", () => {
  it("should_throw_and_keep_preset_when_resolved_mapping_mutated", () => {
    const resolved = resolveMapping("laravel");

    expect(() => {
      (resolved.filter.ops as Record<string, string>)["gt"] = "_gt";
    }).toThrow(TypeError);
    expect(() => {
      (resolved.sort as { param: string }).param = "x";
    }).toThrow(TypeError);
    expect(presets.laravel.filter.ops).toEqual({ eq: "", in: "", hasAny: "" });
    expect(presets.laravel.sort.param).toBe("sort");
  });

  it("should_type_presets_as_deep_readonly_when_imported", () => {
    expectTypeOf(presets.generic.sort).toEqualTypeOf<{
      readonly param: string;
      readonly descPrefix: string;
      readonly separator: string;
      readonly directionParam?: string;
    }>();
  });
});

describe("resolveMapping", () => {
  it("should_return_preset_when_name_known", () => {
    expect(resolveMapping("laravel")).toBe(presets.laravel);
  });

  it("should_throw_when_preset_unknown", () => {
    expect(() => resolveMapping("odata")).toThrow(AdminError);
  });

  it("should_throw_when_preset_name_is_prototype_key", () => {
    expect(() => resolveMapping("constructor")).toThrow(AdminError);
  });

  it("should_return_mapping_when_object_valid", () => {
    expect(resolveMapping({ ...presets.generic })).toEqual(presets.generic);
  });

  it("should_throw_when_object_invalid", () => {
    expect(() => resolveMapping({ filter: {} })).toThrow(AdminError);
  });

  it("should_throw_when_object_has_misspelled_key", () => {
    const invalid = { ...presets.generic, serach: { param: "q" } };

    const act = () => resolveMapping(invalid);

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/serach/);
  });

  it("should_throw_when_nested_object_has_misspelled_key", () => {
    const invalid = { ...presets.generic, sort: { ...presets.generic.sort, descPrefx: "-" } };

    expect(() => resolveMapping(invalid)).toThrow(/descPrefx/);
  });

  it("should_throw_when_param_template_has_bare_op_and_empty_token", () => {
    const invalid = {
      ...presets.generic,
      filter: {
        param: "filter[{field}]{op}",
        ops: { eq: "", gt: "[gt]" },
        opStyle: "param-template",
        arraySeparator: ",",
      },
    };

    const act = () => resolveMapping(invalid);

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/\[\{op\}\]/);
  });

  it("should_accept_param_template_when_bare_op_has_no_empty_token", () => {
    const valid = {
      ...presets.generic,
      filter: {
        param: "{field}__{op}",
        ops: { gt: "gt" },
        opStyle: "param-template",
        arraySeparator: ",",
      },
    };

    expect(resolveMapping(valid).filter.param).toBe("{field}__{op}");
  });

  it.each([
    ["itemsPath", "data["],
    ["itemsPath", "data[x]"],
    ["totalPath", "meta[0]x"],
    ["nextCursorPath", "meta[0"],
  ])("should_throw_when_response_%s_is_malformed (%s)", (key, path) => {
    const invalid = { ...presets.generic, response: { itemsPath: "data", [key]: path } };

    expect(() => resolveMapping(invalid)).toThrow(AdminError);
    expect(() => resolveMapping(invalid)).toThrow(new RegExp(`response\\.${key}`));
  });

  it("should_send_bracketed_operators_when_laravel_preset_is_extended", () => {
    const mapping: RestQueryMapping = {
      ...presets.laravel,
      filter: {
        ...presets.laravel.filter,
        ops: { eq: "", in: "", gt: "gt" },
        opStyle: "param-template",
        param: "filter[{field}][{op}]",
      },
    };
    const query = makeQuery({
      filters: [
        { field: "status", op: "eq", value: "paid" },
        { field: "refunded", op: "gt", value: 0 },
      ],
    });

    const params = buildSearchParams(query, resolveMapping(mapping));

    expect(params.get("filter[status]")).toBe("paid");
    expect(params.get("filter[refunded][gt]")).toBe("0");
  });

  it("should_throw_when_param_template_lacks_op_placeholder", () => {
    const invalid = {
      ...presets.generic,
      filter: { ...presets.generic.filter, opStyle: "param-template" },
    };

    expect(() => resolveMapping(invalid)).toThrow(AdminError);
  });
});

describe("parseListResponse", () => {
  it("should_parse_total_when_nested_total_path", () => {
    const body = { data: [{ id: 1 }], meta: { total: 41 } };

    expect(parseListResponse(body, presets.laravel)).toEqual({ items: [{ id: 1 }], total: 41 });
  });

  it("should_return_empty_list_when_data_is_empty", () => {
    const body = { data: [], meta: { total: 0 } };

    expect(parseListResponse(body, presets.laravel)).toEqual({ items: [], total: 0 });
  });

  it("should_throw_when_items_path_missing", () => {
    expect(() => parseListResponse({ rows: [] }, presets.laravel)).toThrow(AdminError);
  });

  it("should_throw_when_body_not_object", () => {
    expect(() => parseListResponse("nope", presets.laravel)).toThrow(AdminError);
  });

  it("should_omit_total_when_total_not_finite_number", () => {
    const body = { data: [], meta: { total: "41" } };

    expect(parseListResponse(body, presets.laravel)).toEqual({ items: [] });
  });

  it("should_read_items_from_body_when_items_path_is_nested", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      response: { itemsPath: "result.rows" },
    };

    expect(parseListResponse({ result: { rows: [{ id: 2 }] } }, mapping)).toEqual({
      items: [{ id: 2 }],
    });
  });

  it("should_ignore_next_cursor_when_empty_string", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      response: { itemsPath: "data", nextCursorPath: "next" },
    };

    expect(parseListResponse({ data: [], next: "" }, mapping)).toEqual({ items: [] });
  });

  it("should_read_next_cursor_when_path_given", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      response: { itemsPath: "data", nextCursorPath: "page.next" },
    };

    const result = parseListResponse({ data: [], page: { next: "c2" } }, mapping);

    expect(result.nextCursor).toBe("c2");
  });

  it("should_read_items_through_array_when_path_has_index_segment", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      response: { itemsPath: "pages.0.rows" },
    };

    expect(parseListResponse({ pages: [{ rows: [{ id: 3 }] }] }, mapping)).toEqual({
      items: [{ id: 3 }],
    });
  });

  it("should_omit_total_when_path_crosses_null", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      response: { itemsPath: "data", totalPath: "meta.page.total" },
    };

    expect(parseListResponse({ data: [], meta: { page: null } }, mapping)).toEqual({ items: [] });
  });

  it("should_ignore_prototype_key_when_path_names_proto", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      response: { itemsPath: "__proto__.data" },
    };

    expect(() => parseListResponse({ data: [] }, mapping)).toThrow(AdminError);
  });

  it("should_throw_admin_error_when_unparsed_mapping_has_malformed_path", () => {
    const mapping: RestQueryMapping = { ...presets.generic, response: { itemsPath: "data[" } };

    expect(() => parseListResponse({ data: [] }, mapping)).toThrow(AdminError);
  });

  it("should_omit_total_when_path_reaches_inherited_method", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      response: { itemsPath: "data", totalPath: "data.toString" },
    };

    expect(parseListResponse({ data: [] }, mapping)).toEqual({ items: [] });
  });

  it("should_omit_total_when_path_names_constructor_key", () => {
    const mapping: RestQueryMapping = {
      ...presets.generic,
      response: { itemsPath: "data", totalPath: "constructor.length" },
    };

    expect(parseListResponse({ data: [] }, mapping)).toEqual({ items: [] });
  });
});
