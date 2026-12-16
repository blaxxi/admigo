import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { boardFields } from "../../../src/entities/resource/model/board";
import {
  dataShape,
  listArchetypes,
  pickArchetype,
  recordShape,
} from "../../../src/entities/resource/model/archetype";

type Extra = Partial<FieldDef>;

function field(name: string, type: FieldDef["type"], extra: Extra = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: false, ...extra };
}

function enumField(name: string, values: readonly string[]): FieldDef {
  return field(name, "enum", { enumValues: values, filterOps: ["eq", "in"] });
}

function belongsTo(name: string, resource: string): FieldDef {
  return field(name, "relation", { relation: { resource, kind: "belongsTo" } });
}

function resource(
  name: string,
  fields: readonly FieldDef[],
  extra: Partial<ResourceDef> = {},
): ResourceDef {
  return {
    name,
    label: name,
    path: `/${name}`,
    idField: "id",
    fields: [field("id", "string"), ...fields],
    operations: { list: true, get: true, create: true, update: true, delete: true },
    ...extra,
  };
}

const PEOPLE = resource("people", [field("name", "string"), field("avatar_url", "image")]);
const COMMENTS = resource("comments", [
  belongsTo("author_id", "people"),
  field("body", "text"),
  field("created_at", "datetime"),
]);
const DEFS: Readonly<Record<string, ResourceDef>> = { people: PEOPLE, comments: COMMENTS };
const find = (name: string): ResourceDef | undefined => DEFS[name];

describe("listArchetypes", () => {
  it("should_open_a_gallery_when_records_have_a_title_and_an_image", () => {
    const def = resource("products", [field("name", "string"), field("photo", "image")]);

    expect(listArchetypes(def, find)[0]).toBe("gallery");
  });

  it("should_not_offer_a_gallery_when_list_rows_leave_the_pictures_out", () => {
    const images = field("images", "list", {
      items: field("image", "image"),
      absentFrom: ["list"],
    });
    const def = resource("lots", [field("title", "string"), images]);

    expect(listArchetypes(def, find)).not.toContain("gallery");
  });

  it("should_cover_cards_with_the_picture_list_rows_carry_when_another_is_left_out", () => {
    const cover = field("cover_url", "image", { absentFrom: ["list"] });
    const def = resource("games", [
      field("name", "string"),
      cover,
      field("thumbnail_url", "image"),
    ]);

    expect(dataShape(def, find).image?.name).toBe("thumbnail_url");
  });

  it("should_open_a_table_and_offer_a_directory_when_records_are_accounts_of_people", () => {
    const def = resource("customers", [field("name", "string"), field("email", "email")]);

    expect(listArchetypes(def, find)).toEqual(["table", "directory"]);
  });

  it("should_open_a_table_and_offer_a_directory_for_a_team_roster", () => {
    const def = resource("teammates", [
      field("name", "string"),
      field("email", "email"),
      enumField("role", ["owner", "member"]),
    ]);

    expect(listArchetypes(def, find).slice(0, 2)).toEqual(["table", "directory"]);
  });

  it("should_open_a_table_and_offer_a_directory_for_memberships", () => {
    const def = resource("members", [
      belongsTo("user_id", "people"),
      enumField("role", ["owner", "member"]),
      field("created_at", "datetime"),
    ]);

    expect(listArchetypes(def, find).slice(0, 2)).toEqual(["table", "directory"]);
  });

  it("should_open_a_feed_when_records_are_untitled_events_with_a_body", () => {
    expect(listArchetypes(COMMENTS, find)[0]).toBe("feed");
  });

  it("should_open_a_feed_when_records_are_untitled_actions_in_time", () => {
    const def = resource("activity", [
      belongsTo("actor_id", "people"),
      field("action", "text"),
      field("created_at", "datetime"),
    ]);

    expect(listArchetypes(def, find)[0]).toBe("feed");
  });

  it("should_open_a_table_and_offer_a_feed_when_untitled_events_carry_an_amount", () => {
    const def = resource("orders", [
      field("email", "email"),
      enumField("type", ["report", "removal"]),
      field("amount", "money"),
      enumField("status", ["paid", "refunded"]),
      field("created_at", "datetime"),
    ]);

    expect(listArchetypes(def, find).slice(0, 2)).toEqual(["table", "feed"]);
  });

  it("should_open_a_table_and_offer_a_compact_list_for_a_small_lookup", () => {
    const def = resource("tags", [field("name", "string"), field("color", "string")]);

    expect(listArchetypes(def, find)).toEqual(["table", "lookup"]);
  });

  it("should_not_offer_a_compact_list_when_the_lookup_cannot_be_edited", () => {
    const def = resource("tags", [field("name", "string")], {
      operations: { list: true, get: true, create: false, update: false, delete: false },
    });

    expect(listArchetypes(def, find)).toEqual(["table"]);
  });

  it("should_not_offer_a_compact_list_when_the_lookup_is_a_tree", () => {
    const def = resource("categories", [
      field("name", "string"),
      belongsTo("parent_id", "categories"),
    ]);

    expect(listArchetypes(def, find)).not.toContain("lookup");
  });

  it("should_open_a_table_and_offer_a_chart_for_numbers_over_time", () => {
    const def = resource("usage", [
      field("month", "date"),
      field("tasks_created", "integer"),
      field("comments_created", "integer"),
    ]);

    expect(listArchetypes(def, find)).toEqual(["table", "chart"]);
  });

  it("should_open_a_timeline_and_offer_the_table_and_a_calendar_for_dated_plans", () => {
    const def = resource("projects", [
      field("name", "string"),
      field("starts_on", "date"),
      field("ends_on", "date"),
    ]);

    expect(listArchetypes(def, find).slice(0, 3)).toEqual(["timeline", "table", "calendar"]);
  });

  it("should_offer_a_calendar_but_no_timeline_when_records_only_have_a_due_date", () => {
    const def = resource("tasks", [field("title", "string"), field("due_on", "date")]);

    const archetypes = listArchetypes(def, find);

    expect(archetypes).toContain("calendar");
    expect(archetypes).not.toContain("timeline");
  });

  it("should_not_schedule_records_by_their_creation_time", () => {
    const def = resource("notes", [field("title", "string"), field("created_at", "datetime")]);

    expect(listArchetypes(def, find)).not.toContain("calendar");
  });

  it("should_open_a_map_when_titled_assets_have_a_current_position_and_a_status", () => {
    const def = resource("vehicles", [
      field("name", "string"),
      enumField("status", ["available", "on_route"]),
      field("latitude", "number"),
      field("longitude", "number"),
    ]);

    expect(listArchetypes(def, find)[0]).toBe("map");
  });

  it("should_open_a_table_and_offer_the_map_for_places_without_a_status", () => {
    const def = resource("depots", [
      field("name", "string"),
      field("latitude", "number"),
      field("longitude", "number"),
    ]);

    expect(listArchetypes(def, find)).toEqual(["table", "map"]);
  });

  it("should_open_a_table_and_offer_the_map_for_untitled_point_logs", () => {
    const def = resource("telemetry_points", [
      belongsTo("vehicle_id", "vehicles"),
      field("ts", "datetime"),
      field("latitude", "number"),
      field("longitude", "number"),
    ]);

    expect(listArchetypes(def, find)[0]).toBe("table");
    expect(listArchetypes(def, find)).toContain("map");
  });

  it("should_offer_a_board_and_keep_the_table_reachable_when_records_have_a_status", () => {
    const def = resource("orders", [
      field("total", "number"),
      enumField("status", ["paid", "sent"]),
    ]);

    expect(listArchetypes(def, find)).toEqual(["table", "board"]);
  });
});

describe("pickArchetype", () => {
  const def = resource("tasks", [
    field("title", "string"),
    field("due_on", "date"),
    enumField("status", ["todo", "done"]),
  ]);

  it("should_use_the_configured_archetype_when_it_fits_the_records", () => {
    expect(pickArchetype(def, find, { configured: "board" })).toBe("board");
  });

  it("should_prefer_the_url_over_the_configuration", () => {
    expect(pickArchetype(def, find, { configured: "board", wanted: "table" })).toBe("table");
  });

  it("should_fall_back_to_the_table_when_the_wanted_one_does_not_fit", () => {
    expect(pickArchetype(def, find, { wanted: "map" })).toBe("table");
  });
});

describe("recordShape", () => {
  it("should_lay_out_a_profile_when_the_record_is_a_person", () => {
    expect(recordShape(PEOPLE, find)).toBe("profile");
  });

  it("should_lay_out_a_ticket_when_work_has_a_description_and_a_thread", () => {
    const def = resource(
      "tasks",
      [field("title", "string"), field("description", "text"), enumField("status", ["todo"])],
      {
        relations: [
          {
            name: "comments",
            label: "Comments",
            resource: "comments",
            foreignKey: "task_id",
            kind: "hasMany",
          },
        ],
      },
    );

    expect(recordShape(def, find)).toBe("ticket");
  });

  it("should_lay_out_a_document_when_the_record_has_an_image_and_a_description", () => {
    const def = resource("products", [
      field("name", "string"),
      field("description", "text"),
      field("image", "image"),
    ]);

    expect(recordShape(def, find)).toBe("document");
  });

  it("should_lay_out_an_asset_when_the_record_has_coordinates", () => {
    const def = resource("vehicles", [field("lat", "number"), field("lng", "number")]);

    expect(recordShape(def, find)).toBe("asset");
  });

  it("should_keep_the_standard_layout_for_other_records", () => {
    const def = resource("orders", [field("total", "number")]);

    expect(recordShape(def, find)).toBe("standard");
  });

  it("should_use_the_configured_shape_when_one_is_set", () => {
    expect(recordShape(PEOPLE, find, "standard")).toBe("standard");
  });
});

describe("dataShape", () => {
  it("should_pair_the_start_and_end_fields_of_a_range", () => {
    const def = resource("trips", [
      field("scheduled_start", "datetime"),
      field("scheduled_end", "datetime"),
      field("actual_start", "datetime"),
    ]);

    const shape = dataShape(def, find);

    expect([shape.start?.name, shape.end?.name]).toEqual(["scheduled_start", "scheduled_end"]);
  });

  it("should_find_the_person_behind_a_reference", () => {
    const shape = dataShape(COMMENTS, find);

    expect(shape.person?.name).toBe("author_id");
  });
});

describe("camelCase field names", () => {
  it("should_read_scheduling_fields_named_in_camel_case", () => {
    const def = resource("trips", [
      field("scheduledStart", "datetime"),
      field("scheduledEnd", "datetime"),
      field("actualStart", "datetime"),
    ]);

    const shape = dataShape(def, find);

    expect([shape.start?.name, shape.end?.name]).toEqual(["scheduledStart", "scheduledEnd"]);
    expect(listArchetypes(def, find).slice(0, 3)).toEqual(["timeline", "table", "calendar"]);
  });
});

describe("event-like resources", () => {
  it("should_not_offer_a_board_for_events_even_with_an_enum", () => {
    const def = resource("activity", [
      belongsTo("actor_id", "people"),
      enumField("action", ["created", "moved"]),
      field("created_at", "datetime"),
    ]);

    expect(listArchetypes(def, find)).toEqual(["feed", "table"]);
  });
});

describe("default view", () => {
  it("should_open_a_board_for_workflow_records_with_an_assignee", () => {
    const def = resource("tasks", [
      field("title", "string"),
      field("due_on", "date"),
      enumField("status", ["todo", "doing", "done"]),
      belongsTo("assignee_id", "people"),
    ]);

    expect(listArchetypes(def, find).slice(0, 2)).toEqual(["board", "table"]);
  });

  it("should_open_a_table_for_status_records_without_an_assignee", () => {
    const def = resource("orders", [field("total", "number"), enumField("status", ["a", "b"])]);

    expect(listArchetypes(def, find)[0]).toBe("table");
  });
});

describe("board guard", () => {
  const LETTERS = Array.from({ length: 17 }, (_, index) => String.fromCharCode(65 + index));

  it("should_not_offer_a_board_for_a_status_with_more_than_eight_values", () => {
    const def = resource("orders", [field("total", "number"), enumField("status", LETTERS)]);

    expect(listArchetypes(def, find)).toEqual(["table"]);
  });

  it("should_not_offer_a_board_grouped_by_a_type_field", () => {
    const def = resource("orders", [field("total", "number"), enumField("type", ["a", "b"])]);

    expect(listArchetypes(def, find)).toEqual(["table"]);
  });

  it("should_not_offer_a_board_when_records_cannot_be_updated", () => {
    const def = resource("orders", [field("total", "number"), enumField("status", ["a", "b"])], {
      operations: { list: true, get: true, create: false, update: false, delete: false },
    });

    expect(listArchetypes(def, find)).toEqual(["table"]);
  });

  it("should_not_offer_a_board_grouped_by_a_role_or_a_plan", () => {
    const members = resource("memberships", [
      belongsTo("person_id", "people"),
      enumField("role", ["owner", "member", "viewer"]),
    ]);
    const subscriptions = resource("subscriptions", [
      field("seats", "integer"),
      enumField("plan", ["free", "team", "business"]),
    ]);

    expect(listArchetypes(members, find)).not.toContain("board");
    expect(listArchetypes(subscriptions, find)).not.toContain("board");
  });

  it("should_not_offer_a_board_when_the_status_is_read_only", () => {
    const def = resource("invitations", [
      field("email", "email"),
      field("status", "enum", { enumValues: ["pending", "accepted"], readOnly: true }),
    ]);

    expect(listArchetypes(def, find)).not.toContain("board");
  });

  it("should_offer_a_board_for_lifecycle_fields_named_state_or_stage", () => {
    const deals = resource("deals", [
      field("amount", "number"),
      enumField("stage", ["lead", "won"]),
    ]);
    const tickets = resource("tickets", [field("hours", "number"), enumField("state", ["a", "b"])]);

    expect(listArchetypes(deals, find)).toContain("board");
    expect(listArchetypes(tickets, find)).toContain("board");
  });

  it("should_group_by_the_lifecycle_first_and_offer_the_priority_next", () => {
    const def = resource("tasks", [
      field("title", "string"),
      enumField("priority", ["low", "high"]),
      enumField("status", ["todo", "done"]),
    ]);

    expect(boardFields(def).map((candidate) => candidate.name)).toEqual(["status", "priority"]);
  });

  it("should_not_offer_a_board_grouped_by_priority_alone", () => {
    const def = resource("notes", [field("title", "string"), enumField("priority", ["a", "b"])]);

    expect(boardFields(def)).toEqual([]);
  });

  it("should_offer_only_workflow_fields_to_group_a_board_by", () => {
    const def = resource("orders", [
      enumField("kind", ["a", "b"]),
      enumField("status", ["paid", "sent"]),
      enumField("code", LETTERS),
      field("total", "number"),
    ]);

    expect(boardFields(def).map((candidate) => candidate.name)).toEqual(["status"]);
  });
});

describe("readings over time", () => {
  it("should_offer_a_chart_for_sensor_readings_but_not_for_orders", () => {
    const readings = resource("telemetry", [
      belongsTo("vehicle_id", "vehicles"),
      field("recorded_at", "datetime"),
      field("speed", "number"),
      field("fuel", "number"),
    ]);
    const orders = resource("orders", [
      field("created_at", "datetime"),
      field("total", "number"),
      field("refunded", "number"),
      enumField("status", ["paid", "sent"]),
    ]);

    expect(listArchetypes(readings, find)).toContain("chart");
    expect(listArchetypes(orders, find)).not.toContain("chart");
  });
});
