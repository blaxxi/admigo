import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { x } from "tinyexec";
import { describe, expect, it } from "vitest";
import type { FieldDef, OperationDef } from "@admigo/core";
import {
  projectBrand,
  suggestedNavigation,
  suggestedOverrides,
  suggestedStructure,
} from "../src/generation/suggest.js";
import type { Metadata } from "../src/sources/load.js";
import { project } from "./helpers.js";

function field(name: string, type: FieldDef["type"] = "string", extra: Partial<FieldDef> = {}) {
  return { name, type, label: name, nullable: false, readOnly: false, required: false, ...extra };
}

function resource(name: string, fields: FieldDef[]) {
  return {
    name,
    label: name,
    path: `/${name}`,
    idField: "id",
    source: "openapi" as const,
    fields,
    operations: { list: true, get: true, create: false, update: false, delete: false },
  };
}

function list(name: string, tag: string): OperationDef {
  return {
    id: `${name}.index`,
    method: "get",
    path: `/${name}`,
    label: name,
    tags: [tag],
    params: [],
    resource: name,
    scope: "collection",
    crud: "list",
  };
}

const QUARANTINE = resource("irrelevant-parcels", [
  field("id", "integer"),
  field("status", "enum", {
    enumValues: ["quarantined", "released"],
  }),
  field("created_at", "datetime"),
]);
const PARCELS = resource("parcels", [field("id", "integer"), field("created_at", "datetime")]);
const COLORS = resource("colors", [field("id", "integer"), field("name")]);

const METADATA = {
  version: 1,
  dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
  resources: [QUARANTINE, PARCELS, COLORS],
  operations: [
    list("irrelevant-parcels", "Parcels"),
    list("parcels", "Parcels"),
    list("colors", "Catalog"),
  ],
} satisfies Metadata;

it("should_open_every_row_newest_first_and_offer_queue_views_beside_it", () => {
  const overrides = suggestedOverrides(METADATA);
  const parcels = overrides.resources?.parcels;
  expect(parcels && "views" in parcels ? parcels.views : undefined).toEqual([
    expect.objectContaining({
      id: "all",
      name: "All",
      isDefault: true,
      query: expect.objectContaining({ filters: [], sort: [{ field: "created_at", dir: "desc" }] }),
    }),
  ]);
  const quarantine = overrides.resources?.["irrelevant-parcels"];
  const views = quarantine && "views" in quarantine ? (quarantine.views ?? []) : [];
  expect(views.map((view) => [view.id, view.isDefault ?? false])).toEqual([
    ["all", true],
    ["quarantined", false],
  ]);
  expect(views[1]).toMatchObject({
    query: { filters: [{ field: "status", op: "eq", value: "quarantined" }] },
  });
  expect(overrides.resources?.colors).toBeUndefined();
});

it("should_open_rows_by_the_date_of_their_own_event_newest_first_when_one_is_named", () => {
  const orders = resource("orders", [
    field("id", "integer"),
    field("placed_on", "date"),
    field("created_at", "datetime"),
  ]);

  const overrides = suggestedOverrides({
    ...METADATA,
    resources: [orders],
    operations: [list("orders", "Orders")],
  });

  const entry = overrides.resources?.orders;
  expect(entry && "views" in entry ? entry.views?.[0]?.query.sort : undefined).toEqual([
    { field: "placed_on", dir: "desc" },
  ]);
});

it("should_take_the_page_size_the_list_declares_as_its_default", () => {
  const operation = {
    ...list("parcels", "Parcels"),
    params: [
      {
        name: "per_page",
        in: "query" as const,
        required: false,
        field: field("per_page", "integer", { default: 50 }),
      },
    ],
  };
  const overrides = suggestedOverrides({ ...METADATA, operations: [operation] });
  const parcels = overrides.resources?.parcels;
  expect(parcels && "views" in parcels ? parcels.views?.[0]?.query.page : undefined).toEqual({
    kind: "offset",
    page: 1,
    perPage: 50,
  });
});

it("should_group_navigation_by_schema_tags_when_there_are_several", () => {
  expect(suggestedNavigation(METADATA)).toEqual([
    { label: "Parcels", items: ["irrelevant-parcels", "parcels"] },
    { label: "Catalog", items: ["colors"] },
  ]);
});

it("should_group_namespaced_resources_by_their_path_prefix", () => {
  const at = (name: string, path: string, extra: object = {}) => ({
    ...resource(name, [field("id", "integer")]),
    path,
    ...extra,
  });
  const resources = [
    at("flow-cards", "/flow/cards"),
    at("flow-team", "/flow/team"),
    at("email-lifecycle-campaigns", "/email-lifecycle/campaigns"),
    at("daily-stats", "/stats/daily-stats", { kind: "report" }),
    at("user-orders", "/user-orders"),
    at("article-categories", "/article-categories"),
    at("proxies", "/proxies"),
    at("users", "/users"),
    at("users-email-sends", "/users/{user}/email-sends"),
  ];
  const tags: Record<string, string> = {
    "user-orders": "User Order",
    "article-categories": "Article Category",
    proxies: "Proxy",
  };
  const tag = (name: string) => tags[name] ?? "User";

  expect(
    suggestedNavigation({
      ...METADATA,
      resources,
      operations: resources.map((r) => list(r.name, tag(r.name))),
    }),
  ).toEqual([
    { label: "Flow", items: ["flow-cards", "flow-team"] },
    { label: "Email lifecycle", items: ["email-lifecycle-campaigns"] },
  ]);
});

it("should_leave_out_a_one_entry_tag_group_whose_tag_names_resources_kept_out_of_the_menu", () => {
  const resources = [
    ...METADATA.resources,
    { ...resource("import-logs", [field("id", "integer")]), path: "/import-logs" },
    {
      ...resource("order-daily-stats", [field("id", "integer")]),
      path: "/stats/order-daily-stats",
      kind: "report" as const,
    },
  ];

  const groups = suggestedNavigation({
    ...METADATA,
    resources,
    operations: [
      ...METADATA.operations,
      list("import-logs", "Stat"),
      list("order-daily-stats", "Stat"),
    ],
  });

  expect(groups?.map((group) => group.label)).toEqual(["Parcels", "Catalog"]);
});

it("should_leave_out_a_one_entry_tag_group_that_repeats_a_plural_ending_in_zes", () => {
  const resources = [
    ...METADATA.resources,
    {
      ...resource("model-delivery-sizes", [field("id", "integer")]),
      path: "/model-delivery-sizes",
    },
  ];

  const groups = suggestedNavigation({
    ...METADATA,
    resources,
    operations: [...METADATA.operations, list("model-delivery-sizes", "ModelDeliverySize")],
  });

  expect(groups?.map((group) => group.label)).toEqual(["Parcels", "Catalog"]);
});

it("should_skip_navigation_groups_when_the_schema_has_one_tag", () => {
  expect(
    suggestedNavigation({
      ...METADATA,
      operations: METADATA.operations.map((operation) => ({ ...operation, tags: ["Admin"] })),
    }),
  ).toBeUndefined();
});

it("should_find_the_project_logo_and_name", async () => {
  const root = await project();
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "@acme/desk-lamps" }));
  await mkdir(join(root, "public"), { recursive: true });
  await writeFile(join(root, "public/logo.svg"), "<svg/>");
  expect(await projectBrand(root)).toEqual({
    name: "Desk Lamps",
    logo: join(root, "public/logo.svg"),
  });
});

async function checkout(folder: string, origin: string) {
  const root = join(await project(), folder);
  await mkdir(root, { recursive: true });
  await x("git", ["init", "--quiet"], { nodeOptions: { cwd: root }, throwOnError: true });
  await x("git", ["remote", "add", "origin", origin], {
    nodeOptions: { cwd: root },
    throwOnError: true,
  });
  return root;
}

it.each([
  ["git@github.com:acme/warehouse.git", "Warehouse"],
  ["https://github.com/acme/desk-lamps", "Desk Lamps"],
])(
  "should_name_the_brand_after_the_repository_%s_when_the_checkout_folder_differs",
  async (origin, name) => {
    const root = await checkout("warehouse-admin2", origin);

    expect((await projectBrand(root)).name).toBe(name);
  },
);

it("should_skip_a_generic_package_name_for_the_repository_name", async () => {
  const root = await checkout("worktree-3", "git@github.com:acme/warehouse.git");
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "laravel" }));

  expect((await projectBrand(root)).name).toBe("Warehouse");
});

it("should_keep_the_folder_name_when_the_project_has_no_repository", async () => {
  const root = join(await project(), "desk-lamps");
  await mkdir(root);

  expect((await projectBrand(root)).name).toBe("Desk Lamps");
});

it("should_write_the_suggestions_into_a_new_app", async () => {
  const { renderApp } = await import("../src/generation/render.js");
  const { defaults } = await import("../src/interview/state.js");
  const root = await project();
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "storefront" }));
  await mkdir(join(root, "public"), { recursive: true });
  await writeFile(join(root, "public/logo.svg"), "<svg/>");
  const state = defaults("admin", "http://localhost:8000");
  state.source.kind = "openapi";
  const files = await renderApp({
    state,
    generated: METADATA,
    projectRoot: root,
    directory: join(root, "admin"),
  });
  expect(files["src/admin.config.ts"]).toContain('id: "quarantined"');
  expect(files["src/app/main.tsx"]).toContain('logoUrl: "/logo.svg"');
  expect(files["src/app/main.tsx"]).toContain('name: "Storefront"');
  expect(files["src/app/main.tsx"]).toContain('label: "Catalog"');
  expect(files["public/logo.svg"]).toBe("<svg/>");
});

const READ_ONLY = { list: true, get: false, create: false, update: false, delete: false };

function pageParam(name: string, value?: number) {
  return {
    name,
    in: "query" as const,
    required: false,
    field: field(name, "integer", value === undefined ? {} : { default: value }),
  };
}

function threadMetadata(params: OperationDef["params"] = []): Metadata {
  const chats = {
    ...resource("chats", [field("id"), field("title")]),
    relations: [
      {
        name: "messages",
        label: "Messages",
        resource: "chats-messages",
        foreignKey: "chatId",
        kind: "hasMany" as const,
        operationId: "chats.messages",
      },
    ],
  };
  const messages = {
    ...resource("chats-messages", [field("id"), field("role"), field("text", "text")]),
    path: "/chats/{id}/messages",
    operations: { ...READ_ONLY, list: false },
  };
  const operation: OperationDef = {
    id: "chats.messages",
    method: "get",
    path: "/chats/{id}/messages",
    label: "Messages",
    tags: [],
    params,
    resource: "chats",
    scope: "member",
  };
  return {
    version: 1,
    dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
    resources: [chats, messages],
    operations: [list("chats", "Chats"), operation],
  };
}

function entry(overrides: ReturnType<typeof suggestedOverrides>, name: string) {
  return overrides.resources?.[name] as Record<string, unknown> | undefined;
}

describe("suggested structure", () => {
  it("should_write_role_and_parent_with_a_reason_when_a_resource_is_a_nested_child", () => {
    const generated = threadMetadata();

    const messages = entry(suggestedOverrides(generated), "chats-messages");
    const { notes } = suggestedStructure(generated);

    expect(messages).toMatchObject({ role: "child", parent: { resource: "chats" } });
    expect(notes).toContainEqual(
      expect.stringMatching(/chats-messages.*inside chats.*nested path/u),
    );
  });

  function titled(title: ReturnType<typeof field>): Metadata {
    const trips = resource("trips", [field("id"), title]);
    const groups = {
      ...resource("telegram-chats", [
        field("id"),
        field("tripTitle"),
        field("plansToday", "integer"),
      ]),
      operations: READ_ONLY,
    };
    return {
      version: 1,
      dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
      resources: [trips, groups],
      operations: [list("trips", "Trips"), list("telegram-chats", "Trips")],
    };
  }

  it("should_name_the_field_and_key_when_a_child_holds_its_parents_unique_title", () => {
    const generated = titled(field("title", "string", { unique: true }));

    const written = entry(suggestedOverrides(generated), "telegram-chats");
    const { notes } = suggestedStructure(generated);

    expect(written).toMatchObject({
      role: "child",
      parent: { resource: "trips", field: "tripTitle", key: "title" },
    });
    expect(notes).toContainEqual(
      expect.stringMatching(/telegram-chats opens inside trips.*tripTitle = title/u),
    );
  });

  it("should_not_nest_by_a_title_that_may_repeat_and_say_why_in_the_plan", () => {
    const generated = titled(field("title"));

    const written = entry(suggestedOverrides(generated), "telegram-chats");
    const { notes } = suggestedStructure(generated);

    expect(written?.["parent"]).toBeUndefined();
    expect(notes).toContainEqual(
      expect.stringMatching(
        /^telegram-chats is linked to trips by tripTitle = title, but trips\.title is not declared unique.*fields\.title\.unique: true/u,
      ),
    );
  });

  it("should_take_role_notes_from_the_resolved_config_when_overrides_set_a_role", () => {
    const generated = threadMetadata();
    const [chats, messages] = generated.resources;
    const resolved = [chats!, { ...messages!, role: "entity" as const }];

    const { notes } = suggestedStructure(generated, resolved);

    expect(notes.join("\n")).not.toContain("chats-messages opens inside");
  });

  it("should_say_the_role_is_set_in_config_when_an_override_names_it", () => {
    const generated = threadMetadata();
    const [chats, messages] = generated.resources;
    const resolved = [chats!, { ...messages!, role: "monitor" as const }];

    const { notes } = suggestedStructure(generated, resolved);

    expect(notes).toContainEqual(
      expect.stringMatching(/chats-messages is a monitor resource \(role set in config\)/u),
    );
  });

  it("should_note_a_related_list_matched_on_the_client_when_its_list_cannot_filter", () => {
    const trips = {
      ...resource("trips", [field("id"), field("title")]),
      relations: [
        {
          name: "hotel-bookings",
          label: "Hotel bookings",
          resource: "hotel-bookings",
          foreignKey: "tripId",
          kind: "hasMany" as const,
        },
      ],
    };
    const bookings = resource("hotel-bookings", [
      field("id", "string", { filterOps: [] }),
      field("tripId", "relation", {
        filterOps: [],
        relation: { resource: "trips", kind: "belongsTo" },
      }),
    ]);
    const generated: Metadata = {
      version: 1,
      dataSource: { kind: "rest", baseUrl: "http://localhost:8000" },
      resources: [trips, bookings],
      operations: [list("trips", "Trips"), list("hotel-bookings", "Bookings")],
    };

    const { notes } = suggestedStructure(generated);

    expect(notes).toContainEqual(
      expect.stringMatching(/trips lists hotel-bookings by tripId on the client.*20 pages/u),
    );
  });

  it("should_page_a_nested_relation_when_its_route_takes_page_params", () => {
    const generated = threadMetadata([pageParam("page", 1), pageParam("pageSize", 40)]);

    const chats = entry(suggestedOverrides(generated), "chats");

    expect(chats?.["relations"]).toEqual({ messages: { pageSize: 40 } });
  });

  it("should_page_by_the_default_size_when_the_route_names_no_size", () => {
    const generated = threadMetadata([pageParam("page")]);

    const chats = entry(suggestedOverrides(generated), "chats");

    expect(chats?.["relations"]).toEqual({ messages: { pageSize: 25 } });
  });

  it("should_not_page_a_relation_whose_route_takes_no_page_params", () => {
    const chats = entry(suggestedOverrides(threadMetadata()), "chats");

    expect(chats?.["relations"]).toBeUndefined();
  });

  it("should_warn_in_the_plan_when_a_child_has_no_record_route", () => {
    const { notes } = suggestedStructure(threadMetadata());

    expect(notes).toContainEqual(
      "chats-messages has no record route: its rows will not open, they show in place.",
    );
  });

  it("should_leave_entities_without_a_written_role", () => {
    const chats = entry(suggestedOverrides(threadMetadata()), "chats");

    expect(chats?.["role"]).toBeUndefined();
  });

  it("should_name_rows_by_a_name_field_when_no_name_title_or_label_exists", () => {
    const bookings = resource("hotel-bookings", [
      field("id"),
      field("status"),
      field("hotelName"),
      field("checkin", "date"),
    ]);
    const generated = { ...METADATA, resources: [bookings], operations: [] };

    const written = entry(suggestedOverrides(generated), "hotel-bookings");
    const { notes } = suggestedStructure(generated);

    expect(written?.["titleField"]).toBe("hotelName");
    expect(notes).toContainEqual(expect.stringMatching(/hotel-bookings.*hotelName/u));
  });

  it("should_title_people_by_email_when_their_name_may_be_empty", () => {
    const users = resource("users", [
      field("id"),
      field("name", "string", { nullable: true }),
      field("email", "email"),
    ]);
    const generated = { ...METADATA, resources: [users], operations: [] };

    expect(entry(suggestedOverrides(generated), "users")?.["titleField"]).toBe("email");
  });

  it("should_keep_the_default_title_when_the_name_is_always_present", () => {
    const users = resource("users", [field("id"), field("name"), field("email", "email")]);
    const generated = { ...METADATA, resources: [users], operations: [] };

    expect(entry(suggestedOverrides(generated), "users")?.["titleField"]).toBeUndefined();
  });

  it("should_leave_child_resources_out_of_navigation_groups", () => {
    const readings = {
      ...resource("chat-readings", [
        field("id"),
        field("chatId", "string", {
          relation: { resource: "chats", kind: "belongsTo", embedding: "id" },
        }),
        field("readAt", "datetime"),
      ]),
      operations: READ_ONLY,
    };
    const base = threadMetadata();
    const chats = {
      ...base.resources[0]!,
      relations: [
        {
          name: "readings",
          label: "Readings",
          resource: "chat-readings",
          foreignKey: "chatId",
          kind: "hasMany" as const,
        },
      ],
    };
    const generated = {
      ...base,
      resources: [chats, readings, COLORS],
      operations: [
        list("chats", "Chats"),
        list("chat-readings", "Chats"),
        list("colors", "Catalog"),
      ],
    };

    expect(suggestedNavigation(generated)?.flatMap((group) => group.items)).not.toContain(
      "chat-readings",
    );
  });
});

it("should_write_roles_parents_and_relation_paging_into_a_new_app", async () => {
  const { renderApp } = await import("../src/generation/render.js");
  const { defaults } = await import("../src/interview/state.js");
  const root = await project();
  const state = defaults("admin", "http://localhost:8000");
  state.source.kind = "openapi";

  const files = await renderApp({
    state,
    generated: threadMetadata([pageParam("page", 1), pageParam("pageSize", 40)]),
    projectRoot: root,
    directory: join(root, "admin"),
  });

  const config = files["src/admin.config.ts"] ?? "";
  expect(config).toMatch(
    /"chats-messages": \{\s*role: "child",\s*parent: \{ resource: "chats" \}/u,
  );
  expect(config).toMatch(/messages: \{ pageSize: 40 \}/u);
});

it("should_not_title_rows_by_the_name_of_the_record_they_point_to", () => {
  const runs = resource("runs", [field("id"), field("tripId"), field("tripTitle"), field("kind")]);
  const generated = { ...METADATA, resources: [runs], operations: [] };

  expect(entry(suggestedOverrides(generated), "runs")?.["titleField"]).toBeUndefined();
});

it("should_list_labels_read_from_unit_and_window_names_in_the_plan", () => {
  const scraper = resource("scrapers", [
    field("id"),
    field("name"),
    field("searches24h", "integer", { label: "Searches (24 h)" }),
    field("costUsd", "money", { label: "Cost" }),
    field("state"),
  ]);
  const generated = { ...METADATA, resources: [scraper], operations: [] };

  expect(suggestedStructure(generated).notes).toContain(
    'scrapers labels: searches24h → "Searches (24 h)", costUsd → "Cost".',
  );
});
