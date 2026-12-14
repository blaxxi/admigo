import { labelFromName } from "@admigo/core/primitives";
import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, OperationDef, Query, ResourceDef } from "@admigo/core";
import type { DataAdapter, InvokeInput } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;
type FilterOp = Query["filters"][number]["op"];

const OPERATIONS = { list: true, get: true, create: false, update: false, delete: false } as const;
const RULES = "price-lists.index";

function field(name: string, extra: Partial<FieldDef> = {}): FieldDef {
  return {
    name,
    type: "integer",
    label: name,
    nullable: true,
    readOnly: true,
    required: false,
    filterOps: ["eq"],
    ...extra,
  };
}

const priceLists = {
  options: {
    kind: "operation",
    operationId: RULES,
    path: "data",
    valueField: "id",
    labelField: "title",
    dependsOn: { field: "product_id", param: "product" },
  },
} as const;

const editions = {
  options: {
    kind: "operation",
    operationId: RULES,
    path: "data[].product_versions[]",
    valueField: "id",
    labelField: "name",
    dependsOn: { field: "product_id", param: "product" },
  },
} as const;

const sources: ResourceDef = {
  name: "sources",
  label: "Sources",
  path: "sources",
  idField: "id",
  titleField: "title",
  fields: [
    field("id"),
    field("title", { type: "string", filterOps: [] }),
    field("product_id"),
    field("price_list_id", priceLists),
    field("edition_id", editions),
  ],
  operations: OPERATIONS,
};

function withEdition(edition: Partial<FieldDef>): ResourceDef {
  return {
    ...sources,
    fields: sources.fields.map((own) =>
      own.name === "edition_id" ? field("edition_id", edition) : own,
    ),
  };
}

const rulesIndex: OperationDef = {
  id: RULES,
  method: "get",
  path: "/products/{product}/price-lists",
  label: "List price lists",
  tags: [],
  scope: "other",
  params: [{ name: "product", in: "path", required: true, field: field("product") }],
};

const PRICE_LISTS: Readonly<Record<string, readonly Row[]>> = {
  "1": [
    { id: 10, title: "Base prices", product_versions: [{ id: 100, name: "First edition" }] },
    {
      id: 11,
      title: "Wholesale prices",
      product_versions: [
        { id: 100, name: "First edition" },
        { id: 101, name: "Second edition" },
      ],
    },
  ],
  "2": [{ id: 20, title: "Retail prices", product_versions: [] }],
};

const SOURCES: readonly Row[] = [
  { id: 1, title: "Manual", product_id: 1, price_list_id: 10, edition_id: 100 },
];

const PRODUCTS: readonly Row[] = [{ id: 1, name: "Oak Nook" }];

function matches(row: Row, query: Query): boolean {
  return query.filters.every((filter) => String(row[filter.field]) === String(filter.value));
}

const formEditions: Partial<FieldDef> = {
  options: { kind: "record", from: "price_list_id", path: "product_versions", labelField: "name" },
  surfaces: { filter: { options: editions.options } },
};

const products: ResourceDef = {
  name: "products",
  label: "Products",
  path: "products",
  idField: "id",
  titleField: "name",
  fields: [field("id"), field("name", { type: "string", filterOps: [] })],
  operations: OPERATIONS,
  relations: [
    {
      name: "sources",
      label: "Sources",
      resource: "sources",
      foreignKey: "product_id",
      kind: "hasMany",
      filters: true,
    },
  ],
};

function catalog(
  edition: Partial<FieldDef> = editions,
  ops: readonly FilterOp[] = ["eq"],
): {
  readonly admin: Admin;
  readonly asked: InvokeInput[];
  readonly listed: Query[];
} {
  const asked: InvokeInput[] = [];
  const listed: Query[] = [];
  const adapter: DataAdapter = {
    capabilities: () => ({
      getMany: "fanout",
      bulk: "none",
      selectAllMatching: false,
      search: false,
      cursor: false,
      total: true,
      filterOps: ops,
    }),
    list: async (def, query) => {
      listed.push(query);
      const items =
        def.name === "products" ? PRODUCTS : SOURCES.filter((row) => matches(row, query));
      return { items, total: items.length };
    },
    get: async (def) => (def.name === "products" ? PRODUCTS[0] : SOURCES[0]) ?? {},
    invoke: async (_operation, input = {}) => {
      asked.push(input);
      return { data: PRICE_LISTS[String(input.path?.["product"])] ?? [] };
    },
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: [withOps(withEdition(edition), ops), products],
    operations: [rulesIndex],
  });
  return { admin: createAdmin(config, { adapter }), asked, listed };
}

function withOps(def: ResourceDef, ops: readonly FilterOp[]): ResourceDef {
  return {
    ...def,
    fields: def.fields.map((own) =>
      own.name === "product_id" ? { ...own, filterOps: [...ops] } : own,
    ),
  };
}

function chipText(name: string): string | undefined {
  return (
    document.querySelector(`[role="group"][aria-label^="${labelFromName(name)} "]`)?.textContent ??
    undefined
  );
}

describe("list filters with options from a source", () => {
  it("should_name_the_picked_options_of_the_active_parent_filter", async () => {
    const { admin, asked } = catalog();
    await renderShell("/sources?product_id=1&price_list_id=11&edition_id=101", { admin });

    await expect.poll(() => chipText("price_list_id")).toContain("Wholesale prices");
    await expect.poll(() => chipText("edition_id")).toContain("Second edition");
    expect(asked).toContainEqual({ path: { product: 1 } });
  });

  it("should_scope_options_by_every_filter_they_depend_on", async () => {
    const { admin, asked } = catalog({
      options: {
        ...editions.options,
        dependsOn: [
          { field: "product_id", param: "product" },
          { field: "price_list_id", param: "price_list" },
        ],
      },
    });
    await renderShell("/sources?product_id=1&price_list_id=11&edition_id=101", { admin });

    await expect.poll(() => chipText("edition_id")).toContain("Second edition");
    expect(asked).toContainEqual({ path: { product: 1 }, query: { price_list: 11 } });
  });

  it("should_load_options_without_waiting_for_an_optional_dependency", async () => {
    const { admin, asked } = catalog({
      options: {
        ...editions.options,
        dependsOn: [
          { field: "product_id", param: "product" },
          { field: "price_list_id", param: "price_list", optional: true },
        ],
      },
    });
    await renderShell("/sources?product_id=1&edition_id=101", { admin });

    await expect.poll(() => chipText("edition_id")).toContain("Second edition");
    expect(asked).toContainEqual({ path: { product: 1 } });
  });

  it("should_list_each_nested_option_once", async () => {
    const { admin } = catalog();
    const { screen } = await renderShell("/sources?product_id=1&edition_id=100", { admin });

    await expect.poll(() => chipText("edition_id")).toContain("First edition");
    await screen.getByRole("button", { name: "First edition" }).click();
    await expect.element(screen.getByRole("option", { name: "Second edition" })).toBeVisible();
    expect(screen.getByRole("option", { name: "First edition" }).elements()).toHaveLength(1);
  });

  it("should_drop_the_dependent_filters_when_their_parent_is_removed", async () => {
    const { admin } = catalog();
    const { screen } = await renderShell("/sources?product_id=1&price_list_id=11", { admin });

    await expect.poll(() => chipText("price_list_id")).toContain("Wholesale prices");
    await screen.getByRole("button", { name: "Product ID filter options" }).click();
    await screen.getByRole("menuitem", { name: "Remove filter" }).click();

    await expect.poll(() => chipText("price_list_id")).toBeUndefined();
    await expect.poll(() => chipText("product_id")).toBeUndefined();
  });

  it("should_take_the_filter_options_of_the_filter_surface", async () => {
    const { admin } = catalog(formEditions);
    await renderShell("/sources?product_id=1&edition_id=101", { admin });

    await expect.poll(() => chipText("edition_id")).toContain("Second edition");
  });

  it("should_scope_a_related_list_filter_by_its_parent_record", async () => {
    const { admin, asked } = catalog();
    await renderShell("/products/1?price_list_id=11", { admin });

    await expect.poll(() => chipText("price_list_id")).toContain("Wholesale prices");
    expect(asked.map((input) => String(input.path?.["product"]))).toContain("1");
  });

  it("should_offer_no_duplicate_or_negate_on_a_filter_the_backend_takes_as_one_value", async () => {
    const { admin } = catalog();
    const { screen } = await renderShell("/sources?product_id=1", { admin });

    await screen.getByRole("button", { name: "Product ID filter options" }).click();

    await expect.element(screen.getByRole("menuitem", { name: "Remove filter" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Duplicate" }).query()).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Negate" }).query()).toBeNull();
  });

  it("should_negate_a_filter_into_its_inverse_operator", async () => {
    const { admin, listed } = catalog(editions, ["eq", "neq"]);
    const { screen } = await renderShell("/sources?product_id=1", { admin });

    await screen.getByRole("button", { name: "Product ID filter options" }).click();
    await screen.getByRole("menuitem", { name: "Negate" }).click();

    await expect
      .poll(() => listed.at(-1)?.filters)
      .toEqual([{ field: "product_id", op: "neq", value: 1 }]);
  });

  it("should_label_and_pick_a_text_filter_from_its_filter_surface_options", async () => {
    const { admin } = catalog({
      type: "string",
      filterParams: { eq: "edition" },
      surfaces: { filter: { options: editions.options } },
    });
    const { screen } = await renderShell("/sources?product_id=1&edition_id=101", { admin });

    await expect.poll(() => chipText("edition_id")).toContain("Second edition");
    await screen.getByRole("button", { name: "Second edition" }).click();
    await expect.element(screen.getByRole("option", { name: "First edition" })).toBeVisible();
  });

  it("should_link_a_related_row_through_its_parent_record", async () => {
    const { admin } = catalog({
      ...editions,
      link: {
        label: "Open product",
        to: { resource: "products", id: "{$parent.id}", tab: "sources" },
      },
    });
    const { screen } = await renderShell("/products/1", { admin });

    await expect
      .element(screen.getByRole("link", { name: "Open product" }))
      .toHaveAttribute("href", "/products/1?tab=sources");
  });
});
