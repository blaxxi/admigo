import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, Query, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { vi } from "vitest";
import { RecordForm } from "../../src/features/edit-record";
import type { RecordFormProps } from "../../src/features/edit-record/ui/record-form";
import { renderShell } from "../shell";

type Row = Readonly<Record<string, unknown>>;

const OPERATIONS = { list: true, get: true, create: true, update: true, delete: false } as const;

function field(name: string, extra: Partial<FieldDef> = {}): FieldDef {
  return {
    name,
    type: "integer",
    label: name,
    nullable: true,
    readOnly: false,
    required: false,
    ...extra,
  };
}

function resource(name: string, fields: readonly FieldDef[], idField = "id"): ResourceDef {
  return {
    name,
    label: name,
    path: name,
    idField,
    titleField: "name",
    fields: [field(idField, { readOnly: true, filterOps: ["eq"] }), ...fields],
    operations: OPERATIONS,
  };
}

export const VERSIONS = [
  { id: 100, name: "First edition" },
  { id: 101, name: "Second edition" },
];
export const PRODUCTS: readonly Row[] = [
  { id: 1, slug: "lamp", name: "Lamp", versions: VERSIONS, price_lists: [] as Row[] },
  { id: 2, slug: "armchair", name: "Armchair", versions: [] },
];
const PRICE_LISTS: readonly Row[] = [
  {
    id: 10,
    product_id: 1,
    name: "Base prices",
    is_default: false,
    product_versions: [VERSIONS[0]],
  },
  { id: 11, product_id: 1, name: "Wholesale prices", is_default: true, product_versions: VERSIONS },
  { id: 20, product_id: 2, name: "Retail prices", is_default: true, product_versions: [] },
];

export const LAMP = { ...PRODUCTS[0], price_lists: PRICE_LISTS.slice(0, 2) };

const products = resource("products", [
  field("slug", { type: "string", filterOps: ["eq"] }),
  field("name", { type: "string" }),
]);
const priceLists = resource("price-lists", [
  field("product_id", { filterOps: ["eq"] }),
  field("name", { type: "string" }),
]);
const guides = resource("guides", [
  field("product_slug", {
    type: "relation",
    relation: { resource: "products", kind: "belongsTo", key: "slug" },
  }),
  field("price_list_id", {
    options: {
      kind: "resource",
      resource: "price-lists",
      labelField: "name",
      dependsOn: { field: "$picked.product_slug.id", filterField: "product_id" },
    },
  }),
  field("default_price_list_id", {
    options: {
      kind: "record",
      path: "price_lists",
      labelField: "name",
      preselectWhen: { field: "is_default", op: "eq", value: true },
    },
  }),
  field("edition_id", {
    options: {
      kind: "record",
      from: "price_list_id",
      path: "product_versions",
      labelField: "name",
    },
  }),
  field("version_id", {
    options: { kind: "record", path: "versions", labelField: "name" },
  }),
  field("version_ids", {
    type: "list",
    items: field("version_ids", { required: true, nullable: false }),
    options: { kind: "record", path: "versions", labelField: "name" },
  }),
  field("pages", {
    type: "list",
    items: field("pages", { required: true, nullable: false }),
    options: {
      kind: "static",
      options: Array.from({ length: 12 }, (_, index) => ({
        value: index + 1,
        label: `Page ${String(index + 1)}`,
      })),
    },
  }),
]);

const entries = resource("entries", [
  field("kind", {
    type: "enum",
    enumValues: ["top_up", "opening"],
    required: true,
    nullable: false,
    default: "top_up",
  }),
  field("amount", {
    type: "number",
    required: true,
    nullable: false,
    description: "Credit you bought on the date.",
    constraints: { minimum: 0 },
    constraintsWhen: [
      { when: { field: "kind", op: "eq", value: "top_up" }, constraints: { exclusiveMinimum: 0 } },
    ],
    descriptionWhen: [
      {
        when: { field: "kind", op: "eq", value: "opening" },
        text: "Credit left at the start of the date.",
      },
    ],
  }),
]);

function matches(row: Row, query: Query): boolean {
  return query.filters.every((filter) => String(row[filter.field]) === String(filter.value));
}

const TABLES: Readonly<Record<string, readonly Row[]>> = {
  products: PRODUCTS,
  "price-lists": PRICE_LISTS,
  guides: [],
  entries: [],
};

export function catalog(): Admin {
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
    get: async (def, id) =>
      (TABLES[def.name] ?? []).find((row) => String(row["id"]) === String(id)) ?? {},
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [products, priceLists, guides, entries],
  });
  return createAdmin(config, { adapter });
}

export function renderForm(admin: Admin, extra: Partial<RecordFormProps> = {}, name = "guides") {
  const form = admin.resource(name).form("create");
  return renderShell("/form", {
    admin,
    pages: [
      {
        path: "/form",
        element: (
          <RecordForm
            form={form}
            resource={name}
            layout="dialog"
            fieldLabel={(def) => def.label}
            enumLabel={(_def, value) => String(value)}
            submitLabel="Create"
            onSubmit={vi.fn(async () => undefined)}
            {...extra}
          />
        ),
      },
    ],
  });
}
