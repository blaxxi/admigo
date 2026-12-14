import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import type { CellKind } from "../../src/entities/resource";
import type { ColumnSpec } from "../../src/widgets/resource-table/model/columns";
import { rowFacts, stackPlan } from "../../src/widgets/resource-table/model/stack";

function column(id: string, kind: CellKind): ColumnSpec {
  const field: FieldDef = {
    name: id,
    type: "string",
    label: id,
    nullable: false,
    readOnly: false,
    required: false,
  };
  return { id, field, kind, sortable: true, read: (row) => row[id] };
}

const ORDER_COLUMNS = [
  column("id", "primary"),
  column("customer", "relation"),
  column("status", "status"),
  column("total", "money"),
  column("payment", "payment"),
  column("placed_on", "date"),
];

function typed(id: string, kind: CellKind, type: FieldDef["type"]): ColumnSpec {
  const base = column(id, kind);
  return { ...base, field: { ...base.field, type } };
}

function resourceOf(columns: readonly ColumnSpec[], sort?: string): ResourceDef {
  return {
    name: "things",
    label: "Things",
    path: "/things",
    idField: "id",
    fields: columns.map((entry) => entry.field),
    operations: { list: true, get: true, create: true, update: true, delete: true },
    ...(sort === undefined
      ? {}
      : {
          views: [
            {
              id: "all",
              resource: "things",
              name: "All",
              scope: "global",
              isDefault: true,
              query: {
                filters: [],
                sort: [{ field: sort, dir: "desc" }],
                page: { kind: "offset", page: 1, perPage: 50 },
              },
            },
          ],
        }),
  };
}

function ids(entries: readonly { readonly column: ColumnSpec }[]): string[] {
  return entries.map((entry) => entry.column.id);
}

describe("stackPlan", () => {
  it("should_lead_with_the_title_and_end_with_the_amount_when_a_row_has_money", () => {
    const plan = stackPlan(ORDER_COLUMNS);

    expect(plan.title?.id).toBe("id");
    expect(plan.trailing?.id).toBe("total");
  });

  it("should_keep_three_key_facts_with_the_status_first_when_the_row_has_one", () => {
    expect(ids(stackPlan(ORDER_COLUMNS).facts)).toEqual(["status", "customer", "placed_on"]);
  });

  it("should_keep_the_time_of_a_row_that_has_many_relations", () => {
    const trips = [
      column("reference", "primary"),
      column("status", "status"),
      column("route", "relation"),
      column("vehicle", "relation"),
      column("driver", "relation"),
      column("starts_at", "datetime"),
      column("ends_at", "datetime"),
    ];

    expect(ids(stackPlan(trips).facts)).toEqual(["status", "route", "starts_at"]);
  });

  it("should_label_numbers_and_dates_but_not_chips_when_facts_are_listed", () => {
    const plan = stackPlan(ORDER_COLUMNS);

    expect(plan.facts.map((fact) => fact.labeled)).toEqual([false, false, true]);
  });

  it("should_keep_every_metric_as_a_labeled_fact_when_a_row_is_a_period", () => {
    const plan = stackPlan([
      column("month", "primary"),
      column("tasks_created", "number"),
      column("comments", "number"),
      column("status_changes", "number"),
    ]);

    expect(ids(plan.facts)).toEqual(["tasks_created", "comments", "status_changes"]);
    expect(plan.facts.every((fact) => fact.labeled)).toBe(true);
  });

  it("should_list_a_related_total_as_a_labeled_fact_when_the_amount_is_not_the_row_own", () => {
    const plan = stackPlan([
      column("name", "primary"),
      column("created_at", "datetime"),
      column("orders:count", "number"),
      column("orders:sum", "money"),
    ]);

    expect(plan.trailing).toBeUndefined();
    expect(ids(plan.facts)).toEqual(["orders:sum", "orders:count", "created_at"]);
    expect(plan.facts.every((fact) => fact.labeled)).toBe(true);
  });

  it("should_use_the_first_column_as_title_when_no_column_is_primary", () => {
    const plan = stackPlan([
      column("severity", "status"),
      column("type", "tag"),
      column("occurred", "datetime"),
    ]);

    expect(plan.title?.id).toBe("severity");
    expect(ids(plan.facts)).toEqual(["type", "occurred"]);
    expect(plan.trailing).toBeUndefined();
  });

  it("should_keep_the_date_that_drives_the_resource_over_another_date", () => {
    const columns = [
      column("id", "primary"),
      column("customer", "relation"),
      column("status", "status"),
      column("total", "money"),
      typed("payment.due_on", "date", "date"),
      typed("placed_at", "datetime", "datetime"),
    ];

    const plan = stackPlan(columns, resourceOf(columns, "placed_at"));

    expect(ids(plan.facts)).toContain("placed_at");
    expect(ids(plan.facts)).not.toContain("payment.due_on");
  });

  it("should_keep_the_only_other_column_of_a_two_column_log_on_a_phone", () => {
    const columns = [
      typed("chatId", "relation", "relation"),
      typed("createdAt", "datetime", "datetime"),
    ];

    const plan = stackPlan(columns, resourceOf(columns));

    expect(plan.title?.id).toBe("chatId");
    expect(ids(plan.facts)).toEqual(["createdAt"]);
  });

  it("should_keep_the_due_date_of_a_task", () => {
    const columns = [
      column("title", "primary"),
      column("status", "status"),
      column("assignee", "relation"),
      column("labels", "chips"),
      column("project", "relation"),
      typed("due_on", "date", "date"),
    ];

    const plan = stackPlan(columns, resourceOf(columns));

    expect(ids(plan.facts)).toEqual(["status", "assignee", "due_on"]);
  });

  it("should_keep_the_email_of_a_person", () => {
    const columns = [
      column("name", "primary"),
      column("email", "email"),
      column("phones", "list"),
      typed("created_at", "datetime", "datetime"),
    ];

    const plan = stackPlan(columns, resourceOf(columns));

    expect(ids(plan.facts)[0]).toBe("email");
  });

  it("should_lead_an_event_row_with_its_target", () => {
    const columns = [
      column("id", "primary"),
      column("actor", "relation"),
      typed("action", "status", "enum"),
      typed("payload", "json", "json"),
      typed("created_at", "datetime", "datetime"),
    ];

    const plan = stackPlan(columns, resourceOf(columns));

    expect(plan.title?.id).toBe("payload");
  });

  it("should_head_an_untitled_event_row_with_what_happened_not_its_id", () => {
    const columns = [
      column("id", "primary"),
      column("actor", "relation"),
      typed("payload", "json", "json"),
      typed("created_at", "datetime", "datetime"),
    ];
    const def = {
      ...resourceOf(columns),
      fields: [...resourceOf(columns).fields, { ...column("action", "text").field }],
    };

    const plan = stackPlan(columns, def);

    expect(plan.title?.id).toBe("payload");
    expect(ids(plan.facts)).not.toContain("id");
  });

  it("should_leave_out_a_labeled_count_that_is_zero_or_a_fact_with_no_value", () => {
    const tasks = { ...typed("tasks:count", "number", "integer"), emptyAtZero: true };
    const rating = typed("rating", "number", "number");
    const note = typed("note", "text", "string");
    const facts = [
      { column: tasks, labeled: true },
      { column: rating, labeled: true },
      { column: note, labeled: true },
    ];

    const shown = rowFacts(facts, { "tasks:count": 0, rating: 0, note: "" });

    expect(shown.map(({ column }) => column.id)).toEqual(["rating"]);
  });

  it("should_show_a_persons_phone_before_counts_without_a_label", () => {
    const phones: ColumnSpec = {
      ...typed("phones", "list", "list"),
      field: {
        ...typed("phones", "list", "list").field,
        items: { ...typed("phone", "text", "string").field, format: "phone" },
      },
    };
    const columns = [
      column("name", "primary"),
      phones,
      { ...typed("tasks:count", "number", "integer"), emptyAtZero: true },
      { ...typed("projects:count", "number", "integer"), emptyAtZero: true },
    ];

    const plan = stackPlan(columns, resourceOf(columns));

    expect(plan.facts[0]).toEqual({ column: phones, labeled: false });
  });
});
