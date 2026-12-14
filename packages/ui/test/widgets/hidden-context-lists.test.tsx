import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, ConfigOverrides, FieldDef, Query, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { RecordLayout } from "../../src";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const OPERATIONS = { list: true, get: true, create: false, update: false, delete: false } as const;
const ATTEMPT = "Asked about setup";
const NOTE = "Box insert is loose";
const REVISION = "Second printing";
const OWN = "Teaching script";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: true, required: false, ...extra };
}

const productKey = field("product_id", "relation", {
  filterOps: ["eq"],
  relation: { resource: "products", kind: "belongsTo", embedding: "id" },
});

function child(name: string, title: string): ResourceDef {
  return {
    name,
    label: name,
    path: name,
    idField: "id",
    titleField: title,
    fields: [field("id", "integer"), field(title, "string"), productKey],
    operations: OPERATIONS,
  };
}

const RESOURCES: readonly ResourceDef[] = [
  {
    name: "products",
    label: "Products",
    path: "products",
    idField: "id",
    titleField: "name",
    fields: [field("id", "integer"), field("name", "string")],
    operations: OPERATIONS,
  },
  child("guides", "title"),
  child("attempts", "question"),
  child("notes", "body"),
];

const guideKey = field("guide_id", "relation", {
  filterOps: ["eq"],
  relation: { resource: "guides", kind: "belongsTo", embedding: "id" },
});

const REVISIONS: ResourceDef = {
  name: "revisions",
  label: "Revisions",
  path: "revisions",
  idField: "id",
  titleField: "note",
  fields: [field("id", "integer"), field("note", "string")],
  operations: OPERATIONS,
};

const DECLARED: readonly ResourceDef[] = [
  ...RESOURCES.map((resource) =>
    resource.name === "guides"
      ? {
          ...resource,
          relations: [
            {
              name: "revisions",
              label: "Revisions",
              resource: "revisions",
              foreignKey: "guide_id",
              kind: "hasMany" as const,
            },
          ],
        }
      : resource,
  ),
  REVISIONS,
];

const NAMESAKE: readonly ResourceDef[] = DECLARED.map((resource) =>
  resource.name === "guides"
    ? {
        ...resource,
        relations: (resource.relations ?? []).map((relation) => ({
          ...relation,
          name: "attempts",
        })),
      }
    : resource,
);

const INFERRED: readonly ResourceDef[] = [
  ...RESOURCES,
  { ...REVISIONS, fields: [...REVISIONS.fields, guideKey] },
];

const TABLES: Readonly<Record<string, readonly Row[]>> = {
  products: [{ id: 1, name: "River Lamp" }],
  guides: [{ id: 1, title: "First-time teaching", product_id: 1 }],
  attempts: [{ id: 7, question: ATTEMPT, product_id: 1 }],
  notes: [{ id: 8, body: NOTE, product_id: 1 }],
  revisions: [{ id: 3, note: REVISION, guide_id: 1 }],
};

function matches(row: Row, query: Query): boolean {
  return query.filters.every((filter) => String(row[filter.field]) === String(filter.value));
}

function catalog(
  hidden: boolean,
  resources: readonly ResourceDef[] = RESOURCES,
  overrides: ConfigOverrides = {},
): Admin {
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: true,
      filterOps: ["eq"],
    }),
    list: async (def, query) => {
      const items = (TABLES[def.name] ?? []).filter((row) => matches(row, query));
      return { items, total: items.length };
    },
    get: async (def, id) => {
      const row = (TABLES[def.name] ?? []).find(
        (candidate) => String(candidate["id"]) === String(id),
      );
      if (row === undefined) throw new Error(`No ${def.name} ${String(id)}.`);
      return row;
    },
  };
  const config = resolveConfig(
    { version: 1, dataSource: { kind: "memory", baseUrl: "memory:" }, resources },
    hidden ? { resources: { guides: { relations: { attempts: { hidden: true } } } } } : overrides,
  );
  return createAdmin(config, { adapter });
}

describe("lists a record page shows from the record it points at", () => {
  it("should_show_the_lists_of_the_pointed_record_by_default", async () => {
    const { screen } = await renderShell("/guides/1", { admin: catalog(false) });

    await expect.element(screen.getByText(ATTEMPT)).toBeVisible();
    await expect.element(screen.getByText(NOTE)).toBeVisible();
  });

  it("should_leave_out_a_list_the_record_page_hides", async () => {
    const { screen } = await renderShell("/guides/1", { admin: catalog(true) });

    await expect.element(screen.getByText(NOTE)).toBeVisible();
    expect(screen.getByText(ATTEMPT).query()).toBeNull();
  });

  it("should_not_borrow_lists_when_the_record_hides_a_declared_list_of_its_own", async () => {
    const { screen } = await renderShell("/guides/1", {
      admin: catalog(false, DECLARED, {
        resources: { guides: { relations: { revisions: { hidden: true } } } },
      }),
    });

    await expect.element(screen.getByText("First-time teaching").first()).toBeVisible();
    expect(screen.getByText(REVISION).query()).toBeNull();
    expect(screen.getByText(ATTEMPT).query()).toBeNull();
    expect(screen.getByText(NOTE).query()).toBeNull();
  });

  it("should_not_borrow_lists_when_the_record_hides_an_inferred_list_of_its_own", async () => {
    const { screen } = await renderShell("/guides/1", {
      admin: catalog(false, INFERRED, {
        resources: { guides: { relations: { revisions_guide_id: { hidden: true } } } },
      }),
    });

    await expect.element(screen.getByText("First-time teaching").first()).toBeVisible();
    expect(screen.getByText(REVISION).query()).toBeNull();
    expect(screen.getByText(ATTEMPT).query()).toBeNull();
    expect(screen.getByText(NOTE).query()).toBeNull();
  });

  it("should_not_borrow_lists_when_the_record_page_adds_its_own_section", async () => {
    const { screen } = await renderShell("/guides/1", {
      admin: catalog(false),
      sections: { guides: { add: [{ id: "script", title: OWN, render: () => <p>{OWN}</p> }] } },
    });

    await expect.element(screen.getByText(OWN).first()).toBeVisible();
    expect(screen.getByText(ATTEMPT).query()).toBeNull();
    expect(screen.getByText(NOTE).query()).toBeNull();
  });

  it("should_not_borrow_lists_on_a_custom_record_page_with_its_own_header", async () => {
    const { screen } = await renderShell("/script", {
      admin: catalog(false),
      pages: [
        {
          path: "/script",
          element: <RecordLayout resource="guides" id="1" header={<p>{OWN}</p>} />,
        },
      ],
    });

    await expect.element(screen.getByText(OWN).first()).toBeVisible();
    expect(screen.getByText(ATTEMPT).query()).toBeNull();
    expect(screen.getByText(NOTE).query()).toBeNull();
  });

  it("should_not_borrow_lists_when_the_hidden_own_list_is_named_like_a_borrowed_one", async () => {
    const { screen } = await renderShell("/guides/1", {
      admin: catalog(false, NAMESAKE, {
        resources: { guides: { relations: { attempts: { hidden: true } } } },
      }),
    });

    await expect.element(screen.getByText("First-time teaching").first()).toBeVisible();
    expect(screen.getByText(REVISION).query()).toBeNull();
    expect(screen.getByText(NOTE).query()).toBeNull();
  });
});
