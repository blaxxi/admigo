import type { ResourceDef } from "@admigo/core";
import type {
  Filter,
  FilterNaming,
  FilterOp,
} from "../../src/features/filter-list/model/filter-fields";
import { beforeAll, describe, expect, it } from "vitest";
import {
  filterFields,
  fromFilterQuery,
  toFilterQuery,
} from "../../src/features/filter-list/model/filter-fields";
import { composeKinds, defineKind } from "../../src/shared/config";
import { loadPhoneNumbers } from "../../src/shared/lib/format/phone";
import { DEFAULT_FILTER_LABELS } from "../../src/shared/ui/reui";
import { createTestAdmin } from "../factories";

const admin = createTestAdmin([], {
  resources: { customers: { fields: { phone: { filterOps: ["eq", "in"] } } } },
});
const HOME = "US";
const STORED_PHONE = "+14155550123";
const TYPED_PHONE = "(415) 555-0123";
const ALL_OPS: readonly FilterOp[] = [
  "eq",
  "neq",
  "lt",
  "lte",
  "gt",
  "gte",
  "in",
  "contains",
  "startsWith",
  "isNull",
];
const naming: FilterNaming = {
  field: (_def, field) => field.label,
  enumValue: (_def, _field, value) => `Label ${String(value)}`,
  operator: (op) => `op ${op}`,
};

function def(name: string): ResourceDef {
  const found = admin.resources.find((resource) => resource.def.name === name);
  if (found === undefined) throw new Error(`No ${name}.`);
  return found.def;
}

describe("filter fields", () => {
  beforeAll(() => loadPhoneNumbers());

  it("should_offer_boolean_values_under_the_field_enum_labels", () => {
    const own: ResourceDef = {
      ...def("orders"),
      fields: [
        {
          name: "enabled",
          type: "boolean",
          label: "State",
          nullable: false,
          readOnly: false,
          required: false,
          enumLabels: { true: "On", false: "Off" },
          filterOps: ["eq"],
        },
      ],
    };
    const labeled: FilterNaming = {
      ...naming,
      enumValue: (_def, field, value) => field.enumLabels?.[String(value)] ?? String(value),
    };

    const [field] = filterFields(own, ["eq"], labeled, HOME);

    expect(field?.options).toEqual([
      { value: "true", label: "On" },
      { value: "false", label: "Off" },
    ]);
  });

  it("should_leave_unlabeled_booleans_to_the_default_values", () => {
    const own: ResourceDef = {
      ...def("orders"),
      fields: [
        {
          name: "enabled",
          type: "boolean",
          label: "State",
          nullable: false,
          readOnly: false,
          required: false,
          filterOps: ["eq"],
        },
      ],
    };

    const [field] = filterFields(own, ["eq"], naming, HOME);

    expect(field?.options).toBeUndefined();
  });

  it("should_offer_only_fields_whose_operators_the_backend_encodes", () => {
    const fields = filterFields(def("orders"), ["eq", "gt"], naming, HOME);

    const ids = fields.map((field) => field.id);

    expect(ids).toContain("status");
    expect(ids).not.toContain("payment");
    for (const field of fields) {
      const operators = typeof field.operators === "function" ? [] : (field.operators ?? []);
      expect(operators.every((operator) => ["eq", "gt"].includes(operator.value))).toBe(true);
      expect(operators.length).toBeGreaterThan(0);
    }
  });

  it("should_offer_enum_values_as_options_when_a_field_is_an_enum", () => {
    const status = filterFields(def("orders"), ALL_OPS, naming, HOME).find(
      (field) => field.id === "status",
    );

    expect(status?.type).toBe("select");
    expect(status?.options?.map((option) => option.value)).toContain("pending");
    expect(status?.options?.[0]?.label).toMatch(/^Label /);
  });

  it("should_round_trip_core_filters_through_the_filter_query", () => {
    const filters: Filter[] = [
      { field: "status", op: "eq", value: "pending" },
      { field: "refunded", op: "gt", value: 0 },
      { field: "status", op: "in", value: ["paid", "shipped"] },
    ];

    const query = toFilterQuery(filters);

    expect(fromFilterQuery(query, def("orders"), ALL_OPS, HOME)).toEqual(filters);
  });

  it("should_drop_rules_without_a_value_when_reading_the_filter_query", () => {
    const query = toFilterQuery([{ field: "status", op: "eq", value: "pending" }]);
    const incomplete = {
      ...query,
      rules: [
        ...query.rules,
        { id: "x", type: "rule" as const, path: ["refunded"], operator: "gt", value: undefined },
      ],
    };

    expect(fromFilterQuery(incomplete, def("orders"), ALL_OPS, HOME)).toEqual([
      { field: "status", op: "eq", value: "pending" },
    ]);
  });

  it("should_send_numbers_for_numeric_fields_when_the_editor_returns_text", () => {
    const query = toFilterQuery([]);
    const typed = {
      ...query,
      rules: [
        { id: "a", type: "rule" as const, path: ["refunded"], operator: "gt", value: "12.5" },
      ],
    };

    expect(fromFilterQuery(typed, def("orders"), ALL_OPS, HOME)).toEqual([
      { field: "refunded", op: "gt", value: 12.5 },
    ]);
  });

  it("should_format_phone_values_with_the_phone_module_when_a_phone_is_filtered", () => {
    const phone = filterFields(def("customers"), ALL_OPS, naming, HOME).find(
      (field) => field.id === "phone",
    );
    const operator = { value: "eq", label: "is" };

    const text = phone?.valueText?.({
      value: STORED_PHONE,
      values: [STORED_PHONE],
      field: phone,
      operator,
      options: [],
      labels: DEFAULT_FILTER_LABELS,
    });

    expect(text).toBe(TYPED_PHONE);
  });

  it("should_send_a_phone_filter_value_as_e164_when_it_is_typed_nationally", () => {
    const typed = {
      ...toFilterQuery([]),
      rules: [
        { id: "a", type: "rule" as const, path: ["phone"], operator: "eq", value: TYPED_PHONE },
      ],
    };

    expect(fromFilterQuery(typed, def("customers"), ALL_OPS, HOME)).toEqual([
      { field: "phone", op: "eq", value: STORED_PHONE },
    ]);
  });
});

describe("membership filter fields", () => {
  const TAG = 7;
  const tagged: ResourceDef = {
    ...def("products"),
    fields: [
      {
        name: "tags",
        type: "list",
        label: "Tags",
        nullable: false,
        readOnly: true,
        required: false,
        filterOps: ["hasAny", "hasNone"],
      },
      {
        name: "name",
        type: "string",
        label: "Name",
        nullable: false,
        readOnly: false,
        required: true,
        filterOps: ["eq", "hasAny"],
      },
    ],
  };
  const supported: readonly FilterOp[] = [...ALL_OPS, "hasAny", "hasNone"];

  it("should_offer_membership_operators_only_on_list_fields", () => {
    const fields = filterFields(tagged, supported, naming, HOME);

    const operators = Object.fromEntries(
      fields.map((field) => [
        field.id,
        (typeof field.operators === "function" ? [] : (field.operators ?? [])).map((operator) => [
          operator.value,
          operator.arity,
        ]),
      ]),
    );
    expect(operators).toEqual({
      tags: [
        ["hasAny", "many"],
        ["hasNone", "many"],
      ],
      name: [["eq", undefined]],
    });
  });

  it("should_read_picked_ids_back_as_linked_record_ids", () => {
    const query = toFilterQuery([{ field: "tags", op: "hasAny", value: [String(TAG), "x1"] }]);

    expect(fromFilterQuery(query, tagged, supported, HOME)).toEqual([
      { field: "tags", op: "hasAny", value: [TAG, "x1"] },
    ]);
  });
});

describe("kind filter fields", () => {
  const scored = createTestAdmin([], {
    resources: { orders: { fields: { total: { filterOps: ["eq", "gt", "lt"] } } } },
  });
  const orders = scored.resource("orders").def;
  const stars = composeKinds(
    [
      defineKind({
        name: "stars",
        parse: (value) => (typeof value === "number" ? value : undefined),
        text: (value) => `${String(value)} stars`,
        filter: { operators: ["gt", "eq", "neq"] },
      }),
    ],
    [],
  );
  const kindOf = (field: { readonly name: string }) =>
    field.name === "total" ? stars[0] : undefined;

  it("should_order_operators_as_the_kind_lists_them_and_keep_only_backend_ones", () => {
    const fields = filterFields(orders, ALL_OPS, naming, HOME, kindOf);

    const total = fields.find((field) => field.id === "total");
    const operators = typeof total?.operators === "function" ? [] : (total?.operators ?? []);

    expect(operators.map((operator) => operator.value)).toEqual(["gt", "eq"]);
  });

  it("should_name_values_with_the_kind_text", () => {
    const fields = filterFields(orders, ALL_OPS, naming, HOME, kindOf);
    const total = fields.find((field) => field.id === "total");
    const operator = { value: "gt", label: "op gt" };

    const text = total?.valueText?.({
      value: 4,
      values: [4],
      field: total,
      operator,
      options: [],
      labels: DEFAULT_FILTER_LABELS,
    });

    expect(text).toBe("4 stars");
  });
});

describe("declared filter params", () => {
  const sources: ResourceDef = {
    name: "sources",
    label: "Sources",
    path: "/sources",
    idField: "id",
    fields: [
      {
        name: "product",
        type: "string",
        label: "Product",
        nullable: false,
        readOnly: false,
        required: true,
        writeOnly: true,
        filterOps: ["eq"],
        filterParams: { eq: "product" },
        absentFrom: ["list", "record"],
      },
      {
        name: "secret",
        type: "string",
        label: "Secret",
        nullable: false,
        readOnly: false,
        required: false,
        writeOnly: true,
        filterOps: ["eq"],
      },
    ],
    operations: { list: true, get: true, create: true, update: false, delete: false },
  };

  it("should_offer_a_body_only_field_that_a_declared_list_param_filters", () => {
    const ids = filterFields(sources, ["eq"], naming, HOME).map((field) => field.id);
    expect(ids).toEqual(["product"]);
  });
});

describe("filter presets and unset values", () => {
  const presetAdmin = createTestAdmin([], {
    resources: {
      orders: {
        fields: {
          status: {
            nullable: true,
            filterOps: ["eq", "in", "isNull"],
            filterPresets: [{ label: "Open", values: ["pending", "paid"] }],
          },
        },
      },
    },
  });
  const orders = presetAdmin.resource("orders").def;
  const named = { ...naming, unset: "Not set" };

  it("should_offer_named_groups_first_and_not_set_last", () => {
    const status = filterFields(orders, ALL_OPS, named, HOME).find(
      (field) => field.id === "status",
    );

    expect(status?.options?.[0]).toEqual({ value: "$preset:0", label: "Open" });
    expect(status?.options?.at(-1)).toEqual({ value: "$unset", label: "Not set", exclusive: true });
  });

  it("should_expand_a_group_and_turn_not_set_into_an_empty_check", () => {
    const rule = (value: unknown) => ({
      id: "r",
      type: "group" as const,
      combinator: "and" as const,
      rules: [{ id: "a", type: "rule" as const, path: ["status"], operator: "in", value }],
    });

    expect(fromFilterQuery(rule(["$preset:0", "shipped"]), orders, ALL_OPS, HOME)).toEqual([
      { field: "status", op: "in", value: ["pending", "paid", "shipped"] },
    ]);
    expect(fromFilterQuery(rule(["$unset"]), orders, ALL_OPS, HOME)).toEqual([
      { field: "status", op: "isNull", value: true },
    ]);
  });
});

describe("datetime bounds in the business time zone", () => {
  const ZONE = "Europe/Warsaw";
  const placedAt = createTestAdmin([], {
    resources: { orders: { fields: { created_at: { filterOps: ["gte", "lt"] } } } },
  }).resource("orders").def;
  const rule = (operator: string, value: unknown) => ({
    id: "r",
    type: "group" as const,
    combinator: "and" as const,
    rules: [{ id: "a", type: "rule" as const, path: ["created_at"], operator, value }],
  });

  it("should_send_a_picked_day_as_midnight_in_the_business_zone", () => {
    expect(fromFilterQuery(rule("gte", "2026-11-18"), placedAt, ALL_OPS, HOME, ZONE)).toEqual([
      { field: "created_at", op: "gte", value: "2026-11-17T23:00:00.000Z" },
    ]);
  });

  it("should_show_a_stored_instant_as_its_day_in_the_business_zone", () => {
    const query = toFilterQuery(
      [{ field: "created_at", op: "gte", value: "2026-11-17T23:00:00.000Z" }],
      placedAt,
      ZONE,
    );

    expect(query.rules[0]).toMatchObject({ value: "2026-11-18" });
  });
});

describe("datetime range presets", () => {
  const ZONE = "Europe/Warsaw";
  const NOW = new Date("2026-10-17T12:00:00Z");
  const placedAt = createTestAdmin([], {
    resources: { orders: { fields: { created_at: { filterOps: ["gte", "lt"] } } } },
  }).resource("orders").def;
  const within = (value: unknown) => ({
    id: "r",
    type: "group" as const,
    combinator: "and" as const,
    rules: [{ id: "a", type: "rule" as const, path: ["created_at"], operator: "within", value }],
  });

  it("should_offer_within_first_on_a_dated_field_whose_backend_takes_both_bounds", () => {
    const fields = filterFields(placedAt, ALL_OPS, naming, HOME);
    const placed = fields.find((field) => field.id === "created_at");
    const operators = typeof placed?.operators === "function" ? [] : (placed?.operators ?? []);

    expect(operators.map((operator) => operator.value)[0]).toBe("within");
    expect(placed?.defaultOperator).toBe("within");
  });

  it("should_not_offer_within_when_the_backend_lacks_an_upper_bound", () => {
    const fields = filterFields(placedAt, ["gte"], naming, HOME);
    const placed = fields.find((field) => field.id === "created_at");
    const operators = typeof placed?.operators === "function" ? [] : (placed?.operators ?? []);

    expect(operators.map((operator) => operator.value)).not.toContain("within");
  });

  it("should_expand_a_preset_into_two_bounds_at_business_zone_midnight", () => {
    expect(fromFilterQuery(within("week"), placedAt, ALL_OPS, HOME, ZONE, NOW)).toEqual([
      { field: "created_at", op: "gte", value: "2026-10-11T22:00:00.000Z" },
      { field: "created_at", op: "lt", value: "2026-10-18T22:00:00.000Z" },
    ]);
  });

  it("should_show_two_matching_bounds_as_one_named_preset_chip", () => {
    const query = toFilterQuery(
      [
        { field: "created_at", op: "gte", value: "2026-10-11T22:00:00.000Z" },
        { field: "created_at", op: "lt", value: "2026-10-18T22:00:00.000Z" },
      ],
      placedAt,
      ZONE,
      NOW,
    );

    expect(query.rules).toHaveLength(1);
    expect(query.rules[0]).toMatchObject({ operator: "within", value: "week" });
  });
});
