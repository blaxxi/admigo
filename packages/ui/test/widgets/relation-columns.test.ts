import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { aggregateColumn } from "../../src/widgets/resource-table/model/aggregates";

const OPERATIONS = { list: true, get: true, create: true, update: true, delete: true } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true, ...extra };
}

const subscriptions: ResourceDef = {
  name: "subscriptions",
  label: "Plan",
  path: "subscriptions",
  idField: "organization_id",
  key: ["organization_id"],
  fields: [
    field("organization_id", "relation", {
      relation: { kind: "belongsTo", resource: "organizations" },
    }),
    field("plan", "enum", { enumValues: ["free", "team"] }),
  ],
  operations: OPERATIONS,
};

const projects: ResourceDef = {
  ...subscriptions,
  name: "projects",
  label: "Projects",
  idField: "id",
  key: ["id"],
  fields: [field("id", "string"), field("name", "string")],
};

const counts = new Map([["org-1", 1]]);

describe("relation columns", () => {
  it("should_show_the_record_itself_when_a_parent_has_at_most_one", () => {
    const column = aggregateColumn(
      { id: "subscriptions:count", target: subscriptions, label: "Plan", type: "integer" },
      counts,
      "id",
    );

    expect(column.kind).toBe("relation");
    expect(column.field.relation).toEqual({ kind: "belongsTo", resource: "subscriptions" });
    expect(column.read({ id: "org-1" })).toBe("org-1");
    expect(column.read({ id: "org-2" })).toBeUndefined();
  });

  it("should_count_the_records_of_a_parent_that_can_have_many", () => {
    const column = aggregateColumn(
      { id: "projects:count", target: projects, label: "Projects", type: "integer" },
      counts,
      "id",
    );

    expect(column.kind).toBe("number");
    expect(column.read({ id: "org-1" })).toBe(1);
    expect(column.read({ id: "org-2" })).toBe(0);
  });
});
