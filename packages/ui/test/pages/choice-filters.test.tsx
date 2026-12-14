import { labelFromName } from "@admigo/core/primitives";
import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, Query, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const OPERATIONS = { list: true, get: true, create: false, update: false, delete: false } as const;

function field(name: string, extra: Partial<FieldDef> = {}): FieldDef {
  return {
    name,
    type: "string",
    label: name,
    nullable: false,
    readOnly: true,
    required: false,
    filterOps: [],
    ...extra,
  };
}

const books: ResourceDef = {
  name: "books",
  label: "Books",
  path: "books",
  idField: "id",
  titleField: "title",
  fields: [
    field("id", { type: "integer" }),
    field("title"),
    field("status", {
      type: "enum",
      enumValues: ["complete", "rendering", "failed"],
      filterOps: ["in", "notIn"],
    }),
  ],
  operations: OPERATIONS,
};

const BOOKS: readonly Row[] = [
  { id: 1, title: "Cedar", status: "complete" },
  { id: 2, title: "Alder", status: "failed" },
];

function library(): { readonly admin: Admin; readonly asked: Query[] } {
  const asked: Query[] = [];
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: true,
      filterOps: ["in", "notIn"],
    }),
    list: async (_def, query) => {
      asked.push(query);
      return { items: BOOKS, total: BOOKS.length };
    },
    get: async () => BOOKS[0] ?? {},
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [books],
    operations: [],
  });
  return { admin: createAdmin(config, { adapter }), asked };
}

function chipText(name: string): string | undefined {
  return (
    document.querySelector(`[role="group"][aria-label^="${labelFromName(name)} "]`)?.textContent ??
    undefined
  );
}

describe("choice filters that exclude values", () => {
  it("should_ask_for_rows_whose_value_is_none_of_the_picked", async () => {
    const { admin, asked } = library();
    await renderShell("/books?f.status.notIn=failed", { admin });

    await expect.poll(() => chipText("status")).toContain("is none of");
    expect(asked.map((query) => query.filters)).toContainEqual([
      { field: "status", op: "notIn", value: ["failed"] },
    ]);
  });

  it("should_keep_a_pinned_filter_in_the_bar_while_it_has_no_value", async () => {
    const { admin, asked } = library();
    await renderShell("/books", {
      admin,
      fields: { books: { status: { pinnedFilter: true } } },
    });

    await expect.poll(() => chipText("status")).toBeDefined();
    expect(asked.every((query) => query.filters.length === 0)).toBe(true);
  });
});
