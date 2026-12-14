import { describe, expect, it } from "vitest";
import type { DataAdapter } from "../../src/adapter/index.js";
import { createAdmin, createQuery, resolveConfig, validateConfig } from "../../src/index.js";
import type { ActionDef, Admin, AdminResource } from "../../src/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import type { RecordedCall } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const GROUPS = "groups";
const HIDDEN = "is_hidden";
const RECORD_ID = 1;
const SHOWN = { id: RECORD_ID, name: "Sedan", [HIDDEN]: false };

const GROUP_RESOURCE = makeResource({
  name: GROUPS,
  path: "/groups",
  fields: [
    makeField({ name: "id", type: "integer", readOnly: true }),
    makeField({ name: "name" }),
    makeField({ name: HIDDEN, type: "boolean", default: false }),
  ],
});

function invertedAdmin(adapter: DataAdapter): Admin {
  const config = resolveConfig(makeGenerated({ resources: [GROUP_RESOURCE] }), {
    resources: { [GROUPS]: { fields: { [HIDDEN]: { label: "Visible", invert: true } } } },
  });
  return createAdmin(config, { adapter });
}

function groups(overrides: Parameters<typeof fakeAdapter>[0] = {}): {
  readonly resource: AdminResource;
  readonly calls: RecordedCall[];
} {
  const { adapter, calls } = fakeAdapter({
    get: () => Promise.resolve({ ...SHOWN }),
    list: () => Promise.resolve({ items: [{ ...SHOWN }], total: 1 }),
    ...overrides,
  });
  return { resource: invertedAdmin(adapter).resource(GROUPS), calls };
}

function listed(calls: readonly RecordedCall[]): readonly unknown[] {
  return calls.filter((call) => call.method === "list").map((call) => call.args[1]);
}

function sent(calls: readonly RecordedCall[], method: RecordedCall["method"]): readonly unknown[] {
  return calls.find((call) => call.method === method)?.args ?? [];
}

describe("inverted boolean fields", () => {
  it("should_read_the_negation_of_the_stored_value", async () => {
    const { resource } = groups();

    const record = await resource.get(RECORD_ID);
    const page = await resource.list(createQuery());

    expect(record[HIDDEN]).toBe(true);
    expect(page.items[0]?.[HIDDEN]).toBe(true);
  });

  it("should_write_the_negation_of_the_shown_value", async () => {
    const { resource, calls } = groups();

    await resource.update(RECORD_ID, { [HIDDEN]: false });
    await resource.create({ name: "Coupe", [HIDDEN]: true });

    expect(sent(calls, "update")[2]).toEqual({ [HIDDEN]: true });
    expect(sent(calls, "create")[1]).toEqual({ name: "Coupe", [HIDDEN]: false });
  });

  it("should_filter_and_sort_by_the_stored_value_of_the_shown_one", async () => {
    const { resource, calls } = groups();

    await resource.list(
      createQuery({
        filters: [
          { field: HIDDEN, op: "eq", value: true },
          { field: HIDDEN, op: "isNull", value: false },
        ],
        sort: [{ field: HIDDEN, dir: "asc" }],
      }),
    );
    await resource.list(createQuery({ filters: [{ field: HIDDEN, op: "in", value: [false] }] }));

    expect(listed(calls)).toEqual([
      expect.objectContaining({
        filters: [
          { field: HIDDEN, op: "eq", value: false },
          { field: HIDDEN, op: "isNull", value: false },
        ],
        sort: [{ field: HIDDEN, dir: "desc" }],
      }),
      expect.objectContaining({ filters: [{ field: HIDDEN, op: "in", value: [true] }] }),
    ]);
  });

  it("should_turn_a_generated_default_into_the_shown_value", () => {
    const { resource } = groups();

    expect(resource.def.fields.find((field) => field.name === HIDDEN)?.default).toBe(true);
  });

  it("should_reject_invert_on_a_field_that_is_not_boolean", () => {
    const config = resolveConfig(makeGenerated({ resources: [GROUP_RESOURCE] }), {
      resources: { [GROUPS]: { fields: { name: { invert: true } } } },
    });

    expect(validateConfig(config).map((issue) => issue.path)).toContain(
      `resources.${GROUPS}.fields.name.invert`,
    );
  });

  it("should_flip_filter_values_that_arrive_as_text", async () => {
    const { resource, calls } = groups();

    await resource.list(
      createQuery({
        filters: [
          { field: HIDDEN, op: "eq", value: "true" },
          { field: HIDDEN, op: "neq", value: "false" },
          { field: HIDDEN, op: "notIn", value: ["false"] },
        ],
      }),
    );
    await resource.list(createQuery({ filters: [{ field: HIDDEN, op: "in", value: ["true"] }] }));

    expect(listed(calls)).toEqual([
      expect.objectContaining({
        filters: [
          { field: HIDDEN, op: "eq", value: false },
          { field: HIDDEN, op: "neq", value: true },
          { field: HIDDEN, op: "notIn", value: [true] },
        ],
      }),
      expect.objectContaining({ filters: [{ field: HIDDEN, op: "in", value: [false] }] }),
    ]);
  });

  it("should_refuse_a_filter_it_cannot_flip_before_sending_it", async () => {
    const { resource, calls } = groups();

    await expect(
      resource.list(createQuery({ filters: [{ field: HIDDEN, op: "gt", value: false }] })),
    ).rejects.toThrow();
    await expect(
      resource.list(createQuery({ filters: [{ field: HIDDEN, op: "eq", value: "maybe" }] })),
    ).rejects.toThrow();
    expect(calls.some((call) => call.method === "list")).toBe(false);
  });

  it("should_send_the_stored_filter_for_a_bulk_write_on_all_matching_records", async () => {
    const { resource, calls } = groups();
    const query = createQuery({ filters: [{ field: HIDDEN, op: "eq", value: "true" }] });

    await resource.updateMany({ kind: "query", query, except: [] }, { [HIDDEN]: false });
    await resource.deleteMany({ kind: "query", query, except: [] });

    const stored = {
      kind: "query",
      query: { ...query, filters: [{ field: HIDDEN, op: "eq", value: false }] },
      except: [],
    };
    expect(sent(calls, "updateMany").slice(1, 3)).toEqual([stored, { [HIDDEN]: true }]);
    expect(sent(calls, "deleteMany")[1]).toEqual(stored);
  });

  it("should_send_the_stored_value_through_write_routes", async () => {
    const routed = makeResource({
      ...GROUP_RESOURCE,
      writes: {
        create: { operation: "groups.add" },
        update: { operation: "groups.patch" },
        transitions: [
          { field: HIDDEN, operation: "groups.hide", input: { id: "group_id", value: "hidden" } },
        ],
      },
    });
    const operations = ["groups.add", "groups.patch", "groups.hide"].map((id) =>
      makeOperation({ id, resource: GROUPS, scope: "collection" }),
    );
    const { adapter, calls } = fakeAdapter({
      invoke: () => Promise.resolve({ ...SHOWN }),
    });
    const config = resolveConfig(makeGenerated({ resources: [routed], operations }), {
      resources: { [GROUPS]: { fields: { [HIDDEN]: { invert: true } } } },
    });
    const resource = createAdmin(config, { adapter }).resource(GROUPS);

    const created = await resource.create({ name: "Coupe", [HIDDEN]: false });
    const moved = await resource.update(RECORD_ID, { [HIDDEN]: false });

    const bodies = calls
      .filter((call) => call.method === "invoke")
      .map((call) => {
        const input = call.args[1];
        return typeof input === "object" && input !== null && "body" in input
          ? input.body
          : undefined;
      });
    expect(bodies).toEqual([
      { name: "Coupe", [HIDDEN]: true },
      { group_id: RECORD_ID, hidden: true },
    ]);
    expect(created[HIDDEN]).toBe(true);
    expect(moved[HIDDEN]).toBe(true);
  });

  it("should_reject_invert_where_a_write_goes_through_an_operation", () => {
    const validated = makeResource({
      ...GROUP_RESOURCE,
      validation: { server: { operationId: "groups.check" } },
    });
    const overrides = {
      resources: { [GROUPS]: { fields: { [HIDDEN]: { invert: true } } } },
    };
    const path = `resources.${GROUPS}.fields.${HIDDEN}.invert`;

    for (const resource of [validated]) {
      const config = resolveConfig(makeGenerated({ resources: [resource] }), overrides);
      expect(validateConfig(config).map((issue) => issue.path)).toContain(path);
    }
    const acted = resolveConfig(makeGenerated({ resources: [GROUP_RESOURCE] }), overrides);
    const hide: ActionDef = {
      operationId: "groups.hide",
      resource: GROUPS,
      label: "Hide",
      placement: ["row"],
      destructive: false,
      input: { hidden: `$record.${HIDDEN}` },
    };
    const withAction = { ...acted, actions: [hide] };
    expect(validateConfig(withAction).map((issue) => issue.path)).toContain(path);
  });
});
