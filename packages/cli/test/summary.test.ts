import { expect, it } from "vitest";
import type { FieldDef, OperationDef, ResourceDef } from "@admigo/core";
import { navigationGaps } from "../src/generation/navigation.js";
import { schemaChange, staleReferences, summaryLines } from "../src/generation/summary.js";
import type { Metadata } from "../src/sources/load.js";

function field(name: string, type: FieldDef["type"] = "string", extra: Partial<FieldDef> = {}) {
  return { name, type, label: name, nullable: false, readOnly: false, required: false, ...extra };
}

function resource(name: string, fields: FieldDef[], path = `/${name}`) {
  return {
    name,
    label: name,
    path,
    idField: "id",
    source: "openapi" as const,
    fields,
    operations: { list: true, get: true, create: false, update: true, delete: false },
  } satisfies ResourceDef & { source: "openapi" };
}

function metadata(
  resources: (ResourceDef & { source: "openapi" })[],
  operations: OperationDef[] = [],
) {
  return {
    version: 1,
    dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
    resources,
    operations,
  } satisfies Metadata;
}

const PRODUCTS_BEFORE = resource("products", [
  field("id", "integer"),
  field("name"),
  field("catalog_id", "integer"),
  field("image_url"),
  field("year", "integer"),
]);
const PRODUCTS_AFTER = resource("products", [
  field("id", "integer"),
  field("name"),
  field("vendor_id", "integer"),
  field("year", "integer"),
  field("admin_notes"),
]);

it("should_pair_a_removed_and_an_added_field_as_a_rename_when_type_and_place_match", () => {
  const change = schemaChange(metadata([PRODUCTS_BEFORE]), metadata([PRODUCTS_AFTER]));
  expect(change.fields.products).toEqual({
    added: ["admin_notes"],
    removed: ["image_url"],
    renamed: [{ from: "catalog_id", to: "vendor_id" }],
  });
});

it("should_report_added_removed_and_renamed_resources", () => {
  const change = schemaChange(
    metadata([
      PRODUCTS_BEFORE,
      resource("colors", [field("id", "integer"), field("hex")], "/colors"),
    ]),
    metadata([
      PRODUCTS_BEFORE,
      resource("frame-colors", [field("id", "integer"), field("hex")], "/colors"),
      resource("sellers", [field("id", "integer")]),
    ]),
  );
  expect(change.resources).toEqual({
    added: ["sellers"],
    removed: [],
    renamed: [{ from: "colors", to: "frame-colors" }],
  });
});

it("should_list_the_overrides_and_views_a_change_affects", () => {
  const change = schemaChange(metadata([PRODUCTS_BEFORE]), metadata([PRODUCTS_AFTER]));
  const stale = staleReferences(
    change,
    {
      resources: {
        products: {
          fields: { catalog_id: { label: "Catalog" }, image_url: { label: "Cover" } },
          hiddenFields: ["image_url"],
          views: [
            {
              id: "recent",
              resource: "products",
              name: "Recent",
              scope: "global",
              query: {
                filters: [],
                sort: [{ field: "catalog_id", dir: "desc" }],
                page: { kind: "offset", page: 1, perPage: 25 },
              },
            },
          ],
        },
      },
    },
    [{ path: "src/app/main.tsx", text: 'const columns = ["catalog_id", "name"];' }],
  );
  expect(stale).toEqual([
    "products.fields.catalog_id: renamed to vendor_id; will be rewritten",
    "products.fields.image_url: field removed; delete this override",
    "products.hiddenFields: image_url was removed",
    "products.views.recent: uses catalog_id, renamed to vendor_id; will be rewritten",
    'src/app/main.tsx: mentions "catalog_id" (renamed to vendor_id); update it by hand',
  ]);
});

it("should_list_resources_the_navigation_leaves_out_and_suggest_a_group", () => {
  const after = metadata(
    [PRODUCTS_AFTER, resource("taxonomies", [field("id", "integer")]), resource("users", [])],
    [
      {
        id: "products.index",
        method: "get",
        path: "/products",
        label: "",
        tags: ["Catalog"],
        params: [],
        resource: "products",
        scope: "collection",
      },
      {
        id: "taxonomies.index",
        method: "get",
        path: "/taxonomies",
        label: "",
        tags: ["Catalog"],
        params: [],
        resource: "taxonomies",
        scope: "collection",
      },
    ],
  );
  const gaps = navigationGaps(after, [
    {
      path: "src/app/main.tsx",
      text: 'export const App = () => <AdmigoApp display={{ navigation: [{ label: "Catalog", items: ["products"] }, { label: "People", items: ["users"] }] }} />;',
    },
  ]);
  expect(gaps).toEqual([{ resource: "taxonomies", file: "src/app/main.tsx", group: "Catalog" }]);
});

it("should_print_a_per_resource_summary_without_any_schema_diff", () => {
  const change = schemaChange(metadata([PRODUCTS_BEFORE]), metadata([PRODUCTS_AFTER]));
  const lines = summaryLines(change, [], []);
  expect(lines).toEqual(["products: +admin_notes, -image_url, catalog_id -> vendor_id"]);
});

it("should_say_nothing_changed_when_the_schema_is_the_same", () => {
  const change = schemaChange(metadata([PRODUCTS_BEFORE]), metadata([PRODUCTS_BEFORE]));
  expect(summaryLines(change, [], [])).toEqual([
    "Schema unchanged: same resources, fields, params and bodies.",
  ]);
});

it("should_leave_out_resources_without_a_list_of_their_own_when_checking_the_navigation", () => {
  const sessions = {
    ...resource("partners-sessions", [field("id", "integer")], "/partners/{partner}/sessions"),
    operations: { list: false, get: false, create: false, update: false, delete: false },
  };
  const totals = { ...resource("totals", [field("count", "integer")]), kind: "report" as const };
  const gaps = navigationGaps(metadata([PRODUCTS_AFTER, sessions, totals]), [
    {
      path: "src/app/main.tsx",
      text: 'export const App = () => <AdmigoApp display={{ navigation: [{ label: "Catalog", items: ["products"] }] }} />;',
    },
  ]);
  expect(gaps).toEqual([]);
});

it("should_leave_out_resources_the_display_keeps_unlisted_when_checking_the_navigation", () => {
  const gaps = navigationGaps(
    metadata([PRODUCTS_AFTER, resource("prices", [field("id", "integer")])]),
    [
      {
        path: "src/app/display.tsx",
        text: 'export const display = { navigation: [{ label: "Catalog", items: ["products", "/prices"] }], unlisted: ["prices"] };',
      },
    ],
  );
  expect(gaps).toEqual([]);
});

function listOperation(params: OperationDef["params"], body?: FieldDef[]): OperationDef {
  return {
    id: "prices.index",
    method: "get",
    path: "/prices",
    label: "",
    tags: [],
    params,
    resource: "prices",
    scope: "collection",
    ...(body && {
      body: { contentTypes: [], fields: body, fieldsByContentType: {}, required: false },
    }),
  };
}

function param(name: string, extra: Partial<FieldDef> = {}): OperationDef["params"][number] {
  return { name, in: "query", required: false, field: field(name, "string", extra) };
}

it("should_report_enum_param_and_body_changes_instead_of_an_unchanged_schema", () => {
  const before = metadata(
    [
      resource("prices", [
        field("id", "integer"),
        field("currency", "enum", { enumValues: ["eur"] }),
      ]),
    ],
    [listOperation([param("page"), param("q")], [field("price", "integer")])],
  );
  const after = metadata(
    [
      resource("prices", [
        field("id", "integer"),
        field("currency", "enum", { enumValues: ["eur", "usd"] }),
      ]),
    ],
    [
      listOperation(
        [param("page"), param("sort", { enumValues: ["-created_at"] })],
        [field("price", "integer"), field("enabled", "boolean")],
      ),
    ],
  );
  expect(summaryLines(schemaChange(before, after), [], [])).toEqual([
    "prices: currency values +usd",
    "prices.index (GET /prices): params +sort, -q; body +enabled",
  ]);
});

it("should_report_a_changed_param_enum", () => {
  const prices = resource("prices", [field("id", "integer")]);
  const before = metadata([prices], [listOperation([param("sort", { enumValues: ["name"] })])]);
  const after = metadata(
    [prices],
    [listOperation([param("sort", { enumValues: ["-created_at"] })])],
  );
  expect(summaryLines(schemaChange(before, after), [], [])).toEqual([
    "prices.index (GET /prices): sort values +-created_at, -name",
  ]);
});

const HUB_NAVIGATION = `
import { HugeiconsIcon } from "@hugeicons/react";
const icon = (glyph) => <HugeiconsIcon icon={glyph} />;
export const display = {
  navigation: [
    {
      label: "Content",
      items: [
        {
          label: "Catalog",
          icon: icon("products"),
          views: false,
          describe: (count) => \`\${count} waiting\`,
          items: [
            { resource: "products", label: "Products" },
            { path: "/products/bundles", label: "Bundles" },
            "taxonomies",
          ],
        },
        { resource: "prices", title: "Prices" },
      ],
    },
    { label: "People", items: ["/reports", { label: "Members", items: [{ resource: "users" }] }] },
  ],
};
`;

it("should_count_resources_inside_hubs_and_object_entries_as_placed_in_the_navigation", () => {
  const after = metadata(
    ["products", "taxonomies", "prices", "users", "sellers"].map((name) =>
      resource(name, [field("id", "integer")]),
    ),
  );
  const gaps = navigationGaps(after, [{ path: "src/app/display.tsx", text: HUB_NAVIGATION }]);
  expect(gaps).toEqual([{ resource: "sellers", file: "src/app/display.tsx" }]);
});

it("should_say_the_navigation_is_built_at_runtime_when_it_cannot_be_read_statically", () => {
  const after = metadata([PRODUCTS_AFTER, resource("users", [field("id", "integer")])]);
  const gaps = navigationGaps(after, [
    {
      path: "src/app/display.tsx",
      text: 'const shared = [{ label: "People", items: ["users"] }];\nexport const display = { navigation: [{ label: "Catalog", items: ["products"] }, ...shared] };',
    },
    {
      path: "src/app/other.tsx",
      text: 'export const display = { navigation: [{ label: "Catalog", items: groupItems("catalog") }] };',
    },
  ]);
  expect(gaps).toEqual([
    { file: "src/app/display.tsx", runtime: true },
    { file: "src/app/other.tsx", runtime: true },
  ]);
  expect(summaryLines(schemaChange(after, after), [], gaps)).toEqual([
    "Schema unchanged: same resources, fields, params and bodies.",
    "display.navigation in src/app/display.tsx is built at runtime; resources it leaves out are not checked.",
    "display.navigation in src/app/other.tsx is built at runtime; resources it leaves out are not checked.",
  ]);
});

it("should_summarize_regenerated_metadata_changes_when_the_schema_is_the_same", () => {
  const listed = (name: string) => resource(name, [field("id", "integer"), field("name")]);
  const before = metadata([listed("products"), listed("users")]);
  const after = metadata(
    before.resources.map((item) => ({
      ...item,
      listing: { maxPageSize: 100 },
      fields: item.fields.map((own) => ({ ...own, sortable: false })),
    })),
  );
  expect(summaryLines(schemaChange(before, after), [], [])).toEqual([
    "Schema unchanged, but regenerated metadata differs (applying rewrites src/admin.generated.ts): fields.sortable added on 4 fields in 2 resources, listing.maxPageSize added on 2 resources.",
  ]);
});

it("should_add_regenerated_metadata_changes_after_the_schema_changes", () => {
  const before = metadata([PRODUCTS_BEFORE]);
  const after = metadata([
    {
      ...PRODUCTS_AFTER,
      label: "Board products",
      fields: PRODUCTS_AFTER.fields.map((own) =>
        own.name === "name" ? { ...own, label: "Title" } : own,
      ),
    },
  ]);
  expect(summaryLines(schemaChange(before, after), [], [])).toEqual([
    "products: +admin_notes, -image_url, catalog_id -> vendor_id",
    "Regenerated metadata also differs: fields.label changed on 1 field in 1 resource, label changed on 1 resource.",
  ]);
});

const PEOPLE_ONLY = {
  path: "src/app/display.ts",
  text: 'export const display = { navigation: [{ label: "People", items: ["users"] }] };',
};

it("should_leave_out_resources_their_roles_place_inside_parents_on_status_or_in_the_data_hub", () => {
  const id = [field("id", "integer"), field("name")];
  const after = metadata([
    resource("users", id),
    { ...resource("invites", id), role: "child", parent: { resource: "users", field: "userId" } },
    { ...resource("cars", id), role: "monitor" },
    { ...resource("totals", id), role: "stats" },
    { ...resource("prices", id), role: "reference" },
    { ...resource("rates", id), role: "reference" },
    { ...resource("sellers", id), role: "entity" },
  ]);

  const gaps = navigationGaps(after, [PEOPLE_ONLY]);

  expect(gaps).toEqual([{ resource: "sellers", file: "src/app/display.ts" }]);
});

it("should_suggest_no_group_from_a_tag_or_path_prefix_every_resource_shares", () => {
  const id = [field("id", "integer"), field("name")];
  const names = ["users", "sellers"];
  const after = metadata(
    names.map((name) => resource(name, id, `/api/${name}`)),
    names.map((name) => ({
      id: `${name}.index`,
      method: "get",
      path: `/api/${name}`,
      label: "",
      tags: ["admin"],
      params: [],
      resource: name,
      scope: "collection",
    })),
  );

  const gaps = navigationGaps(after, [PEOPLE_ONLY]);

  expect(gaps).toEqual([{ resource: "sellers", file: "src/app/display.ts" }]);
});
