import { describe, expect, it } from "vitest";
import type { DataAdapter } from "../../src/adapter/index.js";
import { createAdmin, resolveConfig, validateConfig } from "../../src/index.js";
import type { ConfigOverrides } from "../../src/index.js";
import type { OperationDef, PlainRecord } from "../../src/model/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const TASK_ID = "task-1";
const OTHER_ID = "task-2";
const THIRD_ID = "task-3";
const TOKEN = "secret-token";

const rpc = (id: string): OperationDef =>
  makeOperation({ id, method: "post", path: `/rpc/${id}`, resource: undefined, scope: "other" });

const TASKS = makeResource({
  name: "tasks",
  label: "Tasks",
  path: "/tasks",
  fields: [
    makeField({ name: "id", type: "string", readOnly: true }),
    makeField({ name: "title" }),
    makeField({ name: "status", type: "enum" }),
  ],
});
const INVITATIONS = makeResource({
  name: "invitations",
  label: "Invitations",
  path: "/invitations",
  fields: [
    makeField({ name: "id", type: "string", readOnly: true }),
    makeField({ name: "email", type: "email" }),
    makeField({ name: "role" }),
  ],
  operations: { list: true, get: true, create: false, update: false, delete: true },
});

const OVERRIDES: ConfigOverrides = {
  resources: {
    invitations: {
      writes: {
        create: { operation: "create_invitation", input: { email: "p_email", role: "p_role" } },
      },
    },
    tasks: {
      writes: {
        transitions: [
          {
            field: "status",
            operation: "transition_task_status",
            input: { id: "p_task_id", value: "p_status" },
            bulk: {
              operation: "bulk_move_tasks",
              input: { ids: "p_task_ids", value: "p_to_status", from: "p_from_status" },
            },
          },
        ],
      },
    },
  },
};

interface Invoked {
  readonly operation: string;
  readonly body: unknown;
}

function setup(adapter: Partial<DataAdapter> = {}, overrides: ConfigOverrides = OVERRIDES) {
  const invoked: Invoked[] = [];
  const fake = fakeAdapter({
    invoke: (operation, input) => {
      invoked.push({ operation: operation.id, body: input?.body });
      if (operation.id === "create_invitation") {
        return Promise.resolve({ invitation: { id: "inv-1", email: "a@b.test" }, token: TOKEN });
      }
      if (operation.id === "bulk_move_tasks") return Promise.resolve([]);
      return Promise.resolve({ id: TASK_ID, status: "done" });
    },
  });
  const config = resolveConfig(
    makeGenerated({
      resources: [TASKS, INVITATIONS],
      operations: [
        rpc("create_invitation"),
        rpc("update_invitation"),
        rpc("transition_task_status"),
        rpc("bulk_move_tasks"),
      ],
    }),
    overrides,
  );
  const admin = createAdmin(config, { adapter: { ...fake.adapter, ...adapter } });
  return { admin, invoked, calls: fake.calls };
}

describe("create routed through an operation", () => {
  it("should_invoke_the_operation_with_mapped_input_when_a_create_route_is_declared", async () => {
    const { admin, invoked, calls } = setup();

    const created = await admin
      .resource("invitations")
      .create({ email: "a@b.test", role: "member", id: "ignored" });

    expect(invoked).toEqual([
      { operation: "create_invitation", body: { p_email: "a@b.test", p_role: "member" } },
    ]);
    expect(created).toEqual({ invitation: { id: "inv-1", email: "a@b.test" }, token: TOKEN });
    expect(calls.some((call) => call.method === "create")).toBe(false);
  });

  it("should_offer_create_when_a_create_route_is_declared", () => {
    const { admin } = setup();

    expect(admin.resource("invitations").def.operations.create).toBe(true);
  });

  it("should_report_a_route_to_an_unknown_operation_when_the_config_is_validated", () => {
    const { admin } = setup(
      {},
      { resources: { invitations: { writes: { create: { operation: "missing" } } } } },
    );

    const issues = validateConfig(admin.config);

    expect(issues).toContainEqual(
      expect.objectContaining({
        code: "writes.unknownOperation",
        path: "resources.invitations.writes.create.operation",
      }),
    );
  });
});

describe("field changes routed through a transition", () => {
  it("should_invoke_the_transition_when_the_status_changes_alone", async () => {
    const { admin, invoked, calls } = setup();

    const moved = await admin.resource("tasks").update(TASK_ID, { status: "done" });

    expect(invoked).toEqual([
      { operation: "transition_task_status", body: { p_task_id: TASK_ID, p_status: "done" } },
    ]);
    expect(moved).toEqual({ id: TASK_ID, status: "done" });
    expect(calls.some((call) => call.method === "update")).toBe(false);
  });

  it("should_update_the_other_fields_after_the_transition_when_both_change", async () => {
    const { admin, invoked, calls } = setup();

    await admin.resource("tasks").update(TASK_ID, { status: "done", title: "Ship" });

    expect(invoked.map((call) => call.operation)).toEqual(["transition_task_status"]);
    const update = calls.find((call) => call.method === "update");
    expect(update?.args.slice(1, 3)).toEqual([TASK_ID, { title: "Ship" }]);
  });

  it("should_update_plainly_when_no_transition_covers_the_field", async () => {
    const { admin, invoked } = setup();

    await admin.resource("tasks").update(TASK_ID, { title: "Ship" });

    expect(invoked).toEqual([]);
  });

  it("should_move_each_source_status_once_when_ids_are_moved_in_bulk", async () => {
    const current: PlainRecord[] = [
      { id: TASK_ID, status: "todo" },
      { id: OTHER_ID, status: "review" },
      { id: THIRD_ID, status: "todo" },
    ];
    const { admin, invoked } = setup({
      getMany: () => Promise.resolve({ records: current, missing: [] }),
    });

    const result = await admin
      .resource("tasks")
      .updateMany({ kind: "ids", ids: [TASK_ID, OTHER_ID, THIRD_ID] }, { status: "done" });

    expect(invoked).toEqual([
      {
        operation: "bulk_move_tasks",
        body: { p_task_ids: [TASK_ID, THIRD_ID], p_from_status: "todo", p_to_status: "done" },
      },
      {
        operation: "bulk_move_tasks",
        body: { p_task_ids: [OTHER_ID], p_from_status: "review", p_to_status: "done" },
      },
    ]);
    expect(result.succeeded).toEqual([TASK_ID, THIRD_ID, OTHER_ID]);
  });

  it("should_report_a_failed_group_when_its_move_is_refused", async () => {
    const refusal = new Error("Task status changed");
    const { admin } = setup({
      getMany: () =>
        Promise.resolve({
          records: [
            { id: TASK_ID, status: "todo" },
            { id: OTHER_ID, status: "review" },
          ],
          missing: [],
        }),
      invoke: (_operation, input) =>
        JSON.stringify(input?.body).includes("review")
          ? Promise.reject(refusal)
          : Promise.resolve([]),
    });

    const result = await admin
      .resource("tasks")
      .updateMany({ kind: "ids", ids: [TASK_ID, OTHER_ID] }, { status: "done" });

    expect(result.succeeded).toEqual([TASK_ID]);
    expect(result.failed.map((failure) => failure.id)).toEqual([OTHER_ID]);
  });

  it("should_update_plainly_when_the_bulk_selection_is_a_query", async () => {
    const { admin, invoked, calls } = setup();

    await admin.resource("tasks").updateMany(
      {
        kind: "query",
        query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 25 } },
        except: [],
      },
      { status: "done" },
    );

    expect(invoked).toEqual([]);
    expect(calls.some((call) => call.method === "updateMany")).toBe(true);
  });
});

describe("update routed through an operation", () => {
  it("should_offer_update_when_an_update_route_is_declared", () => {
    const { admin } = setup(
      {},
      { resources: { invitations: { writes: { update: { operation: "update_invitation" } } } } },
    );

    expect(admin.resource("invitations").def.operations.update).toBe(true);
  });
});
