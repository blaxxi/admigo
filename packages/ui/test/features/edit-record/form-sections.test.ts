import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  fieldSize,
  formSections,
  isMultiline,
  marksOptional,
  quickFields,
  sectionTitle,
} from "../../../src/features/edit-record/model/form-sections";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true, ...extra };
}

const FIELDS: readonly FieldDef[] = [
  field("name", "string"),
  field("description", "text", { required: false, nullable: true }),
  field("email", "email"),
  field("phone", "string", { required: false, nullable: true }),
  field("price", "money"),
  field("status", "enum", { enumValues: ["draft", "active"] }),
  field("category_id", "relation", { relation: { resource: "categories", kind: "belongsTo" } }),
  field("published_on", "date", { required: false, nullable: true }),
];

function labels(fields: readonly FieldDef[]): string[] {
  return fields.map((entry) =>
    entry.name.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase()),
  );
}

function noun(key: string): string {
  return `noun:${key}`;
}

function more(count: number): string {
  return `${String(count)} more`;
}

describe("form sections", () => {
  it("should_group_fields_by_kind_in_a_fixed_order_and_skip_empty_sections", () => {
    const sections = formSections(FIELDS, "name");

    expect(sections.map((section) => [section.id, section.fields.map(({ name }) => name)])).toEqual(
      [
        ["identity", ["name", "description"]],
        ["contact", ["email", "phone"]],
        ["relations", ["category_id"]],
        ["lifecycle", ["status", "published_on"]],
        ["amounts", ["price"]],
      ],
    );
  });

  it("should_put_a_list_of_entries_after_the_record_s_own_fields", () => {
    const refunds = field("refunds", "list", {
      required: false,
      items: field("refund", "object", {
        fields: [field("amount", "money"), field("reason", "string")],
      }),
    });

    const ids = formSections(
      [refunds, field("customer_id", "relation"), field("status", "enum")],
      undefined,
    ).map((section) => section.id);

    expect(ids).toEqual(["relations", "lifecycle", "entries"]);
  });

  it("should_offer_only_required_and_title_fields_for_quick_create", () => {
    expect(quickFields(FIELDS, "name").map(({ name }) => name)).toEqual([
      "name",
      "email",
      "price",
      "status",
      "category_id",
    ]);
  });

  it("should_title_each_section_by_what_it_holds", () => {
    const titles = (fields: readonly FieldDef[]) =>
      formSections(fields, "name").map((section) => section.title);

    expect(titles([field("status", "enum", { enumValues: ["a"] })])).toEqual(["status"]);
    expect(titles([field("due_on", "date")])).toEqual(["dates"]);
    expect(titles([field("active", "boolean"), field("due_on", "date")])).toEqual([
      "statusAndDates",
    ]);
    expect(titles([field("price", "money"), field("stock", "integer")])).toEqual(["amounts"]);
    expect(titles([field("rating", "number")])).toEqual(["numbers"]);
  });

  it("should_name_a_small_section_by_its_fields", () => {
    const copy = (fields: readonly FieldDef[]) => {
      const [section] = formSections(fields, "name");
      if (section === undefined) throw new Error("No section.");
      return sectionTitle(section, labels(section.fields), "en-US", noun, more);
    };

    expect(copy([field("refunds", "list")])).toBe("Refunds");
    expect(copy([field("status", "enum"), field("placed_on", "date")])).toBe(
      "Status and placed on",
    );
    expect(
      copy([field("price", "money"), field("stock", "integer"), field("weight", "number")]),
    ).toBe("Price, stock, and weight");
  });

  it("should_fold_a_singular_label_into_its_plural_when_both_are_in_a_section", () => {
    const [section] = formSections([field("phone", "string"), field("phones", "list")], "name");
    if (section === undefined) throw new Error("No section.");

    expect(sectionTitle(section, ["Phone", "Phones", "Socials"], "en-US", noun, more)).toBe(
      "Phones and socials",
    );
  });

  it("should_name_a_large_section_by_its_kind_without_repeating_its_labels", () => {
    const [section] = formSections(
      [
        field("status", "enum"),
        field("priority", "enum"),
        field("starts_on", "date"),
        field("due_on", "date"),
      ],
      "name",
    );
    if (section === undefined) throw new Error("No section.");

    expect(sectionTitle(section, labels(section.fields), "en-US", noun, more)).toBe(
      "noun:statusAndDates",
    );
  });

  it("should_mark_a_field_optional_only_when_it_can_be_left_empty", () => {
    expect(marksOptional(field("notes", "text", { required: false, nullable: true }))).toBe(true);
    expect(marksOptional(field("status", "enum", { required: false, default: "backlog" }))).toBe(
      false,
    );
    expect(
      marksOptional(field("due_on", "date", { required: false, nullable: true, default: null })),
    ).toBe(true);
    expect(marksOptional(field("name", "string"))).toBe(false);
  });

  it("should_keep_a_color_with_the_name_it_belongs_to", () => {
    const sections = formSections(
      [field("name", "text"), field("color", "enum", { enumValues: ["red", "blue"] })],
      "name",
    );

    expect(sections.map((section) => [section.id, section.fields.map(({ name }) => name)])).toEqual(
      [["identity", ["name", "color"]]],
    );
  });

  it("should_keep_short_text_on_one_line_and_long_text_in_a_text_area", () => {
    expect(isMultiline(field("name", "text"))).toBe(false);
    expect(isMultiline(field("label_name", "text"))).toBe(false);
    expect(isMultiline(field("title", "text"))).toBe(false);
    expect(isMultiline(field("description", "text"))).toBe(true);
    expect(isMultiline(field("notes", "text"))).toBe(true);
    expect(isMultiline(field("summary", "string", { constraints: { maxLength: 500 } }))).toBe(true);
    expect(isMultiline(field("bio", "text", { constraints: { maxLength: 80 } }))).toBe(false);
    expect(isMultiline(field("name", "string"))).toBe(false);
  });

  it("should_keep_255_character_names_and_keys_on_one_line_when_bodies_wrap", () => {
    const varchar = { constraints: { maxLength: 255 } };
    expect(isMultiline(field("title", "string", varchar))).toBe(false);
    expect(isMultiline(field("name", "text", varchar))).toBe(false);
    expect(isMultiline(field("version_key", "string", varchar))).toBe(false);
    expect(isMultiline(field("description", "string", varchar))).toBe(true);
    expect(isMultiline(field("title", "string", { constraints: { maxLength: 256 } }))).toBe(true);
    expect(fieldSize(field("title", "string", varchar))).toBe("wide");
  });

  it("should_keep_a_field_on_one_line_when_its_format_says_line", () => {
    const line = { format: "line" } as const;
    expect(
      isMultiline(field("usage_basis", "text", { ...line, constraints: { maxLength: 10000 } })),
    ).toBe(false);
    expect(isMultiline(field("name", "string", { ...line, constraints: { maxLength: 512 } }))).toBe(
      false,
    );
    expect(isMultiline(field("description", "text", line))).toBe(false);
    expect(fieldSize(field("description", "text", line))).toBe("wide");
  });

  it("should_size_fields_by_their_content", () => {
    expect(fieldSize(field("description", "text"))).toBe("full");
    expect(fieldSize(field("name", "text"))).toBe("wide");
    expect(fieldSize(field("email", "email"))).toBe("medium");
    expect(fieldSize(field("starts_at", "datetime"))).toBe("medium");
    expect(fieldSize(field("price", "money"))).toBe("short");
    expect(fieldSize(field("due_on", "date"))).toBe("short");
    expect(fieldSize(field("color", "string"))).toBe("short");
    expect(fieldSize(field("color", "enum", { enumValues: ["red", "blue"] }))).toBe("short");
    expect(fieldSize(field("sku", "string"))).toBe("short");
  });
});

describe("declared form sections", () => {
  const group: readonly FieldDef[] = [
    field("name", "string"),
    field("rush_price", "money"),
    field("rush_label", "string"),
    field("report_price", "money"),
    field("report_label", "string"),
  ];

  it("should_group_the_rest_by_kind_and_then_the_declared_fields_in_order", () => {
    const sections = formSections(group, "name", [
      { title: "Rush", fields: ["rush_price", "rush_label"] },
      { title: "Report", fields: ["report_price", "report_label", "missing"] },
    ]);

    expect(sections.map((section) => section.fields.map((entry) => entry.name))).toEqual([
      ["name"],
      ["rush_price", "rush_label"],
      ["report_price", "report_label"],
    ]);
    expect(sectionTitle(sections[1]!, ["Rush price"], "en", noun, more)).toBe("Rush");
  });

  it("should_keep_a_declared_pair_as_one_row_of_the_section", () => {
    const sections = formSections(group, "name", [
      { title: "Rush", fields: [["rush_price", "rush_label"], "report_price"] },
    ]);

    const removal = sections.find((section) => section.label === "Rush");
    expect(removal?.rows.map((row) => row.map((entry) => entry.name))).toEqual([
      ["rush_price", "rush_label"],
      ["report_price"],
    ]);
    expect(sections.flatMap((section) => section.fields.map((entry) => entry.name))).toEqual([
      "name",
      "report_label",
      "rush_price",
      "rush_label",
      "report_price",
    ]);
  });
});
