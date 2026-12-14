import { describe, expect, it } from "vitest";
import { deriveValue, withDerived } from "../../src/forms/derive.js";
import { makeField } from "../factories.js";

type Row = Record<string, unknown>;

const PARCEL_URL = makeField({
  name: "parcel_url",
  type: "url",
  derive: {
    cases: [
      {
        when: { field: "platform", op: "eq", value: "canopy" },
        value: "https://canopy.example/parcels/{parcel_number}",
      },
    ],
    otherwise: "https://iris.example/parcels/{parcel_number}~US",
  },
});

describe("derived values", () => {
  it("should_fill_placeholders_in_a_matching_case_value", () => {
    const row = withDerived<Row>({ platform: "canopy", parcel_number: "123" }, [PARCEL_URL]);

    expect(row["parcel_url"]).toBe("https://canopy.example/parcels/123");
  });

  it("should_fill_placeholders_in_the_otherwise_value", () => {
    const row = withDerived<Row>({ platform: "iris", parcel_number: "77" }, [PARCEL_URL]);

    expect(row["parcel_url"]).toBe("https://iris.example/parcels/77~US");
  });

  it("should_leave_a_case_value_empty_when_a_placeholder_has_no_value", () => {
    const row = withDerived<Row>({ platform: "canopy", parcel_number: null }, [PARCEL_URL]);

    expect(row["parcel_url"]).toBeNull();
  });
  it("should_fill_template_filters_and_labels_from_the_field_list", () => {
    const fields = [
      makeField({ name: "locale", type: "enum", enumLabels: { en: "English" } }),
      makeField({ name: "heading", derive: { template: "{locale|upper} · {locale|label}" } }),
    ];

    const row = withDerived<Row>({ locale: "en" }, fields);

    expect(row["heading"]).toBe("EN · English");
  });

  it("should_count_only_the_list_items_that_match_the_where_rule", () => {
    const field = makeField({
      name: "questions",
      type: "integer",
      derive: { count: "messages", where: { field: "role", op: "eq", value: "user" } },
    });

    const row = withDerived<Row>(
      { messages: [{ role: "user" }, { role: "assistant" }, { role: "user" }] },
      [field],
    );

    expect(row["questions"]).toBe(2);
  });

  it("should_count_the_string_items_whose_value_matches_the_where_rule", () => {
    const base = ["id", "name"];
    const field = makeField({
      name: "optional_fields",
      type: "integer",
      derive: { count: "fields", where: { field: "$value", op: "notIn", value: base } },
    });

    const row = withDerived<Row>({ fields: ["id", "name", "price", "photos"] }, [field]);

    expect(row["optional_fields"]).toBe(2);
  });

  it("should_compare_a_string_item_with_the_record_that_holds_the_list", () => {
    const field = makeField({
      name: "others",
      type: "integer",
      derive: {
        count: "tags",
        where: { field: "$value", op: "neq", valueField: "$parent.primary" },
      },
    });

    const row = withDerived<Row>({ primary: "red", tags: ["red", "blue", "green"] }, [field]);

    expect(row["others"]).toBe(2);
  });

  it("should_list_the_labels_of_the_flags_that_are_set", () => {
    const field = makeField({
      name: "marked_as",
      type: "list",
      derive: { flags: { owned: "Owned", wishlist: "Wishlist", tested: "Tested" } },
    });

    const row = withDerived<Row>({ owned: true, wishlist: false, tested: true }, [field]);

    expect(row["marked_as"]).toEqual(["Owned", "Tested"]);
  });

  it("should_look_up_labels_of_listed_ids_in_another_list", () => {
    const field = makeField({
      name: "chosen",
      type: "list",
      derive: {
        lookup: { ids: "chosen_ids", from: "candidates", key: "id", label: "product.name" },
      },
    });
    const candidates = [
      { id: 1, product: { name: "Acme" } },
      { id: 2, product: { name: "Alder" } },
    ];

    const row = withDerived<Row>({ chosen_ids: [2, 3], candidates }, [field]);

    expect(row["chosen"]).toEqual(["Alder"]);
  });

  it("should_let_a_derived_value_read_the_derived_values_declared_before_it", () => {
    const fields = [
      makeField({ name: "selected", type: "integer", derive: { count: "selected_pages" } }),
      makeField({
        name: "pages",
        derive: {
          cases: [
            {
              when: { field: "selected", op: "neq", valueField: "page_count" },
              value: "{selected} of {page_count}",
            },
          ],
          otherwise: "{page_count}",
        },
      }),
    ];

    expect(withDerived<Row>({ selected_pages: [1, 2], page_count: 9 }, fields)["pages"]).toBe(
      "2 of 9",
    );
    expect(withDerived<Row>({ selected_pages: [1, 2], page_count: 2 }, fields)["pages"]).toBe("2");
  });

  it("should_format_template_values_through_the_given_formatter", () => {
    const field = makeField({ name: "published", derive: { template: "{at|date}" } });

    const value = deriveValue(field, { at: "2026-11-03" }, { format: () => "Nov 3" });

    expect(value).toBe("Nov 3");
  });
  describe("find", () => {
    const HISTORY = [
      { id: 7, computed_dispatch_date: "2026-11-01" },
      { id: 9, computed_dispatch_date: "2026-11-20" },
    ];
    const CURRENT_HISTORY = makeField({
      name: "current_history_id",
      type: "integer",
      derive: {
        find: "history",
        where: {
          field: "computed_dispatch_date",
          op: "eq",
          valueField: "$parent.computed_dispatch_date",
        },
        value: "id",
      },
    });

    it("should_pick_the_value_of_the_item_matching_the_record", () => {
      const row = withDerived<Row>({ computed_dispatch_date: "2026-11-20", history: HISTORY }, [
        CURRENT_HISTORY,
      ]);

      expect(row["current_history_id"]).toBe(9);
    });

    it("should_leave_the_value_empty_when_no_item_matches", () => {
      const row = withDerived<Row>({ computed_dispatch_date: "2026-12-01", history: HISTORY }, [
        CURRENT_HISTORY,
      ]);

      expect(row["current_history_id"]).toBeNull();
    });

    it("should_leave_the_value_empty_when_the_list_is_missing", () => {
      const row = withDerived<Row>({ computed_dispatch_date: "2026-11-20" }, [CURRENT_HISTORY]);

      expect(row["current_history_id"]).toBeNull();
    });

    it("should_pick_the_first_item_when_no_rule_is_given", () => {
      const field = makeField({ name: "first_id", derive: { find: "history", value: "id" } });

      expect(withDerived<Row>({ history: HISTORY }, [field])["first_id"]).toBe(7);
    });

    it("should_let_a_case_rule_read_the_found_value", () => {
      const fields = [
        CURRENT_HISTORY,
        makeField({
          name: "can_apply",
          type: "boolean",
          derive: {
            cases: [{ when: { field: "current_history_id", op: "notEmpty" }, value: "yes" }],
            otherwise: "no",
          },
        }),
      ];

      const row = withDerived<Row>(
        { computed_dispatch_date: "2026-11-01", history: HISTORY },
        fields,
      );

      expect(row["can_apply"]).toBe("yes");
    });

    it("should_read_the_record_under_parent_in_a_count_rule", () => {
      const field = makeField({
        name: "same_day",
        type: "integer",
        derive: {
          count: "history",
          where: {
            field: "computed_dispatch_date",
            op: "eq",
            valueField: "$parent.computed_dispatch_date",
          },
        },
      });

      const row = withDerived<Row>({ computed_dispatch_date: "2026-11-01", history: HISTORY }, [
        field,
      ]);

      expect(row["same_day"]).toBe(1);
    });
  });
});
