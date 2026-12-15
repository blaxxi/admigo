import type { ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { availableColumns } from "../../src/widgets/resource-table/model/columns";
import type { ColumnSpec, Row } from "../../src/widgets/resource-table/model/columns";
import { demotedColumnIds, namingRelation } from "../../src/widgets/resource-table/model/density";

const ROWS = 20;
const FILLED_SPARSE = 1;
const FILLED_AT_LIMIT = 2;

function column(id: string): ColumnSpec {
  return {
    id,
    field: {
      name: id,
      type: "string",
      label: id,
      nullable: true,
      readOnly: false,
      required: false,
    },
    kind: id === "name" ? "primary" : "text",
    sortable: true,
    read: (row: Row) => row[id],
  };
}

function rows(filled: Readonly<Record<string, number>>): Row[] {
  return Array.from({ length: ROWS }, (_, index) =>
    Object.fromEntries(
      Object.entries(filled).map(([id, count]) => [id, index < count ? `value ${index}` : null]),
    ),
  );
}

describe("column density", () => {
  it("should_mark_a_column_sparse_when_more_than_90_percent_of_rows_are_empty", () => {
    const columns = [column("name"), column("due"), column("note")];

    const sparse = demotedColumnIds(
      columns,
      rows({ name: 0, due: FILLED_SPARSE, note: FILLED_AT_LIMIT }),
    );

    expect([...sparse]).toEqual(["due"]);
  });

  it("should_treat_blank_strings_and_empty_lists_as_empty", () => {
    const columns = [column("name"), column("tags")];
    const data = Array.from({ length: ROWS }, (_, index) => ({
      name: "x",
      tags: index % 2 === 0 ? "" : [],
    }));

    expect([...demotedColumnIds(columns, data)]).toEqual(["tags"]);
  });

  it("should_never_hide_the_first_column_or_judge_an_empty_page", () => {
    const columns = [column("name"), column("due")];

    expect([...demotedColumnIds(columns, rows({ name: 0, due: 0 }))]).toEqual(["due"]);
    expect([...demotedColumnIds(columns, [])]).toEqual([]);
  });

  it("should_mark_a_relation_count_column_sparse_when_every_row_counts_zero", () => {
    const counts: ColumnSpec = { ...column("comments"), kind: "number", emptyAtZero: true };
    const data = Array.from({ length: ROWS }, () => ({ name: "x", comments: 0 }));

    expect([...demotedColumnIds([column("name"), counts], data)]).toEqual(["comments"]);
  });

  it("should_keep_a_plain_number_column_whose_values_are_zero", () => {
    const stock: ColumnSpec = { ...column("stock"), kind: "number" };
    const data = Array.from({ length: ROWS }, () => ({ name: "x", stock: 0 }));

    expect([...demotedColumnIds([column("name"), stock], data)]).toEqual([]);
  });
});

describe("count columns", () => {
  it("should_judge_a_count_column_empty_at_zero_when_almost_every_row_counts_none", () => {
    const def: ResourceDef = {
      name: "products",
      label: "Products",
      path: "/products",
      idField: "id",
      fields: [
        {
          name: "id",
          type: "integer",
          label: "Id",
          nullable: false,
          readOnly: true,
          required: true,
        },
        {
          name: "name",
          type: "string",
          label: "Name",
          nullable: false,
          readOnly: false,
          required: true,
        },
        {
          name: "sales_count",
          type: "integer",
          label: "Sales",
          nullable: false,
          readOnly: true,
          required: true,
        },
        {
          name: "min_seats",
          type: "integer",
          label: "Min",
          nullable: false,
          readOnly: true,
          required: true,
        },
      ],
      operations: { list: true, get: true, create: false, update: false, delete: false },
    };
    const columns = availableColumns(def, {});
    const data = Array.from({ length: ROWS }, (_, index) => ({
      id: index,
      name: `Product ${String(index)}`,
      sales_count: index === 0 ? 3 : 0,
      min_seats: 0,
    }));

    expect([...demotedColumnIds(columns, data)]).toEqual(["sales_count"]);
  });
});

describe("constant columns", () => {
  const MANY = 12;
  const FEW = 5;

  function constantRows(count: number): Row[] {
    return Array.from({ length: count }, (_, index) => ({
      name: `row ${index}`,
      google: false,
      plan: index % 2 === 0 ? "free" : "pro",
    }));
  }

  it("should_demote_a_column_that_holds_one_value_on_every_row_of_a_long_page", () => {
    const columns = [column("name"), column("google"), column("plan")];

    expect([...demotedColumnIds(columns, constantRows(MANY))]).toEqual(["google"]);
  });

  it("should_keep_a_constant_column_on_a_short_page", () => {
    const columns = [column("name"), column("google"), column("plan")];

    expect([...demotedColumnIds(columns, constantRows(FEW))]).toEqual([]);
  });
});

describe("columns the title already shows", () => {
  function def(fields: ResourceDef["fields"], titleField?: string): ResourceDef {
    return {
      name: "readings",
      label: "Readings",
      path: "/readings",
      idField: "id",
      fields,
      operations: { list: true, get: false, create: false, update: false, delete: false },
      ...(titleField === undefined ? {} : { titleField }),
    };
  }

  function plain(name: string, type: ResourceDef["fields"][number]["type"]) {
    return { name, type, label: name, nullable: true, readOnly: true, required: false };
  }

  it("should_demote_the_relation_that_names_rows_without_a_title", () => {
    const readings = def([
      plain("id", "string"),
      plain("adminEmail", "email"),
      {
        ...plain("chatId", "relation"),
        relation: { resource: "chats", kind: "belongsTo" as const },
      },
    ]);
    const columns = availableColumns(readings, {});
    const data = [{ id: "a1b2c3d4-0000-4000-8000-000000000001", adminEmail: "x", chatId: "c1" }];

    expect([...demotedColumnIds(columns, data, readings)]).toContain("chatId");
    expect(namingRelation(readings, data)).toBe("chatId");
  });

  it("should_demote_the_kind_that_already_names_rows_by_kind_and_day", () => {
    const calls = def([
      plain("id", "string"),
      plain("cost", "number"),
      plain("kind", "string"),
      plain("createdAt", "datetime"),
    ]);
    const columns = availableColumns(calls, {});
    const data = [
      { id: "p1", cost: 1, kind: "brief_parse", createdAt: "2026-12-06T10:00:00Z" },
      { id: "p2", cost: 2, kind: "route_plan", createdAt: "2026-12-06T11:00:00Z" },
    ];

    expect([...demotedColumnIds(columns, data, calls)]).toContain("kind");
  });

  it("should_keep_a_sparse_person_name_when_the_title_is_an_email", () => {
    const accounts = def(
      [plain("id", "string"), plain("email", "email"), plain("name", "string")],
      "email",
    );
    const columns = availableColumns(accounts, {});
    const data = Array.from({ length: 20 }, (_, index) => ({
      id: String(index),
      email: `p${String(index)}@x.test`,
      name: index === 0 ? "Dana" : "",
    }));

    expect([...demotedColumnIds(columns, data, accounts)]).not.toContain("name");
  });

  it("should_demote_the_source_field_when_the_title_repeats_its_text", () => {
    const products = def(
      [
        plain("id", "integer"),
        { ...plain("name", "translatable"), locales: ["en", "de"] },
        plain("display_name", "string"),
        plain("sku", "string"),
      ],
      "display_name",
    );
    const columns = availableColumns(products, {});
    const data = ["Halo desk lamp", "Linen shade"].map((title, index) => ({
      id: index,
      name: { en: title, de: `${title} DE` },
      display_name: title,
      sku: `SKU-${String(index)}`,
    }));

    const demoted = [...demotedColumnIds(columns, data, products)];

    expect(demoted).toContain("name");
    expect(demoted).not.toContain("sku");
  });

  it("should_keep_a_field_whose_text_differs_from_the_title_on_some_rows", () => {
    const people = def([
      plain("id", "integer"),
      plain("name", "string"),
      plain("nickname", "string"),
    ]);
    const columns = availableColumns(people, {});
    const data = [
      { id: 1, name: "Dana Scully", nickname: "Dana Scully" },
      { id: 2, name: "Fox Mulder", nickname: "Spooky" },
    ];

    expect([...demotedColumnIds(columns, data, people)]).not.toContain("nickname");
  });

  it("should_demote_the_source_field_when_the_title_is_a_formatted_variant_of_it", () => {
    const parcels = def(
      [plain("id", "integer"), plain("code", "string"), plain("label", "string")],
      "label",
    );
    const columns = availableColumns(parcels, {});
    const data = ["Berlin hub", "Lisbon depot"].map((code, index) => ({
      id: index,
      code,
      label: `${code} · parcel ${String(index)}`,
    }));

    expect([...demotedColumnIds(columns, data, parcels)]).toContain("code");
  });
});
