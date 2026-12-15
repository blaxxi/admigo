import { resolveConfig } from "@admigo/core";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { introspectOpenApi } from "@admigo/core/openapi";
import { describe, expect, it } from "vitest";
import {
  availableColumns,
  defaultColumnIds,
  HIDE_TIERS,
  relatedColumnIds,
  hideTiers,
  sizingKind,
} from "../../src/widgets/resource-table/model/columns";
import { KIND_LIMITS } from "../../src/entities/resource";
import { ESSENTIAL } from "../../src/widgets/resource-table/model/sizing";
import lumenStoreSpec from "../../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: false, ...extra };
}

function resource(fields: readonly FieldDef[]): ResourceDef {
  return {
    name: "comments",
    label: "Comments",
    path: "/comments",
    idField: "id",
    fields,
    operations: { list: true, get: true, create: true, update: true, delete: true },
  };
}

function defaults(def: ResourceDef): readonly string[] {
  return defaultColumnIds(def, availableColumns(def, {}));
}

describe("default columns", () => {
  it("should_leave_out_a_uuid_primary_key", () => {
    const def = resource([
      field("id", "string", { format: "uuid", readOnly: true }),
      field("body", "string"),
    ]);

    expect(defaults(def)).not.toContain("id");
  });

  it("should_keep_a_short_numeric_id_like_an_order_number", () => {
    const def = resource([field("id", "integer"), field("total", "number")]);

    expect(defaults(def)).toContain("id");
  });

  it("should_leave_out_updated_at_when_created_at_is_there", () => {
    const def = resource([
      field("id", "integer"),
      field("created_at", "datetime"),
      field("updated_at", "datetime"),
    ]);

    expect(defaults(def)).toEqual(expect.arrayContaining(["created_at"]));
    expect(defaults(def)).not.toContain("updated_at");
  });

  it("should_keep_updated_at_when_it_is_the_only_timestamp", () => {
    const def = resource([field("id", "integer"), field("updatedAt", "datetime")]);

    expect(defaults(def)).toContain("updatedAt");
  });

  it("should_leave_coordinates_to_the_map", () => {
    const def = resource([
      field("id", "integer"),
      field("name", "string"),
      field("latitude", "number"),
      field("longitude", "number"),
    ]);

    expect(defaults(def)).toEqual(["name"]);
  });

  it("should_leave_a_color_to_the_dot_beside_the_title", () => {
    const def = resource([
      field("id", "integer"),
      field("name", "string"),
      field("color", "string"),
    ]);

    expect(defaults(def)).toEqual(["name"]);
  });

  it("should_keep_a_color_column_when_no_title_carries_its_dot", () => {
    const def = resource([field("id", "integer"), field("color", "string")]);

    expect(defaults(def)).toContain("color");
  });

  it("should_leave_out_a_gallery_when_the_title_already_shows_the_record_image", () => {
    const def = resource([
      field("id", "integer"),
      field("name", "string"),
      field("image_url", "image"),
      field("images", "list", { items: field("item", "image") }),
    ]);

    expect(defaults(def)).not.toContain("images");
  });

  it("should_keep_a_gallery_when_the_record_has_no_image_of_its_own", () => {
    const def = resource([
      field("id", "integer"),
      field("name", "string"),
      field("images", "list", { items: field("item", "image") }),
    ]);

    expect(defaults(def)).toContain("images");
  });
});

describe("column hide order", () => {
  const style = { glyph: "dashed", hue: "neutral" } as const;
  const people = { relation: { kind: "belongsTo", resource: "people" } } as const;
  const projects = { relation: { kind: "belongsTo", resource: "projects" } } as const;

  it("should_hide_audit_dates_first_then_ids_then_secondary_text_and_keep_the_title", () => {
    const def = resource([
      field("id", "integer", { readOnly: true }),
      field("title", "string"),
      field("email", "string"),
      field("notes", "string"),
      field("created_by", "relation", people),
      field("project", "relation", projects),
      field("estimate", "integer"),
      field("created_at", "datetime"),
    ]);

    const tiers = Object.fromEntries(hideTiers(def, availableColumns(def, {})));

    expect(tiers).toEqual({
      id: HIDE_TIERS.id,
      title: ESSENTIAL,
      email: HIDE_TIERS.key,
      notes: HIDE_TIERS.spare,
      created_by: HIDE_TIERS.spare,
      project: HIDE_TIERS.key,
      estimate: HIDE_TIERS.fact,
      created_at: HIDE_TIERS.audit,
    });
  });

  it("should_rank_the_date_that_drives_the_resource_above_secondary_relations_and_chips", () => {
    const def = resource([
      field("title", "string"),
      field("status", "enum", { enumValues: ["todo", "done"] }),
      field("priority", "enum", { enumValues: ["low", "high"] }),
      field("assignee", "relation", people),
      field("project", "relation", projects),
      field("labels", "list", { items: field("label", "string") }),
      field("due_on", "date"),
    ]);
    const statuses = {
      "comments.status": { todo: style, done: style },
      "comments.priority": { low: style, high: style },
    };

    const tiers = Object.fromEntries(hideTiers(def, availableColumns(def, statuses)));

    expect(tiers).toMatchObject({
      title: ESSENTIAL,
      status: ESSENTIAL,
      priority: HIDE_TIERS.fact,
      assignee: HIDE_TIERS.key,
      project: HIDE_TIERS.secondary,
      due_on: HIDE_TIERS.lead,
    });
    expect(tiers.labels ?? ESSENTIAL).toBeLessThan(tiers.due_on ?? 0);
    expect(tiers.assignee ?? ESSENTIAL).toBeLessThan(tiers.due_on ?? 0);
  });

  it("should_rank_a_field_a_saved_view_filters_by_above_a_chip_list", () => {
    const def = {
      ...resource([
        field("title", "string"),
        field("status", "enum", { enumValues: ["todo", "done"] }),
        field("priority", "enum", { enumValues: ["low", "high"] }),
        field("labels", "list", { items: field("label", "string") }),
      ]),
      views: [
        {
          id: "urgent",
          resource: "comments",
          name: "Urgent",
          scope: "global",
          query: {
            filters: [{ field: "priority", op: "eq", value: "high" }],
            sort: [],
            page: { kind: "offset", page: 1, perPage: 50 },
          },
        },
      ],
    } satisfies ResourceDef;
    const statuses = {
      "comments.status": { todo: style, done: style },
      "comments.priority": { low: style, high: style },
    };

    const tiers = hideTiers(def, availableColumns(def, statuses));

    expect(tiers.get("priority") ?? 0).toBeGreaterThan(HIDE_TIERS.secondary);
  });

  it("should_rank_a_relation_shown_in_a_panel_beside_the_table_below_money", () => {
    const def = resource([
      field("name", "string"),
      field("category", "relation", projects),
      field("price", "money"),
    ]);

    const tiers = hideTiers(def, availableColumns(def, {}), {
      keep: new Set(["category"]),
      beside: "projects",
    });

    expect(tiers.get("category") ?? ESSENTIAL).toBeLessThan(tiers.get("price") ?? 0);
  });

  it("should_rank_the_default_sort_date_as_a_key_date", () => {
    const def = {
      ...resource([
        field("id", "integer"),
        field("total", "money"),
        field("placed_at", "datetime"),
      ]),
      views: [
        {
          id: "all",
          resource: "comments",
          name: "All",
          scope: "global",
          isDefault: true,
          query: {
            filters: [],
            sort: [{ field: "placed_at", dir: "desc" }],
            page: { kind: "offset", page: 1, perPage: 50 },
          },
        },
      ],
    } satisfies ResourceDef;

    const tiers = hideTiers(def, availableColumns(def, {}));

    expect(tiers.get("placed_at")).toBe(HIDE_TIERS.lead);
  });

  it("should_never_hide_a_column_that_is_sorted_filtered_or_shown_by_the_user", () => {
    const def = resource([
      field("title", "string"),
      field("notes", "string"),
      field("created_at", "datetime"),
      field("estimate", "integer"),
    ]);

    const tiers = hideTiers(def, availableColumns(def, {}), {
      keep: new Set(["notes", "created_at", "estimate"]),
    });

    expect([...tiers.values()]).toEqual([ESSENTIAL, ESSENTIAL, ESSENTIAL, ESSENTIAL]);
  });

  it("should_hide_a_mostly_empty_column_before_anything_else", () => {
    const def = resource([
      field("title", "string"),
      field("project", "relation", projects),
      field("due_on", "date"),
      field("created_at", "datetime"),
    ]);

    const tiers = hideTiers(def, availableColumns(def, {}), {
      fill: new Map([
        ["title", 1],
        ["project", 1],
        ["due_on", 0.1],
        ["created_at", 1],
      ]),
    });

    expect(tiers.get("due_on")).toBe(HIDE_TIERS.empty);
    expect(tiers.get("created_at")).toBe(HIDE_TIERS.audit);
  });

  it("should_keep_an_order_number_that_stands_for_the_title", () => {
    const def = resource([field("id", "integer"), field("total", "money")]);

    const tiers = hideTiers(def, availableColumns(def, {}));

    expect(tiers.get("id")).toBe(ESSENTIAL);
  });

  it("should_hide_an_event_id_before_the_event_target", () => {
    const def = resource([
      field("id", "integer", { readOnly: true }),
      field("actor", "relation", people),
      field("action", "enum", { enumValues: ["moved", "created"] }),
      field("payload", "json"),
      field("created_at", "datetime"),
    ]);

    const tiers = hideTiers(def, availableColumns(def, {}));

    expect(tiers.get("payload")).toBe(ESSENTIAL);
    expect(tiers.get("id")).toBe(HIDE_TIERS.id);
  });

  it("should_fold_an_event_s_action_into_its_target_column_and_put_the_id_last", () => {
    const def = resource([
      field("id", "integer", { readOnly: true }),
      field("actor", "relation", people),
      field("action", "enum", { enumValues: ["moved", "created"] }),
      field("payload", "json"),
      field("created_at", "datetime"),
    ]);

    const ids = defaults(def);

    expect(ids).not.toContain("action");
    expect(ids.at(-1)).toBe("id");
  });

  it("should_rank_only_one_date_as_the_date_that_drives_the_resource", () => {
    const def = {
      ...resource([
        field("email", "string"),
        field("role", "enum", { enumValues: ["owner", "member"] }),
        field("expires_at", "datetime"),
        field("created_at", "datetime"),
      ]),
      views: [
        {
          id: "all",
          resource: "comments",
          name: "All",
          scope: "global",
          isDefault: true,
          query: {
            filters: [],
            sort: [{ field: "created_at", dir: "desc" }],
            page: { kind: "offset", page: 1, perPage: 50 },
          },
        },
      ],
    } satisfies ResourceDef;

    const tiers = hideTiers(def, availableColumns(def, {}));

    expect(tiers.get("created_at") ?? ESSENTIAL).toBeLessThanOrEqual(tiers.get("role") ?? 0);
  });
});

describe("custom kind columns", () => {
  it("should_lay_out_a_field_with_a_custom_cell_as_a_start_aligned_custom_column", () => {
    const def = resource([
      field("id", "integer"),
      field("title", "string"),
      field("score", "integer"),
    ]);

    const columns = availableColumns(def, {}, (candidate) => candidate.name === "score");

    expect(columns.find((column) => column.id === "score")?.kind).toBe("custom");
    expect(columns.find((column) => column.id === "title")?.kind).toBe("primary");
    expect(KIND_LIMITS.custom.end).toBe(false);
  });
});

describe("related table columns", () => {
  it("should_leave_out_the_id_of_rows_that_have_no_record_page", () => {
    const def = {
      ...resource([field("id", "integer"), field("ip", "string"), field("brand", "string")]),
      operations: { list: false, get: false, create: false, update: false, delete: false },
    };

    expect(relatedColumnIds(def, availableColumns(def, {}))).toEqual(["ip", "brand"]);
  });

  it("should_keep_a_short_id_when_the_rows_open", () => {
    const def = resource([field("id", "integer"), field("total", "number")]);

    expect(relatedColumnIds(def, availableColumns(def, {}))).toContain("id");
  });

  it("should_show_the_columns_a_relation_names", () => {
    const def = resource([
      field("id", "integer"),
      field("total", "number"),
      field("note", "string"),
    ]);

    expect(relatedColumnIds(def, availableColumns(def, {}), ["note", "total"])).toEqual([
      "note",
      "total",
    ]);
  });

  it("should_size_a_numeric_id_beside_the_record_key_as_an_identifier", () => {
    const def = {
      ...resource([
        field("key", "string", { readOnly: true }),
        field("id", "integer", { readOnly: true }),
        field("name", "string"),
        field("year", "integer"),
      ]),
      idField: "key",
    };
    const kinds = Object.fromEntries(
      availableColumns(def, {}).map((column) => [column.id, sizingKind(column)]),
    );

    expect(kinds.id).toBe("id");
    expect(KIND_LIMITS[kinds.id ?? "text"].max).toBeLessThanOrEqual(112);
  });
});

describe("echoed columns", () => {
  it("should_leave_out_a_relation_key_when_a_sibling_field_carries_its_title", () => {
    const def = {
      ...resource([
        field("id", "integer"),
        field("tripTitle", "string"),
        field("tripId", "relation", {
          relation: { resource: "trips", kind: "belongsTo" },
        }),
        field("status", "enum", { enumValues: ["queued", "done"] }),
      ]),
      titleField: "tripTitle",
    };

    expect(defaults(def)).not.toContain("tripId");
    expect(defaults(def)).toContain("tripTitle");
  });

  it("should_leave_out_a_code_when_a_sibling_field_carries_its_name", () => {
    const def = resource([
      field("id", "string"),
      field("country", "string"),
      field("countryName", "string"),
      field("level", "integer"),
    ]);

    expect(defaults(def)).not.toContain("country");
    expect(defaults(def)).toContain("countryName");
  });
});

describe("the date of the record's own event", () => {
  function lumenOrders(sortedBy: string): ResourceDef {
    const generated = introspectOpenApi(lumenStoreSpec, {
      specUrl: "http://lumen.test/docs/api.json",
      baseUrl: "http://lumen.test/api",
    });
    const all = {
      id: "all",
      resource: "orders",
      name: "All",
      scope: "global" as const,
      isDefault: true,
      query: {
        filters: [],
        sort: [{ field: sortedBy, dir: "desc" as const }],
        page: { kind: "offset" as const, page: 1, perPage: 25 },
      },
    };
    const config = resolveConfig(generated, { resources: { orders: { views: [all] } } });
    const orders = config.resources.find((resource) => resource.name === "orders");
    if (orders === undefined) throw new Error("No orders resource.");
    return orders;
  }

  it("should_rank_the_record_event_date_above_nested_and_audit_dates", () => {
    const orders = lumenOrders("created_at");
    const columns = availableColumns(orders, {});
    const ids = defaultColumnIds(orders, columns);

    const tiers = hideTiers(
      orders,
      columns.filter((column) => ids.includes(column.id)),
    );

    expect(tiers.get("placed_on")).toBe(HIDE_TIERS.lead);
    expect(tiers.get("payment.due_on") ?? ESSENTIAL).toBeLessThan(HIDE_TIERS.fact);
    expect(tiers.get("created_at")).toBe(HIDE_TIERS.audit);
  });

  it("should_list_the_record_event_date_before_nested_and_audit_dates", () => {
    const orders = lumenOrders("placed_on");

    const dates = defaults(orders).filter((id) =>
      ["placed_on", "payment.due_on", "created_at"].includes(id),
    );

    expect(dates[0]).toBe("placed_on");
  });
});
