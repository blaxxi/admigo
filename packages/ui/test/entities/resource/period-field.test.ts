import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { defaultQuery } from "../../../src/entities/resource/model/defaults";
import { periodField, periodUnit } from "../../../src/entities/resource/model/period";
import {
  availableColumns,
  defaultColumnIds,
} from "../../../src/widgets/resource-table/model/columns";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: true, required: false, ...extra };
}

function usage(fields: readonly FieldDef[]): ResourceDef {
  return {
    name: "monthly_usage",
    label: "Usage",
    path: "/monthly_usage",
    idField: "_key",
    key: ["organization_id", "month"],
    fields,
    operations: { list: true, get: false, create: false, update: false, delete: false },
  };
}

const USAGE = usage([
  field("organization_id", "relation", {
    relation: { kind: "belongsTo", resource: "organizations" },
  }),
  field("tasks_created", "integer"),
  field("comments_created", "integer"),
  field("month", "date", { sortable: true }),
]);

describe("period fields", () => {
  it.each([
    ["month", "month"],
    ["week_start", "week"],
    ["year", "year"],
    ["day", "day"],
  ] as const)("should_read_the_%s_field_as_a_%s_period", (name, unit) => {
    expect(periodUnit(field(name, "date"))).toBe(unit);
  });

  it("should_not_read_an_ordinary_date_as_a_period", () => {
    expect(periodUnit(field("due_on", "date"))).toBeUndefined();
  });

  it("should_key_an_untitled_metric_resource_by_its_period", () => {
    expect(periodField(USAGE)?.name).toBe("month");
  });

  it("should_not_key_a_titled_resource_by_a_period", () => {
    const titled = usage([field("name", "string"), field("month", "date")]);

    expect(periodField(titled)).toBeUndefined();
  });

  it("should_sort_a_period_keyed_resource_newest_period_first", () => {
    expect(defaultQuery(USAGE).sort).toEqual([{ field: "month", dir: "desc" }]);
  });

  it("should_put_the_period_column_first", () => {
    expect(defaultColumnIds(USAGE, availableColumns(USAGE, {}))[0]).toBe("month");
  });
});

describe("feed-like defaults", () => {
  const COMMENTS: ResourceDef = {
    name: "comments",
    label: "Comments",
    path: "/comments",
    idField: "id",
    fields: [
      field("id", "string", { format: "uuid" }),
      field("task_id", "relation", { relation: { kind: "belongsTo", resource: "tasks" } }),
      field("author_id", "relation", { relation: { kind: "belongsTo", resource: "people" } }),
      field("body", "text"),
      field("created_at", "datetime", { sortable: true }),
    ],
    operations: { list: true, get: true, create: true, update: true, delete: true },
  };

  it("should_sort_untitled_posts_newest_first_like_their_feed", () => {
    expect(defaultQuery(COMMENTS).sort).toEqual([{ field: "created_at", dir: "desc" }]);
  });

  it("should_show_the_body_of_untitled_posts_in_the_table", () => {
    expect(defaultColumnIds(COMMENTS, availableColumns(COMMENTS, {}))).toContain("body");
  });
});
