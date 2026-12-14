import { describe, expect, it } from "vitest";
import { feedPlan } from "../../src/widgets/resource-table/model/feed";
import { teamflowAdmin } from "../msw/teamflow";

const admin = teamflowAdmin({}, [], {
  tasks: {
    assignee_id: { type: "relation", relation: { resource: "profiles", kind: "belongsTo" } },
  },
});

function plan(parent: string, relation: string) {
  const owner = admin.resource(parent).def;
  const found = owner.relations?.find((candidate) => candidate.name === relation);
  if (found === undefined) throw new Error(`${parent} has no ${relation}`);
  return feedPlan(admin, admin.resource(found.resource).def, found);
}

describe("feedPlan", () => {
  it("should_read_comments_of_a_task_as_a_feed", () => {
    expect(plan("tasks", "comments_task_id")?.body.name).toBe("body");
  });

  it("should_keep_titled_records_such_as_tasks_out_of_the_feed", () => {
    expect(plan("profiles", "tasks_created_by")).toBeUndefined();
  });
});
