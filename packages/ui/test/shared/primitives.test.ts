import type { ActionDef, FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { waitsFor } from "../../src/entities/resource/model/use-source-options";
import { listItems } from "../../src/entities/resource/model/structure";
import { factPriority } from "../../src/entities/resource/model/field-roles";
import { isAssigneeName } from "../../src/entities/resource/model/vocabulary";
import { actionInput } from "../../src/shared/api/operation-scope";
import { filledText, idOf, toNumber, webUrl } from "../../src/shared/lib";
import { relatedTarget } from "../../src/widgets/record-view/model/related-target";
import { createTestAdmin } from "../factories";

function field(name: string, type: FieldDef["type"], rest: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false, ...rest };
}

describe("shared primitives", () => {
  it("should_link_no_record_when_the_foreign_key_is_an_empty_text", () => {
    const admin = createTestAdmin();
    const orders = admin.resource("orders").def;
    const customer = field("customer_id", "relation", {
      relation: { kind: "belongsTo", resource: "customers" },
    });

    expect(relatedTarget(admin, orders, customer, { customer_id: "" })).toBeUndefined();
    expect(relatedTarget(admin, orders, customer, { customer_id: 7 })?.id).toBe(7);
  });

  it("should_read_the_next_source_when_the_first_is_an_empty_list", () => {
    const input: ActionDef["input"] = { ids: ["$record.picked", "$record.all"] };

    expect(actionInput(input, { record: { picked: [], all: [1, 2] } })).toEqual({ ids: [1, 2] });
  });

  it("should_wait_for_a_choice_when_options_depend_on_an_empty_list", () => {
    const source: FieldDef["options"] = {
      kind: "resource",
      resource: "variants",
      labelField: "name",
      dependsOn: [{ field: "products", filterField: "product_id" }],
    };

    expect(waitsFor(source, [[]])).toBe(true);
    expect(waitsFor(source, [[4]])).toBe(false);
  });

  it("should_leave_out_list_items_that_are_empty_lists", () => {
    expect(listItems(["a", "", null, []])).toEqual(["a"]);
  });

  it("should_rank_facts_by_type_and_role_not_by_name", () => {
    const fields = [
      field("notes", "string"),
      field("shipped_on", "date"),
      field("players", "string"),
      field("stock", "integer"),
      field("cost", "money"),
      field("tier", "enum"),
      field("release_year", "integer"),
    ];

    const ranked = fields.toSorted((left, right) => factPriority(left) - factPriority(right));

    expect(ranked.map(({ name }) => name)).toEqual([
      "release_year",
      "tier",
      "cost",
      "stock",
      "shipped_on",
      "notes",
      "players",
    ]);
  });

  it.each([
    ["assignee_id", true],
    ["assignedUserId", true],
    ["owner", true],
    ["assigned_by", false],
    ["homeowner_id", false],
  ])("should_tell_whether_%s_names_an_assignee", (name, expected) => {
    expect(isAssigneeName(name)).toBe(expected);
  });

  it("should_keep_only_text_with_visible_characters", () => {
    expect([" Ada ", "", "  ", 4].map(filledText)).toEqual([
      " Ada ",
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("should_read_finite_numbers_from_numbers_and_numeric_text", () => {
    expect([2, "2.5", "", "x", true, Infinity].map(toNumber)).toEqual([
      2,
      2.5,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("should_read_ids_from_text_and_numbers", () => {
    expect([0, "a", "", null, {}].map(idOf)).toEqual([0, "a", undefined, undefined, undefined]);
  });

  it("should_read_only_absolute_web_addresses", () => {
    expect(webUrl("https://shop.example.com/a")?.hostname).toBe("shop.example.com");
    expect(
      ["/a", "mailto:a@example.com", "javascript:alert(1)", 4].map((url) => webUrl(url)),
    ).toEqual([undefined, undefined, undefined, undefined]);
  });
});
