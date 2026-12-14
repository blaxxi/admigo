import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  eventChange,
  eventSubject,
  eventTarget,
  payloadDetails,
} from "../../src/entities/resource/model/event";
import type { EventPlan } from "../../src/entities/resource/model/event";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: false, ...extra };
}

const ACTIVITY: ResourceDef = {
  name: "activity_log",
  label: "Activity",
  path: "/activity_log",
  idField: "id",
  fields: [field("id", "integer"), field("action", "text"), field("payload", "json")],
  operations: { list: true, get: true, create: false, update: false, delete: false },
};
const PLAN: EventPlan = {
  person: undefined,
  assignee: undefined,
  parent: undefined,
  event: undefined,
  body: undefined,
  time: undefined,
  status: undefined,
};
const NAMES = ["tasks", "projects", "activity_log"];
const PAYLOAD = field("payload", "json");

describe("event model", () => {
  it("should_find_the_target_record_named_in_the_payload", () => {
    const row = { payload: { to: "review", from: "todo", task_id: "t1" } };

    expect(eventTarget(ACTIVITY, PLAN, row, NAMES)).toEqual({ resource: "tasks", id: "t1" });
  });

  it("should_prefer_the_parent_relation_when_the_event_has_one", () => {
    const parent = field("project_id", "relation", {
      relation: { resource: "projects", kind: "belongsTo" },
    });

    expect(eventTarget(ACTIVITY, { ...PLAN, parent }, { project_id: "p1" }, NAMES)).toEqual({
      resource: "projects",
      id: "p1",
    });
  });

  it("should_read_a_from_and_to_change", () => {
    expect(eventChange(ACTIVITY, { payload: { from: "todo", to: "review" } })).toEqual({
      from: "todo",
      to: "review",
    });
    expect(eventChange(ACTIVITY, { payload: { comment_id: "c1" } })).toBeUndefined();
  });

  it("should_leave_the_target_and_the_change_out_of_the_payload_details", () => {
    const payload = {
      task_id: "40000000-0000-4000-8000-000000000001",
      from: "backlog",
      to: "todo",
      note: "Moved after review",
    };

    expect(payloadDetails(ACTIVITY, PLAN, { payload }, NAMES, PAYLOAD)).toEqual([
      { key: "note", kind: "text", value: "Moved after review" },
    ]);
  });

  it("should_show_another_named_record_as_a_record_and_drop_unknown_ids", () => {
    const payload = {
      task_id: "t1",
      project_id: "p1",
      webhook_id: "40000000-0000-4000-8000-000000000002",
    };

    expect(payloadDetails(ACTIVITY, PLAN, { payload }, NAMES, PAYLOAD)).toEqual([
      { key: "project_id", kind: "record", resource: "projects", id: "p1" },
    ]);
  });

  it("should_find_the_subject_named_by_the_action_and_the_payload_id", () => {
    const action = field("action", "text");
    const plan = { ...PLAN, event: action };
    const names = [...NAMES, "comments", "invitations"];

    expect(
      eventSubject(ACTIVITY, plan, { action: "comments.insert", payload: { id: "c1" } }, names),
    ).toEqual({ resource: "comments", id: "c1" });
    expect(
      eventSubject(ACTIVITY, plan, { action: "invitation.created", payload: { id: "i1" } }, names),
    ).toEqual({ resource: "invitations", id: "i1" });
  });

  it("should_have_no_subject_when_the_action_or_the_id_is_missing", () => {
    const action = field("action", "text");
    const plan = { ...PLAN, event: action };

    expect(
      eventSubject(
        ACTIVITY,
        plan,
        { action: "task.status_changed", payload: { task_id: "t1" } },
        NAMES,
      ),
    ).toBeUndefined();
    expect(
      eventSubject(ACTIVITY, plan, { action: "login", payload: { id: "x" } }, NAMES),
    ).toBeUndefined();
    expect(eventSubject(ACTIVITY, PLAN, { payload: { id: "t1" } }, NAMES)).toBeUndefined();
  });

  it("should_prefer_the_record_named_in_the_payload_over_a_broader_parent", () => {
    const parent = field("project_id", "relation", {
      relation: { resource: "projects", kind: "belongsTo" },
    });
    const row = { project_id: "p1", payload: { task_id: "t1" } };

    expect(eventTarget(ACTIVITY, { ...PLAN, parent }, row, NAMES)).toEqual({
      resource: "tasks",
      id: "t1",
    });
  });
});
