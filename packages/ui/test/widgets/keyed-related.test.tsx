import { createAdmin, resolveConfig } from "@admigo/core";
import type { Admin, FieldDef, Query, ResourceDef } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import { describe, expect, it } from "vitest";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

type Row = Readonly<Record<string, unknown>>;

const OPERATIONS = { list: true, get: true, create: false, update: true, delete: false } as const;
const PRODUCT_ID = 3;
const SLUG = "river-port";
const HANDBOOK = "Base handbook";
const OTHER = "Unrelated handbook";
const PRODUCT = "River Lamp";
const SHORT_SLUG = "acme";
const KINDS = ["Account updates", "Upcoming invoices", "After sale"];
const LONG_PICK = "Armchair Classic: Series 1 (Blue edition)";
const PICKS = [
  { name: "Brass: Nightlight", cover: "https://example.com/brass.png" },
  { name: "Bookshelf: Oak with a Ladder", cover: "https://example.com/bookshelf.png" },
];

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: true, required: true, ...extra };
}

const products: ResourceDef = {
  name: "products",
  label: "Products",
  path: "products",
  idField: "slug",
  titleField: "name",
  fields: [
    field("id", "integer"),
    field("slug", "string", { filterOps: ["eq"] }),
    field("name", "string"),
  ],
  operations: OPERATIONS,
};

const keyField = field("product_id", "relation", {
  readOnly: false,
  filterOps: ["eq"],
  relation: { resource: "products", kind: "belongsTo", embedding: "id", key: "id" },
});

function sources(declared: boolean, extra: readonly FieldDef[]): readonly ResourceDef[] {
  const child: ResourceDef = {
    name: "sources",
    label: "Sources",
    path: "sources",
    idField: "id",
    titleField: "title",
    fields: [field("id", "integer"), field("title", "string"), keyField, ...extra],
    operations: OPERATIONS,
  };
  const parent: ResourceDef = declared
    ? {
        ...products,
        relations: [
          {
            name: "sources",
            label: "Sources",
            resource: "sources",
            foreignKey: "product_id",
            kind: "hasMany",
            ...(extra.length === 0
              ? {}
              : { columns: ["title", ...extra.map((added) => added.name)] }),
          },
        ],
      }
    : products;
  return [parent, child];
}

const TABLES: Readonly<Record<string, readonly Row[]>> = {
  products: [
    { id: 1, slug: "harbor-1", name: "Harbor One" },
    { id: PRODUCT_ID, slug: SLUG, name: PRODUCT },
    { id: 4, slug: SHORT_SLUG, name: "Acme" },
  ],
  sources: [
    {
      id: 1,
      title: HANDBOOK,
      product_id: PRODUCT_ID,
      kinds: KINDS,
      state: "active",
      opened_at: "2025-10-02T22:31:00Z",
      closed_at: "2025-11-08T22:31:00Z",
      picks: PICKS,
      pick_summary: { id: 7, name: LONG_PICK },
    },
    { id: 2, title: OTHER, product_id: 9 },
  ],
};

function matches(row: Row, query: Query): boolean {
  return query.filters.every((filter) => String(row[filter.field]) === String(filter.value));
}

function catalog(
  declared: boolean,
  extra: readonly FieldDef[] = [],
): { readonly admin: Admin; readonly seen: Query[] } {
  const seen: Query[] = [];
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
      if (def.name === "sources") seen.push(query);
      const items = (TABLES[def.name] ?? []).filter((row) => matches(row, query));
      return { items, total: items.length };
    },
    get: async (def, id) => {
      const row = (TABLES[def.name] ?? []).find(
        (candidate) => String(candidate[def.idField]) === String(id),
      );
      if (row === undefined) throw new Error(`No ${def.name} ${String(id)}.`);
      return row;
    },
  };
  const config = resolveConfig({
    version: 1,
    dataSource: { kind: "memory", baseUrl: "memory:" },
    resources: sources(declared, extra),
  });
  return { admin: createAdmin(config, { adapter }), seen };
}

describe("related lists keyed by another parent field", () => {
  it.each([
    ["declared", true],
    ["inferred", false],
  ])("should_list_the_children_by_the_key_they_hold_when_%s", async (_name, declared) => {
    const { admin, seen } = catalog(declared);
    const { screen } = await renderShell(`/products/${SLUG}`, { admin });

    await expect.element(screen.getByText(HANDBOOK)).toBeVisible();
    expect(screen.getByText(OTHER).query()).toBeNull();
    expect(
      seen.flatMap((query) => query.filters.filter((filter) => filter.field === "product_id")),
    ).not.toContainEqual(expect.objectContaining({ value: SLUG }));
  });
});

describe("parent values in related lists keyed by another parent field", () => {
  it("should_fill_parent_templates_from_the_parent_record", async () => {
    const { admin } = catalog(true, [
      field("product_label", "string", { derive: { template: "Prices of {$parent.name}" } }),
    ]);
    const { screen } = await renderShell(`/products/${SLUG}`, { admin });

    await expect.element(screen.getByText(`Prices of ${PRODUCT}`)).toBeVisible();
  });
});

describe("relations keyed by another field of the target", () => {
  it("should_name_the_keyed_record_in_the_filter_chip", async () => {
    const { admin } = catalog(true);
    const { screen } = await renderShell(`/sources?product_id=${PRODUCT_ID}`, { admin });

    await expect
      .poll(() => document.querySelector('[data-slot="relation-values"]')?.textContent)
      .toContain(PRODUCT);
    await expect.element(screen.getByText("Base handbook").first()).toBeVisible();
  });

  it("should_show_and_pick_the_keyed_record_in_the_form_picker", async () => {
    const { admin } = catalog(true);
    const { screen } = await renderShell("/sources/1/edit", { admin });

    const picker = screen.getByRole("button", { name: "Product ID" });
    await expect.element(picker.getByText(PRODUCT, { exact: true })).toBeVisible();
    await picker.click();
    await expect
      .element(screen.getByRole("option", { name: PRODUCT }))
      .toHaveAttribute("aria-selected", "true");
    await screen.getByRole("option", { name: "Harbor One" }).click();
    await expect.element(picker.getByText("Harbor One", { exact: true })).toBeVisible();
  });

  it("should_name_the_keyed_record_on_the_record_page", async () => {
    const { admin } = catalog(true);
    await renderShell("/sources/1", { admin });

    await expect
      .poll(() => document.querySelector('[data-slot="record-rail"]')?.textContent)
      .toContain(PRODUCT);
  });
});

describe("slug ids in the record header", () => {
  it("should_show_a_short_slug_without_the_number_sign", async () => {
    const { admin } = catalog(true);
    await renderShell(`/products/${SHORT_SLUG}`, {
      admin,
      records: { products: { header: ["slug"] } },
    });

    const line = () => document.querySelector('[data-slot="record-header-line"]');
    await expect.poll(() => line()?.textContent).toContain(SHORT_SLUG);
    expect(line()?.textContent).not.toContain(`#${SHORT_SLUG}`);
  });
});

describe("configured widths in related lists", () => {
  it("should_give_a_related_column_its_configured_width_and_its_whole_text", async () => {
    const wide = 320;
    const { admin } = catalog(true, [field("kinds", "list", { items: field("kind", "string") })]);
    const { screen } = await renderShell(`/products/${SLUG}`, {
      admin,
      viewport: { width: 1440, height: 900 },
      fields: { sources: { kinds: { as: "text", width: wide } } },
    });

    const text = screen.getByText(KINDS.join(" · "));
    await expect.element(text).toBeVisible();
    const header = document.querySelector<HTMLElement>('thead th[data-col="kinds"]');
    expect(header?.getBoundingClientRect().width ?? 0).toBeGreaterThanOrEqual(wide);
    const shown = text.element();
    expect(shown.scrollWidth).toBeLessThanOrEqual(shown.clientWidth);
  });
});

describe("joined lines in crowded related lists", () => {
  it("should_show_the_whole_joined_line_when_the_list_is_narrower_than_its_columns", async () => {
    const { admin } = catalog(true, [
      field("state", "enum", { enumValues: ["active", "left"] }),
      field("opened_at", "datetime"),
      field("closed_at", "datetime"),
      field("kinds", "list", { items: field("kind", "string") }),
    ]);
    const { screen } = await renderShell(`/products/${SLUG}`, {
      admin,
      viewport: { width: 1024, height: 900 },
      fields: { sources: { kinds: { as: "text" } } },
    });

    const text = screen.getByText(KINDS.join(" · "));
    await expect.element(text).toBeVisible();
    const shown = text.element();
    expect(shown.scrollWidth).toBeLessThanOrEqual(shown.clientWidth);
    expect(shown.scrollHeight).toBeLessThanOrEqual(shown.clientHeight);
  });
});

describe("item chips in crowded related lists", () => {
  it("should_wrap_whole_chips_onto_lines_when_the_list_is_narrower_than_its_columns", async () => {
    const { admin } = catalog(true, [
      field("state", "enum", { enumValues: ["active", "left"] }),
      field("opened_at", "datetime"),
      field("closed_at", "datetime"),
      field("picks", "list", {
        items: field("pick", "object", {
          fields: [field("name", "string"), field("cover", "image")],
        }),
      }),
    ]);
    const { screen } = await renderShell(`/products/${SLUG}`, {
      admin,
      viewport: { width: 1024, height: 900 },
      fields: { sources: { picks: { item: { title: "{name}", image: "{cover}" } } } },
    });

    for (const pick of PICKS) {
      const label = screen.getByText(pick.name, { exact: true });
      await expect.element(label).toBeVisible();
      const shown = label.element();
      expect(shown.scrollWidth).toBeLessThanOrEqual(shown.clientWidth);
    }
  });
});

describe("embedded record chips in list columns", () => {
  it("should_keep_the_whole_chip_name_in_a_crowded_list", async () => {
    const { admin } = catalog(true, [
      field("state", "enum", { enumValues: ["active", "left"] }),
      field("opened_at", "datetime"),
      field("closed_at", "datetime"),
      field("pick_summary", "object", {
        fields: [field("id", "integer"), field("name", "string")],
      }),
    ]);
    const { screen } = await renderShell(`/products/${SLUG}`, {
      admin,
      viewport: { width: 1024, height: 900 },
    });

    const label = screen.getByText(LONG_PICK, { exact: true });
    await expect.element(label).toBeVisible();
    const shown = label.element();
    expect(shown.scrollWidth).toBeLessThanOrEqual(shown.clientWidth);
  });
});

describe("children linked by their parent's title", () => {
  const READ = { list: true, get: false, create: false, update: false, delete: false } as const;
  const LISBON = "Lisbon in May";
  const ROME = "Rome in June";
  const trips: ResourceDef = {
    name: "trips",
    label: "Trips",
    path: "trips",
    idField: "id",
    titleField: "title",
    fields: [field("id", "string"), field("title", "string", { unique: true })],
    operations: { ...READ, get: true },
  };
  const groups: ResourceDef = {
    name: "telegram-chats",
    label: "Telegram groups",
    path: "telegram-chats",
    idField: "id",
    fields: [
      field("id", "string"),
      field("tripTitle", "string", { nullable: true, filterOps: ["eq"] }),
      field("status", "enum", { enumValues: ["on", "off"] }),
      field("plansToday", "integer"),
    ],
    operations: READ,
  };
  const rows: Readonly<Record<string, readonly Row[]>> = {
    trips: [
      { id: "t1", title: LISBON },
      { id: "t2", title: ROME },
    ],
    "telegram-chats": [
      { id: "g1", tripTitle: LISBON, status: "on", plansToday: 41 },
      { id: "g2", tripTitle: ROME, status: "off", plansToday: 73 },
    ],
  };

  function travel(extra: readonly Row[] = [], filterable = true): Admin {
    const linked: ResourceDef = filterable
      ? groups
      : {
          ...groups,
          fields: groups.fields.map((one) =>
            one.name === "tripTitle" ? field("tripTitle", "string", { nullable: true }) : one,
          ),
        };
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
        const all = [...(rows[def.name] ?? []), ...(def.name === "telegram-chats" ? extra : [])];
        const items = filterable ? all.filter((row) => matches(row, query)) : all;
        const page = query.page.kind === "offset" ? query.page : { page: 1, perPage: 100 };
        return {
          items: items.slice((page.page - 1) * page.perPage, page.page * page.perPage),
          total: items.length,
        };
      },
      get: async (def, id) => rows[def.name]?.find((row) => row["id"] === id) ?? {},
    };
    const config = resolveConfig({
      version: 1,
      dataSource: { kind: "memory", baseUrl: "memory:" },
      resources: [trips, linked],
    });
    return createAdmin(config, { adapter });
  }

  it("should_list_the_children_on_the_parent_record_by_its_title", async () => {
    const { screen } = await renderShell("/trips/t1", { admin: travel() });

    await expect.element(screen.getByRole("heading", { name: "Telegram groups" })).toBeVisible();
    await expect.element(screen.getByText("41", { exact: true })).toBeVisible();
    expect(screen.getByText("73", { exact: true }).query()).toBeNull();
  });

  it("should_page_in_place_when_the_list_cannot_filter_by_the_title", async () => {
    const more = Array.from({ length: 40 }, (_, index) => ({
      id: `x${String(index)}`,
      tripTitle: index % 2 === 0 ? LISBON : ROME,
      status: "on",
      plansToday: 100 + index,
    }));
    const { screen } = await renderShell("/trips/t1", { admin: travel(more, false) });

    await expect.element(screen.getByText("41", { exact: true })).toBeVisible();
    expect(screen.getByText("73", { exact: true }).query()).toBeNull();
    expect(screen.getByText("101", { exact: true }).query()).toBeNull();
    expect(screen.getByRole("link", { name: /View all/u }).query()).toBeNull();
  });
});

describe("children linked by a title two parents share", () => {
  const READ = { list: true, get: false, create: false, update: false, delete: false } as const;
  const LISBON = "Lisbon in June";
  const trips: ResourceDef = {
    name: "trips",
    label: "Trips",
    path: "trips",
    idField: "id",
    titleField: "title",
    fields: [field("id", "string"), field("title", "string")],
    operations: { ...READ, get: true },
  };
  const storage: ResourceDef = {
    name: "document-space",
    label: "Ticket storage",
    path: "document-space",
    idField: "id",
    fields: [
      field("id", "string"),
      field("tripTitle", "string", { filterOps: ["eq"] }),
      field("files", "integer"),
    ],
    operations: READ,
  };
  const rows: Readonly<Record<string, readonly Row[]>> = {
    trips: [
      { id: "t1", title: LISBON },
      { id: "t2", title: LISBON },
    ],
    "document-space": [{ id: "t1", tripTitle: LISBON, files: 41 }],
  };
  const linked = {
    resources: {
      "document-space": { parent: { resource: "trips", field: "tripTitle", key: "title" } },
    },
  } as const;

  function travel(overrides: typeof linked | undefined): Admin {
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
        const items = (rows[def.name] ?? []).filter((row) => matches(row, query));
        return { items, total: items.length };
      },
      get: async (def, id) => rows[def.name]?.find((row) => row["id"] === id) ?? {},
    };
    const config = resolveConfig(
      {
        version: 1,
        dataSource: { kind: "memory", baseUrl: "memory:" },
        resources: [trips, storage],
      },
      overrides,
    );
    return createAdmin(config, { adapter });
  }

  it.each([
    ["inferred", undefined],
    ["set in config", linked],
  ])("should_not_show_another_parents_rows_when_the_link_is_%s", async (_name, overrides) => {
    const { screen } = await renderShell("/trips/t2", { admin: travel(overrides) });

    await expect.element(screen.getByRole("heading", { name: LISBON })).toBeVisible();
    await expect.poll(() => document.querySelector('[data-slot="record-rail"]')).not.toBeNull();
    expect(screen.getByText("41", { exact: true }).query()).toBeNull();
    expect(screen.getByRole("heading", { name: "Ticket storage" }).query()).toBeNull();
  });
});

describe("children linked by an id their list cannot filter", () => {
  const READ = { list: true, get: false, create: false, update: false, delete: false } as const;
  const trips: ResourceDef = {
    name: "trips",
    label: "Trips",
    path: "trips",
    idField: "id",
    titleField: "title",
    fields: [field("id", "string"), field("title", "string")],
    operations: { ...READ, get: true },
    relations: [
      {
        name: "hotel-bookings",
        label: "Hotel bookings",
        resource: "hotel-bookings",
        foreignKey: "tripId",
        kind: "hasMany",
      },
    ],
  };
  const bookings: ResourceDef = {
    name: "hotel-bookings",
    label: "Hotel bookings",
    path: "hotel-bookings",
    idField: "id",
    listing: { page: { kind: "offset", pageParam: "page", perPageParam: "pageSize" } },
    fields: [
      field("id", "string", { filterOps: [] }),
      field("tripId", "relation", {
        filterOps: [],
        relation: { resource: "trips", kind: "belongsTo", embedding: "id" },
      }),
      field("nights", "integer", { filterOps: [] }),
    ],
    operations: READ,
  };
  const rows: Readonly<Record<string, readonly Row[]>> = {
    trips: [
      { id: "t1", title: "Lisbon in May" },
      { id: "t2", title: "Rome in June" },
    ],
    "hotel-bookings": [
      { id: "b1", tripId: "t1", nights: 41 },
      { id: "b2", tripId: "t2", nights: 73 },
      ...Array.from({ length: 30 }, (_, index) => ({
        id: `x${String(index)}`,
        tripId: index % 2 === 0 ? "t1" : "t2",
        nights: 100 + index,
      })),
    ],
  };

  function travel(): Admin {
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
        const all = rows[def.name] ?? [];
        const page = query.page.kind === "offset" ? query.page : { page: 1, perPage: 100 };
        return {
          items: all.slice((page.page - 1) * page.perPage, page.page * page.perPage),
          total: all.length,
        };
      },
      get: async (def, id) => rows[def.name]?.find((row) => row["id"] === id) ?? {},
    };
    const config = resolveConfig({
      version: 1,
      dataSource: { kind: "memory", baseUrl: "memory:" },
      resources: [trips, bookings],
    });
    return createAdmin(config, { adapter });
  }

  it("should_list_only_the_parents_children_and_page_them_in_place", async () => {
    const { screen } = await renderShell("/trips/t1", { admin: travel() });

    await expect.element(screen.getByRole("heading", { name: "Hotel bookings" })).toBeVisible();
    await expect.element(screen.getByText("41", { exact: true })).toBeVisible();
    expect(screen.getByText("73", { exact: true }).query()).toBeNull();
    expect(screen.getByText("101", { exact: true }).query()).toBeNull();
    expect(screen.getByRole("link", { name: /View all/u }).query()).toBeNull();
    expect(
      document
        .querySelector('[data-slot="related-list"][data-relation="hotel-bookings"]')
        ?.getAttribute("data-relation-kind"),
    ).toBe("hasMany");
  });
});
