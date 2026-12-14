import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig, resourceStructure, validateConfig } from "../../src/index.js";
import type { FieldDef, ResourceDef } from "../../src/model/index.js";
import { parseConfigOverrides } from "../../src/config/parse.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";

const READ_ONLY = { list: true, get: false, create: false, update: false, delete: false };
const NESTED_ONLY = { list: false, get: false, create: false, update: false, delete: false };

function belongsTo(name: string, resource: string, required = true): FieldDef {
  return makeField({ name, type: "relation", required, relation: { resource, kind: "belongsTo" } });
}

function hasMany(name: string, resource: string, foreignKey: string) {
  return { name, label: name, resource, foreignKey, kind: "hasMany" as const };
}

const HOSTILE_LENGTH = 20_000;
const FAST_MS = 50;
const ID = makeField({ name: "id", type: "string", readOnly: true });

const CHATS = makeResource({
  name: "chats",
  path: "/chats",
  fields: [ID, makeField({ name: "title" })],
  relations: [
    hasMany("messages", "chats-messages", "id"),
    hasMany("readings", "chat-readings", "chatId"),
  ],
});
const MESSAGES = makeResource({
  name: "chats-messages",
  path: "/chats/{id}/messages",
  fields: [ID, makeField({ name: "role", type: "enum" }), makeField({ name: "text" })],
  operations: NESTED_ONLY,
});
const READINGS = makeResource({
  name: "chat-readings",
  path: "/chat-readings",
  fields: [ID, belongsTo("chatId", "chats"), makeField({ name: "createdAt", type: "datetime" })],
  operations: READ_ONLY,
});
const CARS = makeResource({
  name: "cars",
  path: "/cars",
  fields: [ID, makeField({ name: "label" }), makeField({ name: "value" })],
  operations: READ_ONLY,
});
const PROVIDERS = makeResource({
  name: "data-providers",
  path: "/data-providers",
  fields: [
    ID,
    makeField({ name: "name" }),
    makeField({ name: "state", type: "enum" }),
    makeField({ name: "callsToday", type: "integer" }),
    makeField({ name: "dailyCap", type: "integer" }),
  ],
  operations: READ_ONLY,
});
const SOURCES = makeResource({
  name: "advisory-sources",
  path: "/advisory-sources",
  fields: [
    makeField({ name: "id", type: "enum", readOnly: true }),
    makeField({ name: "name" }),
    makeField({ name: "status", type: "enum" }),
    makeField({ name: "lastRefreshedAt", type: "datetime" }),
  ],
  operations: READ_ONLY,
});
const SHARES = makeResource({
  name: "place-checks",
  path: "/place-checks",
  fields: [
    ID,
    makeField({ name: "status", type: "enum" }),
    makeField({ name: "by" }),
    makeField({ name: "stops", type: "integer" }),
    makeField({ name: "share", type: "number" }),
  ],
  operations: READ_ONLY,
});
const PRICES = makeResource({
  name: "city-prices",
  path: "/city-prices",
  fields: [
    ID,
    makeField({ name: "city" }),
    makeField({ name: "meal", type: "integer" }),
    makeField({ name: "scrapedAt", type: "datetime" }),
  ],
  operations: READ_ONLY,
});
const ACCOUNTS = makeResource({
  name: "users",
  path: "/users",
  fields: [ID, makeField({ name: "name" }), makeField({ name: "email" })],
  operations: READ_ONLY,
});

const TRIPS = makeResource({
  name: "trips",
  path: "/trips",
  fields: [ID, makeField({ name: "title" }), makeField({ name: "nights", type: "integer" })],
  operations: { ...READ_ONLY, get: true },
});
const UNIQUE_TITLES = {
  ...TRIPS,
  fields: [
    ID,
    makeField({ name: "title", unique: true }),
    makeField({ name: "nights", type: "integer" }),
  ],
};
const TELEGRAM = makeResource({
  name: "telegram-chats",
  label: "Telegram groups",
  path: "/telegram-chats",
  fields: [
    ID,
    makeField({ name: "tripTitle", nullable: true }),
    makeField({ name: "status", type: "enum" }),
    makeField({ name: "plansToday", type: "integer" }),
  ],
  operations: READ_ONLY,
});

const FIRST_PAGE = {
  filters: [],
  sort: [],
  page: { kind: "offset" as const, page: 1, perPage: 10 },
};

function keyedByTitle(
  titles: readonly string[],
  page?: NonNullable<ResourceDef["listing"]>["page"],
) {
  const trips = titles.map((title, index) => ({ id: `t${String(index)}`, title, nights: 2 }));
  const groups = [
    { id: "g0", tripTitle: "Lisbon", status: "on", plansToday: 1 },
    { id: "g1", tripTitle: "Rome", status: "on", plansToday: 2 },
  ];
  const parents = page === undefined ? TRIPS : { ...TRIPS, listing: { items: "items", page } };
  const config = resolveConfig(makeGenerated({ resources: [parents, TELEGRAM] }), {
    resources: {
      "telegram-chats": { parent: { resource: "trips", field: "tripTitle", key: "title" } },
    },
  });
  const { adapter } = fakeAdapter({
    list: (def) => {
      const items = def.name === "trips" ? trips : groups;
      return Promise.resolve({ items, total: items.length });
    },
  });
  return { admin: createAdmin(config, { adapter }) };
}

function structureOf(resources: readonly ResourceDef[], name: string) {
  return resourceStructure(resources)[name];
}

describe("resource structure", () => {
  it("should_make_a_nested_collection_a_child_of_its_path_owner_without_a_key_field", () => {
    const found = structureOf([CHATS, MESSAGES], "chats-messages");

    expect(found).toEqual({
      role: "child",
      parent: { resource: "chats" },
      reason: expect.stringContaining("/chats/{id}/messages"),
    });
  });

  it("should_make_a_read_only_list_a_child_when_its_parent_lists_it_by_a_required_key", () => {
    const found = structureOf([CHATS, READINGS], "chat-readings");

    expect(found).toMatchObject({ role: "child", parent: { resource: "chats", field: "chatId" } });
  });

  it("should_make_a_read_only_list_a_child_when_a_field_holds_its_parents_unique_title", () => {
    const found = structureOf([UNIQUE_TITLES, TELEGRAM], "telegram-chats");

    expect(found).toEqual({
      role: "child",
      parent: { resource: "trips", field: "tripTitle", key: "title" },
      reason: expect.stringContaining("tripTitle"),
    });
  });

  it("should_keep_a_title_keyed_list_with_its_own_queues_an_entity_under_its_parent", () => {
    const runs = makeResource({
      name: "runs",
      path: "/runs",
      fields: [ID, makeField({ name: "tripTitle" }), makeField({ name: "status", type: "enum" })],
      operations: READ_ONLY,
      views: [
        {
          id: "failed",
          resource: "runs",
          name: "Failed",
          scope: "global",
          query: {
            filters: [{ field: "status", op: "eq", value: "failed" }],
            sort: [],
            page: { kind: "offset", page: 1, perPage: 25 },
          },
        },
      ],
    });

    expect(structureOf([UNIQUE_TITLES, runs], "runs")).toMatchObject({
      role: "entity",
      parent: { resource: "trips", field: "tripTitle", key: "title" },
    });
  });

  it("should_not_link_by_a_title_the_parent_does_not_declare_unique", () => {
    const found = structureOf([TRIPS, TELEGRAM], "telegram-chats");

    expect(found?.parent).toBeUndefined();
    expect(found?.note).toEqual(expect.stringContaining("trips.title is not declared unique"));
  });

  it("should_nest_a_title_keyed_child_once_config_declares_the_title_unique", () => {
    const config = resolveConfig(makeGenerated({ resources: [TRIPS, TELEGRAM] }), {
      resources: { trips: { fields: { title: { unique: true } } } },
    });

    const admin = createAdmin(config, { adapter: fakeAdapter().adapter });

    expect(admin.resource("telegram-chats").def.parent).toEqual({
      resource: "trips",
      field: "tripTitle",
      key: "title",
    });
  });

  it("should_link_by_an_identifier_name_without_a_unique_declaration", () => {
    const users = makeResource({
      name: "users",
      path: "/users",
      fields: [ID, makeField({ name: "email", type: "email" })],
      operations: { ...READ_ONLY, get: true },
    });
    const calls = makeResource({
      name: "paid-calls",
      path: "/paid-calls",
      fields: [ID, makeField({ name: "userEmail" }), makeField({ name: "cost", type: "number" })],
      operations: READ_ONLY,
    });

    expect(structureOf([users, calls], "paid-calls")?.parent).toEqual({
      resource: "users",
      field: "userEmail",
      key: "email",
    });
  });

  it("should_not_link_by_a_name_when_the_named_resource_lacks_that_field", () => {
    const notes = makeResource({
      name: "notes",
      path: "/notes",
      fields: [ID, makeField({ name: "tripSlug" }), makeField({ name: "text" })],
      operations: READ_ONLY,
    });

    expect(structureOf([TRIPS, notes], "notes")?.parent).toBeUndefined();
  });

  it("should_list_a_title_keyed_child_on_its_parent_by_that_field", () => {
    const config = resolveConfig(makeGenerated({ resources: [UNIQUE_TITLES, TELEGRAM] }));

    const admin = createAdmin(config, { adapter: fakeAdapter().adapter });

    expect(admin.resource("trips").def.relations).toContainEqual({
      name: "telegram-chats",
      label: "Telegram groups",
      resource: "telegram-chats",
      foreignKey: "tripTitle",
      kind: "hasMany",
    });
    expect(admin.resource("telegram-chats").def.parent).toEqual({
      resource: "trips",
      field: "tripTitle",
      key: "title",
    });
  });

  it("should_list_only_the_parents_rows_when_the_server_cannot_filter_by_its_title", async () => {
    const pageSize = 2;
    const groups = ["Lisbon", "Rome", "Oslo", "Lisbon", "Rome"].map((tripTitle, index) => ({
      id: `g${String(index)}`,
      tripTitle,
      status: "on",
      plansToday: index,
    }));
    const telegram = { ...TELEGRAM, listing: { items: "items", maxPageSize: pageSize } };
    const config = resolveConfig(makeGenerated({ resources: [UNIQUE_TITLES, telegram] }));
    const { adapter } = fakeAdapter({
      list: (def, query) => {
        const at = query.page.kind === "offset" ? query.page.page : 1;
        const items = def.name === "telegram-chats" ? groups : [];
        return Promise.resolve({
          items: items.slice((at - 1) * pageSize, at * pageSize),
          total: items.length,
        });
      },
    });
    const admin = createAdmin(config, { adapter });

    const found = await admin.resource("trips").related("telegram-chats", "Lisbon", {
      filters: [],
      sort: [],
      page: { kind: "offset", page: 1, perPage: 10 },
    });

    expect(found.items.map((row) => Reflect.get(row, "id"))).toEqual(["g0", "g3"]);
    expect(found.total).toBe(2);
  });

  it("should_refuse_a_keyed_list_when_two_parents_share_the_key", async () => {
    const { admin } = keyedByTitle(["Lisbon", "Rome", "Lisbon"]);

    const found = admin.resource("trips").related("telegram-chats", "Lisbon", FIRST_PAGE);

    await expect(found).rejects.toMatchObject({
      kind: "unsupported",
      message: expect.stringContaining("2 trips share the title"),
    });
  });

  it("should_refuse_a_keyed_list_when_the_parent_list_pages_by_cursor_and_cannot_filter", async () => {
    const { admin } = keyedByTitle(["Lisbon"], {
      kind: "cursor",
      afterParam: "after",
      firstParam: "first",
    });

    const found = admin.resource("trips").related("telegram-chats", "Lisbon", FIRST_PAGE);

    await expect(found).rejects.toMatchObject({
      kind: "unsupported",
      message: expect.stringContaining("cannot check"),
    });
  });

  it("should_list_keyed_children_when_the_parent_list_holds_the_key_once", async () => {
    const { admin } = keyedByTitle(["Lisbon", "Rome", "Oslo"]);

    const found = await admin.resource("trips").related("telegram-chats", "Lisbon", FIRST_PAGE);

    expect(found.items.map((row) => Reflect.get(row, "id"))).toEqual(["g0"]);
  });

  it("should_keep_a_writable_resource_an_entity_when_its_parent_lists_it", () => {
    const comments = makeResource({ name: "comments", fields: [ID, belongsTo("taskId", "tasks")] });
    const tasks = makeResource({
      name: "tasks",
      fields: [ID],
      relations: [hasMany("comments", "comments", "taskId")],
    });

    const found = structureOf([tasks, comments], "comments");

    expect(found).toMatchObject({ role: "entity", parent: { resource: "tasks", field: "taskId" } });
  });

  it("should_not_take_a_tenant_that_owns_most_resources_as_a_parent", () => {
    const tenant = makeResource({
      name: "organizations",
      fields: [ID],
      relations: [
        hasMany("projects", "projects", "orgId"),
        hasMany("labels", "labels", "orgId"),
        hasMany("invites", "invites", "orgId"),
      ],
    });
    const owned = ["projects", "labels", "invites"].map((name) =>
      makeResource({ name, path: `/${name}`, fields: [ID, belongsTo("orgId", "organizations")] }),
    );

    const found = resourceStructure([tenant, ...owned]);

    expect(found["projects"]).toEqual({ role: "entity", reason: expect.any(String) });
  });

  it("should_make_a_label_and_value_list_stats", () => {
    expect(structureOf([CARS], "cars")).toMatchObject({ role: "stats" });
  });

  it("should_make_an_aggregate_breakdown_stats", () => {
    expect(structureOf([SHARES], "place-checks")).toMatchObject({ role: "stats" });
  });

  it("should_make_a_report_resource_stats", () => {
    const report = makeResource({ name: "sales-stats", kind: "report", operations: READ_ONLY });

    expect(structureOf([report], "sales-stats")).toMatchObject({ role: "stats" });
  });

  it("should_make_a_read_only_list_with_usage_counters_a_monitor", () => {
    expect(structureOf([PROVIDERS], "data-providers")).toMatchObject({ role: "monitor" });
  });

  it("should_read_a_counter_window_in_a_field_name_as_usage", () => {
    const limits = makeResource({
      name: "rate-limits",
      fields: [ID, makeField({ name: "name" }), makeField({ name: "calls24h", type: "integer" })],
      operations: READ_ONLY,
    });

    expect(structureOf([limits], "rate-limits")).toMatchObject({ role: "monitor" });
  });

  it("should_infer_quickly_from_a_hostile_field_name", () => {
    const hostile = makeResource({
      name: "hostile",
      fields: [ID, makeField({ name: `${"1".repeat(HOSTILE_LENGTH)}x`, type: "integer" })],
      operations: READ_ONLY,
    });
    const start = performance.now();

    resourceStructure([hostile]);

    expect(performance.now() - start).toBeLessThan(FAST_MS);
  });

  it("should_make_a_fixed_set_with_a_state_a_monitor", () => {
    expect(structureOf([SOURCES], "advisory-sources")).toMatchObject({ role: "monitor" });
  });

  it("should_make_a_read_only_imported_table_reference", () => {
    expect(structureOf([PRICES], "city-prices")).toMatchObject({ role: "reference" });
  });

  it("should_keep_a_read_only_list_of_named_records_an_entity", () => {
    expect(structureOf([ACCOUNTS], "users")).toMatchObject({ role: "entity" });
  });

  it("should_keep_a_writable_counter_resource_an_entity", () => {
    const plans = makeResource({
      name: "plans",
      fields: [ID, makeField({ name: "name" }), makeField({ name: "dailyCap", type: "integer" })],
    });

    expect(structureOf([plans], "plans")).toMatchObject({ role: "entity" });
  });

  it("should_keep_a_declared_role_and_parent", () => {
    const runs = makeResource({
      name: "runs",
      role: "entity",
      parent: { resource: "chats", field: "chatId" },
      fields: [ID, belongsTo("chatId", "chats")],
      operations: READ_ONLY,
    });

    expect(structureOf([CHATS, runs], "runs")).toEqual({
      role: "entity",
      parent: { resource: "chats", field: "chatId" },
      reason: expect.stringContaining("config"),
    });
  });

  it("should_take_role_and_parent_overrides_from_config_and_fill_the_rest_in_the_admin", () => {
    const config = resolveConfig(makeGenerated({ resources: [CHATS, MESSAGES, READINGS, CARS] }), {
      resources: {
        cars: { role: "reference" },
        "chat-readings": { parent: { resource: "chats" } },
      },
    });

    const admin = createAdmin(config, { adapter: fakeAdapter().adapter });

    expect(admin.resource("cars").def.role).toBe("reference");
    expect(admin.resource("chat-readings").def.parent).toEqual({ resource: "chats" });
    expect(admin.resource("chats-messages").def).toMatchObject({
      role: "child",
      parent: { resource: "chats" },
    });
    expect(admin.config.resources.find((def) => def.name === "chats")?.role).toBe("entity");
  });

  it("should_list_a_config_parented_child_inside_its_parent_when_no_relation_exists", () => {
    const runs = makeResource({
      name: "runs",
      label: "Runs",
      fields: [ID, belongsTo("chatId", "chats")],
      operations: READ_ONLY,
    });
    const config = resolveConfig(makeGenerated({ resources: [CHATS, runs] }), {
      resources: { runs: { parent: { resource: "chats", field: "chatId" } } },
    });

    const admin = createAdmin(config, { adapter: fakeAdapter().adapter });

    expect(admin.resource("chats").def.relations).toContainEqual({
      name: "runs",
      label: "Runs",
      resource: "runs",
      foreignKey: "chatId",
      kind: "hasMany",
    });
    expect(admin.resource("runs").def.role).toBe("child");
  });

  it("should_not_add_a_second_relation_when_the_parent_already_lists_the_child", () => {
    const config = resolveConfig(makeGenerated({ resources: [CHATS, READINGS] }), {
      resources: { "chat-readings": { parent: { resource: "chats", field: "chatId" } } },
    });

    const admin = createAdmin(config, { adapter: fakeAdapter().adapter });

    expect(
      admin.resource("chats").def.relations?.filter((rel) => rel.resource === "chat-readings"),
    ).toHaveLength(1);
  });

  it("should_reject_an_unknown_role_in_config", () => {
    const overrides: unknown = { resources: { cars: { role: "dashboard" } } };

    expect(() => parseConfigOverrides(overrides)).toThrow(/role/);
  });

  it("should_report_a_parent_that_names_an_unknown_resource_or_field", () => {
    const overrides = {
      resources: {
        cars: { parent: { resource: "garages" } },
        "chat-readings": { parent: { resource: "chats", field: "chat" } },
        "telegram-chats": { parent: { resource: "trips", field: "tripTitle", key: "name" } },
      },
    };
    const generated = makeGenerated({ resources: [CHATS, READINGS, CARS, TRIPS, TELEGRAM] });

    const found = validateConfig(resolveConfig(generated, overrides), { overrides, generated });

    expect(found).toHaveLength(3);
    expect(found).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "settings.unknownResource",
          path: "resources.cars.parent.resource",
        }),
        expect.objectContaining({
          code: "resource.unknownField",
          path: "resources.chat-readings.parent.field",
        }),
        expect.objectContaining({
          code: "resource.unknownField",
          path: "resources.telegram-chats.parent.key",
        }),
      ]),
    );
  });
});
