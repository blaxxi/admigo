import { describe, expect, it } from "vitest";
import { createQuery } from "../../src/query/create.js";
import { parseQuery, serializeQuery } from "../../src/query/url.js";
import type { Query } from "../../src/model/index.js";
import { AdminError } from "../../src/errors.js";
import { makeField, makeResource } from "../factories.js";

const resource = makeResource({
  fields: [
    makeField({ name: "id", type: "integer" }),
    makeField({ name: "title", type: "string" }),
    makeField({ name: "price", type: "money" }),
    makeField({ name: "weight", type: "number", nullable: true }),
    makeField({ name: "active", type: "boolean" }),
    makeField({ name: "createdAt", type: "datetime" }),
    makeField({ name: "releasedOn", type: "date" }),
    makeField({ name: "status", type: "enum", enumValues: ["draft", "live"] }),
    makeField({ name: "tier", type: "enum", enumValues: [1, 2, 3] }),
    makeField({ name: "categoryId", type: "relation" }),
    makeField({ name: "meta", type: "json" }),
    makeField({ name: "photo", type: "image", nullable: true }),
    makeField({ name: "address.city", type: "string" }),
  ],
});

const DEFAULT_QUERY = createQuery();
const CREATED_AT = "2026-01-15T10:30:00.000Z";
const RELEASED_ON = "2026-02-01";

const representativeQueries: readonly (readonly [string, Query])[] = [
  ["empty query", DEFAULT_QUERY],
  [
    "string and number filters",
    createQuery({
      filters: [
        { field: "title", op: "contains", value: "desk lamp" },
        { field: "price", op: "gte", value: 12.5 },
        { field: "price", op: "lt", value: 99 },
      ],
    }),
  ],
  [
    "numeric-looking string on a string field",
    createQuery({ filters: [{ field: "title", op: "eq", value: "42" }] }),
  ],
  [
    "boolean and isNull filters",
    createQuery({
      filters: [
        { field: "active", op: "eq", value: false },
        { field: "weight", op: "isNull", value: true },
      ],
    }),
  ],
  [
    "date, datetime and enum filters",
    createQuery({
      filters: [
        { field: "createdAt", op: "gt", value: CREATED_AT },
        { field: "releasedOn", op: "lte", value: RELEASED_ON },
        { field: "status", op: "neq", value: "draft" },
        { field: "tier", op: "eq", value: 2 },
      ],
    }),
  ],
  [
    "in filters with repeated values",
    createQuery({
      filters: [
        { field: "status", op: "in", value: ["draft", "live"] },
        { field: "id", op: "in", value: [1, 2, 3] },
        { field: "categoryId", op: "in", value: [7, 9] },
      ],
    }),
  ],
  [
    "reserved characters in values",
    createQuery({
      filters: [{ field: "title", op: "contains", value: "a&b=c d+e%f,g" }],
      search: "tom & jerry=?",
    }),
  ],
  [
    "dotted field name",
    createQuery({ filters: [{ field: "address.city", op: "eq", value: "Oslo" }] }),
  ],
  [
    "sort and search",
    createQuery({
      sort: [
        { field: "price", dir: "desc" },
        { field: "title", dir: "asc" },
      ],
      search: "lamp",
    }),
  ],
  [
    "accents and emoji",
    createQuery({
      filters: [{ field: "title", op: "contains", value: "Crème brûlée 🍮" }],
      search: "naïve café ☕",
      page: { kind: "cursor", first: 10, after: "curseur-é-🚀" },
    }),
  ],
  ["empty in list", createQuery({ filters: [{ field: "id", op: "in", value: [] }] })],
  ["offset paging", createQuery({ page: { kind: "offset", page: 3, perPage: 50 } })],
  ["offset page only", createQuery({ page: { kind: "offset", page: 2, perPage: 25 } })],
  ["cursor paging", createQuery({ page: { kind: "cursor", first: 10, after: "abc=" } })],
  ["cursor without after", createQuery({ page: { kind: "cursor", first: 25 } })],
];

describe("serializeQuery", () => {
  it("should_return_no_params_when_query_equals_defaults", () => {
    const params = serializeQuery(createQuery());

    expect(params.toString()).toBe("");
  });

  it("should_write_filters_then_search_then_sort_then_paging_in_stable_order", () => {
    const query = createQuery({
      filters: [
        { field: "price", op: "gte", value: 10 },
        { field: "title", op: "contains", value: "lamp" },
      ],
      sort: [
        { field: "price", dir: "desc" },
        { field: "title", dir: "asc" },
      ],
      search: "desk",
      page: { kind: "offset", page: 2, perPage: 50 },
    });

    const params = serializeQuery(query);

    expect([...params]).toEqual([
      ["f.price.gte", "10"],
      ["f.title.contains", "lamp"],
      ["q", "desk"],
      ["s", "-price,title"],
      ["p", "2"],
      ["pp", "50"],
    ]);
  });

  it("should_write_in_values_as_repeated_params_when_filter_op_is_in", () => {
    const query = createQuery({
      filters: [{ field: "status", op: "in", value: ["draft", "live"] }],
    });

    const params = serializeQuery(query);

    expect(params.getAll("f.status.in")).toEqual(["draft", "live"]);
  });

  it("should_read_back_excluded_values_from_repeated_params", () => {
    const query = createQuery({
      filters: [{ field: "status", op: "notIn", value: ["draft", "live"] }],
    });

    const params = serializeQuery(query);

    expect(params.getAll("f.status.notIn")).toEqual(["draft", "live"]);
    expect(parseQuery(params, resource).query.filters).toEqual(query.filters);
  });

  it("should_omit_paging_that_matches_defaults_when_only_per_page_differs", () => {
    const query = createQuery({ page: { kind: "offset", page: 1, perPage: 100 } });

    const params = serializeQuery(query);

    expect([...params]).toEqual([["pp", "100"]]);
  });

  it("should_omit_parts_equal_to_custom_defaults_when_defaults_given", () => {
    const defaults = createQuery({
      sort: [{ field: "title", dir: "asc" }],
      filters: [{ field: "active", op: "eq", value: true }],
    });
    const query = createQuery({
      sort: [{ field: "title", dir: "asc" }],
      filters: [{ field: "active", op: "eq", value: true }],
      search: "lamp",
    });

    const params = serializeQuery(query, { defaults });

    expect([...params]).toEqual([["q", "lamp"]]);
  });

  it("should_write_empty_sort_when_defaults_sort_but_query_does_not", () => {
    const defaults = createQuery({ sort: [{ field: "title", dir: "asc" }] });

    const params = serializeQuery(createQuery(), { defaults });

    expect([...params]).toEqual([["s", ""]]);
  });

  it("should_write_cursor_params_when_defaults_use_offset_paging", () => {
    const query = createQuery({ page: { kind: "cursor", first: 25, after: "x" } });

    const params = serializeQuery(query);

    expect([...params]).toEqual([
      ["first", "25"],
      ["after", "x"],
    ]);
  });
});

describe("serializeQuery rejections", () => {
  it.each(["eq", "neq", "lt", "contains"] as const)(
    "should_throw_admin_error_pointing_to_is_null_when_value_null_for_%s",
    (op) => {
      const query = createQuery({ filters: [{ field: "weight", op, value: null }] });

      expect(() => serializeQuery(query)).toThrow(AdminError);
      expect(() => serializeQuery(query)).toThrow(/isNull/);
    },
  );

  it("should_throw_admin_error_when_in_list_contains_null", () => {
    const query = createQuery({ filters: [{ field: "id", op: "in", value: [1, null] }] });

    expect(() => serializeQuery(query)).toThrow(AdminError);
  });

  it("should_throw_admin_error_when_value_is_bigint", () => {
    const query = createQuery({ filters: [{ field: "id", op: "eq", value: 10n }] });

    expect(() => serializeQuery(query)).toThrow(AdminError);
  });

  it("should_throw_admin_error_when_value_is_not_finite", () => {
    const query = createQuery({ filters: [{ field: "price", op: "gt", value: Infinity }] });

    expect(() => serializeQuery(query)).toThrow(AdminError);
  });
});

describe("unicode and filter clearing", () => {
  it("should_produce_exact_percent_encoding_when_values_are_unicode", () => {
    const query = createQuery({
      filters: [{ field: "title", op: "contains", value: "café 🍮" }],
      search: "é",
    });

    expect(serializeQuery(query).toString()).toBe(
      "f.title.contains=caf%C3%A9+%F0%9F%8D%AE&q=%C3%A9",
    );
  });

  it("should_write_clear_marker_when_query_has_no_filters_but_defaults_do", () => {
    const defaults = createQuery({ filters: [{ field: "active", op: "eq", value: true }] });

    const params = serializeQuery(createQuery(), { defaults });

    expect(params.toString()).toBe("f=");
  });

  it("should_parse_clear_marker_as_no_filters_without_dropping_when_defaults_have_filters", () => {
    const defaults = createQuery({ filters: [{ field: "active", op: "eq", value: true }] });

    const parsed = parseQuery(serializeQuery(createQuery(), { defaults }), resource, { defaults });

    expect(parsed).toEqual({ query: createQuery(), dropped: [] });
  });

  it("should_drop_clear_marker_when_it_carries_a_value", () => {
    const parsed = parseQuery(new URLSearchParams("f=1"), resource);

    expect(parsed.dropped).toEqual(["f"]);
  });

  it("should_keep_default_filters_when_every_filter_param_invalid", () => {
    const defaults = createQuery({ filters: [{ field: "active", op: "eq", value: true }] });

    const parsed = parseQuery(new URLSearchParams("f.ghost.eq=1&f.price.gte=abc"), resource, {
      defaults,
    });

    expect(parsed.query.filters).toEqual(defaults.filters);
    expect(parsed.dropped).toEqual(["f.ghost.eq", "f.price.gte"]);
  });

  it("should_serialize_empty_in_list_as_empty_value_and_parse_it_back", () => {
    const query = createQuery({ filters: [{ field: "id", op: "in", value: [] }] });

    const params = serializeQuery(query);

    expect(params.toString()).toBe("f.id.in=");
    expect(parseQuery(params, resource).query.filters).toEqual(query.filters);
  });
});

describe("ambiguous and null-only filters", () => {
  it("should_throw_admin_error_when_in_list_is_a_single_empty_string", () => {
    const query = createQuery({ filters: [{ field: "title", op: "in", value: [""] }] });

    expect(() => serializeQuery(query)).toThrow(AdminError);
  });

  it("should_allow_empty_string_when_in_list_has_other_values", () => {
    const query = createQuery({ filters: [{ field: "title", op: "in", value: ["a", ""] }] });

    const parsed = parseQuery(serializeQuery(query), resource);

    expect(parsed.query.filters).toEqual(query.filters);
  });

  it("should_round_trip_is_null_filter_when_field_is_image", () => {
    const query = createQuery({ filters: [{ field: "photo", op: "isNull", value: true }] });

    const parsed = parseQuery(serializeQuery(query), resource);

    expect(parsed).toEqual({ query, dropped: [] });
  });

  it("should_drop_other_ops_when_field_is_image", () => {
    const parsed = parseQuery(new URLSearchParams("f.photo.eq=x"), resource);

    expect(parsed.dropped).toEqual(["f.photo.eq"]);
  });

  it("should_round_trip_twenty_digit_relation_id_as_string", () => {
    const id = "12345678901234567890";
    const query = createQuery({ filters: [{ field: "categoryId", op: "eq", value: id }] });

    const parsed = parseQuery(serializeQuery(query), resource);

    expect(parsed.query).toEqual(query);
  });
});

describe("canonical number decoding", () => {
  const TWENTY_DIGITS = "12345678901234567890";

  it("should_keep_relation_id_as_string_when_digits_exceed_safe_integer", () => {
    const parsed = parseQuery(new URLSearchParams(`f.categoryId.eq=${TWENTY_DIGITS}`), resource);

    expect(parsed.query.filters).toEqual([{ field: "categoryId", op: "eq", value: TWENTY_DIGITS }]);
  });

  it.each(["1e3", "007", "1.0", "-0", "+5", " 5"])(
    "should_keep_relation_value_as_string_when_%s_is_not_canonical",
    (raw) => {
      const parsed = parseQuery(new URLSearchParams([["f.categoryId.eq", raw]]), resource);

      expect(parsed.query.filters).toEqual([{ field: "categoryId", op: "eq", value: raw }]);
    },
  );

  it.each([
    ["f.id.eq", TWENTY_DIGITS],
    ["f.id.eq", "1e3"],
    ["f.id.eq", "007"],
    ["f.id.eq", "1.0"],
    ["f.id.eq", "-0"],
    ["f.price.gte", "1e3"],
    ["f.price.gte", "1.0"],
    ["f.price.gte", "-0"],
    ["f.price.gte", "007"],
    ["f.price.gte", "null"],
  ])("should_drop_numeric_value_when_%s=%s_is_not_canonical", (key, value) => {
    const parsed = parseQuery(new URLSearchParams([[key, value]]), resource);

    expect(parsed.dropped).toEqual([key]);
    expect(parsed.query.filters).toEqual([]);
  });

  it("should_decode_negative_and_fractional_numbers_when_canonical", () => {
    const parsed = parseQuery(new URLSearchParams("f.id.gt=-3&f.price.lt=0.25"), resource);

    expect(parsed.query.filters).toEqual([
      { field: "id", op: "gt", value: -3 },
      { field: "price", op: "lt", value: 0.25 },
    ]);
  });
});

describe("parseQuery sort and filterability", () => {
  it("should_keep_first_direction_when_sort_field_repeats", () => {
    const parsed = parseQuery(new URLSearchParams("s=-price,title,price"), resource);

    expect(parsed.query.sort).toEqual([
      { field: "price", dir: "desc" },
      { field: "title", dir: "asc" },
    ]);
  });

  it("should_drop_filter_when_field_type_is_not_filterable", () => {
    const parsed = parseQuery(new URLSearchParams("f.meta.contains=x"), resource);

    expect(parsed.dropped).toEqual(["f.meta.contains"]);
  });
});

describe("parseQuery", () => {
  it.each(representativeQueries)("should_round_trip_query_when_%s", (_name, query) => {
    const params = serializeQuery(query);

    const parsed = parseQuery(new URLSearchParams(params.toString()), resource);

    expect(parsed.dropped).toEqual([]);
    expect(parsed.query).toEqual(query);
  });

  it("should_round_trip_against_custom_defaults_when_defaults_given", () => {
    const defaults = createQuery({
      sort: [{ field: "title", dir: "asc" }],
      page: { kind: "offset", page: 1, perPage: 10 },
    });
    const query = createQuery({
      sort: [{ field: "price", dir: "desc" }],
      page: { kind: "offset", page: 4, perPage: 10 },
    });

    const parsed = parseQuery(serializeQuery(query, { defaults }), resource, { defaults });

    expect(parsed.query).toEqual(query);
  });

  it("should_return_defaults_when_params_are_empty", () => {
    const defaults = createQuery({ sort: [{ field: "title", dir: "asc" }], search: "x" });

    const parsed = parseQuery(new URLSearchParams(), resource, { defaults });

    expect(parsed).toEqual({ query: defaults, dropped: [] });
  });

  it("should_drop_filter_when_field_unknown", () => {
    const params = new URLSearchParams("f.ghost.eq=1&f.title.eq=lamp");

    const parsed = parseQuery(params, resource);

    expect(parsed.dropped).toEqual(["f.ghost.eq"]);
    expect(parsed.query.filters).toEqual([{ field: "title", op: "eq", value: "lamp" }]);
  });

  it("should_drop_filter_when_op_unknown", () => {
    const params = new URLSearchParams("f.title.like=lamp&f.title=lamp&f.title.=x");

    const parsed = parseQuery(params, resource);

    expect(parsed.dropped).toEqual(["f.title.like", "f.title", "f.title."]);
    expect(parsed.query.filters).toEqual([]);
  });

  it.each(["object", "list", "translatable"] as const)(
    "should_drop_scalar_text_filters_when_fields_are_%s",
    (type) => {
      const structured = makeResource({ fields: [makeField({ name: "details", type })] });
      const parsed = parseQuery(new URLSearchParams("f.details.contains=needle"), structured);

      expect(parsed.dropped).toEqual(["f.details.contains"]);
      expect(parsed.query.filters).toEqual([]);
    },
  );

  it("should_keep_a_missing_locale_filter_when_the_field_is_translatable", () => {
    const translated = makeResource({
      fields: [makeField({ name: "name", type: "translatable", locales: ["en", "de"] })],
    });
    const query = createQuery({ filters: [{ field: "name.de", op: "isNull", value: true }] });

    const parsed = parseQuery(serializeQuery(query), translated);

    expect(parsed.query.filters).toEqual(query.filters);
    expect(parseQuery(new URLSearchParams("f.name.fr.isNull=true"), translated).dropped).toEqual([
      "f.name.fr.isNull",
    ]);
    expect(parseQuery(new URLSearchParams("f.name.de.eq=x"), translated).dropped).toEqual([
      "f.name.de.eq",
    ]);
  });

  it.each([
    ["f.price.gte", "abc"],
    ["f.price.gte", "NaN"],
    ["f.id.eq", "1.5"],
    ["f.active.eq", "yes"],
    ["f.createdAt.gt", "yesterday"],
    ["f.releasedOn.eq", "2026-13-40"],
    ["f.status.eq", "archived"],
    ["f.tier.eq", "9"],
    ["f.meta.eq", "{}"],
    ["f.weight.isNull", "maybe"],
    ["f.active.eq", "null"],
  ])("should_drop_filter_when_value_undecodable_for_%s=%s", (key, value) => {
    const parsed = parseQuery(new URLSearchParams([[key, value]]), resource);

    expect(parsed.dropped).toEqual([key]);
    expect(parsed.query.filters).toEqual([]);
  });

  it("should_drop_whole_in_filter_when_any_value_undecodable", () => {
    const params = new URLSearchParams("f.id.in=1&f.id.in=oops&f.id.in=3");

    const parsed = parseQuery(params, resource);

    expect(parsed.dropped).toEqual(["f.id.in"]);
    expect(parsed.query.filters).toEqual([]);
  });

  it("should_keep_text_as_given_when_value_looks_like_json", () => {
    const params = new URLSearchParams("f.title.eq=null&f.title.contains=true");

    const parsed = parseQuery(params, resource);

    expect(parsed.query.filters).toEqual([
      { field: "title", op: "eq", value: "null" },
      { field: "title", op: "contains", value: "true" },
    ]);
  });

  it("should_decode_relation_value_as_number_when_it_is_numeric_and_string_otherwise", () => {
    const params = new URLSearchParams("f.categoryId.eq=12&f.categoryId.neq=abc");

    const parsed = parseQuery(params, resource);

    expect(parsed.query.filters).toEqual([
      { field: "categoryId", op: "eq", value: 12 },
      { field: "categoryId", op: "neq", value: "abc" },
    ]);
  });

  it("should_drop_unknown_keys_when_param_not_part_of_query", () => {
    const params = new URLSearchParams("utm_source=mail&q=lamp");

    const parsed = parseQuery(params, resource);

    expect(parsed.dropped).toEqual(["utm_source"]);
    expect(parsed.query.search).toBe("lamp");
  });

  it("should_drop_sort_tokens_when_field_unknown", () => {
    const params = new URLSearchParams("s=-price,ghost,title");

    const parsed = parseQuery(params, resource);

    expect(parsed.dropped).toEqual(["s"]);
    expect(parsed.query.sort).toEqual([
      { field: "price", dir: "desc" },
      { field: "title", dir: "asc" },
    ]);
  });

  it("should_clear_search_when_q_is_empty", () => {
    const defaults = createQuery({ search: "lamp" });

    const parsed = parseQuery(new URLSearchParams("q="), resource, { defaults });

    expect(parsed.query.search).toBeUndefined();
    expect(parsed.dropped).toEqual([]);
  });

  it("should_clear_sort_when_s_is_empty", () => {
    const defaults = createQuery({ sort: [{ field: "title", dir: "asc" }] });

    const parsed = parseQuery(new URLSearchParams("s="), resource, { defaults });

    expect(parsed.query.sort).toEqual([]);
  });

  it.each([
    ["p", "0"],
    ["p", "-1"],
    ["p", "1.5"],
    ["p", "abc"],
    ["pp", "0"],
    ["first", "0"],
    ["first", "ten"],
    ["after", ""],
  ])("should_keep_default_paging_and_drop_key_when_%s=%s_is_invalid", (key, value) => {
    const parsed = parseQuery(new URLSearchParams([[key, value]]), resource);

    expect(parsed.dropped).toEqual([key]);
    expect(parsed.query.page).toEqual(DEFAULT_QUERY.page);
  });

  it("should_fill_missing_offset_part_from_defaults_when_only_one_given", () => {
    const defaults = createQuery({ page: { kind: "offset", page: 1, perPage: 10 } });

    const parsed = parseQuery(new URLSearchParams("p=3"), resource, { defaults });

    expect(parsed.query.page).toEqual({ kind: "offset", page: 3, perPage: 10 });
  });

  it("should_use_cursor_paging_when_after_given_and_defaults_are_offset", () => {
    const parsed = parseQuery(new URLSearchParams("after=abc"), resource);

    expect(parsed.query.page).toEqual({ kind: "cursor", first: 25, after: "abc" });
  });

  it("should_follow_defaults_kind_and_drop_other_keys_when_both_paging_styles_given", () => {
    const parsed = parseQuery(new URLSearchParams("p=2&after=abc"), resource);

    expect(parsed.query.page).toEqual({ kind: "offset", page: 2, perPage: 25 });
    expect(parsed.dropped).toEqual(["after"]);
  });

  it("should_not_throw_when_params_are_hostile", () => {
    const params = new URLSearchParams(
      "f..eq=1&f.=1&f=1&__proto__=1&f.__proto__.eq=1&f.constructor.in=1&s=,,&p=%E0%A4%A",
    );

    expect(() => parseQuery(params, resource)).not.toThrow();
    expect(parseQuery(params, resource).query.filters).toEqual([]);
  });
});

describe("prefixed query URLs", () => {
  const PREFIX = "orders.";
  const query = createQuery({
    filters: [{ field: "status", op: "eq", value: "live" }],
    sort: [{ field: "price", dir: "desc" }],
    search: "lamp",
    page: { kind: "offset", page: 2, perPage: 25 },
  });

  it("should_prefix_every_key_when_serializing_with_a_prefix", () => {
    const params = serializeQuery(query, { prefix: PREFIX });

    expect([...params.keys()]).toEqual(["orders.f.status.eq", "orders.q", "orders.s", "orders.p"]);
  });

  it("should_round_trip_when_parsing_with_the_same_prefix", () => {
    const params = serializeQuery(query, { prefix: PREFIX });

    const parsed = parseQuery(params, resource, { prefix: PREFIX });

    expect(parsed).toEqual({ query, dropped: [] });
  });

  it("should_ignore_keys_of_other_lists_when_parsing_with_a_prefix", () => {
    const params = new URLSearchParams("q=other&p=9&orders.q=lamp&customers.s=title");

    const parsed = parseQuery(params, resource, { prefix: PREFIX });

    expect(parsed.query.search).toBe("lamp");
    expect(parsed.query.page).toEqual(DEFAULT_QUERY.page);
    expect(parsed.dropped).toEqual([]);
  });

  it("should_report_dropped_keys_with_their_prefix", () => {
    const params = new URLSearchParams("orders.f.ghost.eq=1&orders.zz=1");

    const parsed = parseQuery(params, resource, { prefix: PREFIX });

    expect([...parsed.dropped].sort()).toEqual(["orders.f.ghost.eq", "orders.zz"]);
  });

  it("should_keep_two_lists_apart_when_both_are_in_one_url", () => {
    const other = createQuery({ search: "chair" });
    const params = new URLSearchParams([
      ...serializeQuery(query, { prefix: PREFIX }),
      ...serializeQuery(other, { prefix: "related." }),
    ]);

    expect(parseQuery(params, resource, { prefix: PREFIX }).query).toEqual(query);
    expect(parseQuery(params, resource, { prefix: "related." }).query).toEqual(other);
  });

  it("should_ignore_prefixed_keys_when_parsing_without_a_prefix", () => {
    const params = new URLSearchParams([
      ["q", "chair"],
      ...serializeQuery(query, { prefix: PREFIX }),
    ]);

    const parsed = parseQuery(params, resource);

    expect(parsed.query.search).toBe("chair");
    expect(parsed.dropped).toEqual([]);
  });

  it.each(["orders", "orders_", "a.b.", "f.", ".", ""])(
    "should_reject_the_prefix_%j_when_it_is_not_one_segment_ending_with_a_dot",
    (prefix) => {
      expect(() => serializeQuery(query, { prefix })).toThrow(AdminError);
      expect(() => parseQuery(new URLSearchParams(), resource, { prefix })).toThrow(AdminError);
    },
  );
});

describe("exact money filters", () => {
  const ledger = makeResource({
    fields: [
      makeField({
        name: "deltaMicros",
        type: "money",
        money: { scale: "minor", exponent: 6, encoding: "string" },
      }),
      makeField({ name: "price", type: "money", money: { scale: "minor" } }),
    ],
  });

  it("should_keep_an_integer_string_when_money_travels_as_text", () => {
    const query = createQuery({
      filters: [{ field: "deltaMicros", op: "lt", value: "-9007199254740993" }],
    });

    expect(parseQuery(serializeQuery(query), ledger).query.filters).toEqual(query.filters);
  });

  it("should_drop_a_non_canonical_amount_when_money_travels_as_text", () => {
    const parsed = parseQuery(new URLSearchParams("f.deltaMicros.gte=1.5&f.price.gte=2.5"), ledger);

    expect(parsed.dropped).toEqual(["f.deltaMicros.gte", "f.price.gte"]);
  });
});

describe("named page param", () => {
  it("should_write_and_read_the_page_under_the_configured_name", () => {
    const base = createQuery().page;
    const perPage = base.kind === "offset" ? base.perPage : 0;
    const query = createQuery({ page: { kind: "offset", page: 2, perPage } });

    const params = serializeQuery(query, { pageParam: "page" });
    const parsed = parseQuery(new URLSearchParams("page=3"), resource, { pageParam: "page" });

    expect(params.toString()).toBe("page=2");
    expect(parsed.query.page).toEqual({ kind: "offset", page: 3, perPage });
    expect(parsed.dropped).toEqual([]);
  });

  it("should_leave_the_first_page_out_and_drop_the_default_key", () => {
    const first = serializeQuery(createQuery(), { pageParam: "page" });
    const parsed = parseQuery(new URLSearchParams("p=4"), resource, { pageParam: "page" });

    expect(first.toString()).toBe("");
    expect(parsed.query.page).toEqual(createQuery().page);
    expect(parsed.dropped).toEqual(["p"]);
  });
});
