import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { childShape } from "../../../src/entities/resource/model/child-shape";
import { recordRelations } from "../../../src/entities/resource/model/relation-roles";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];

const OPERATIONS = { list: true, get: true, create: true, update: true, delete: true } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true, ...extra };
}

function belongsTo(name: string, resource: string): FieldDef {
  return field(name, "relation", { relation: { kind: "belongsTo", resource } });
}

function resource(
  name: string,
  fields: readonly FieldDef[],
  relations: readonly RelationDef[] = [],
): ResourceDef {
  return {
    name,
    label: name.charAt(0).toUpperCase() + name.slice(1),
    path: name,
    idField: "id",
    fields: [field("id", "string"), ...fields],
    relations,
    operations: OPERATIONS,
  };
}

const drivers = resource("drivers", [field("name", "string")]);
const trips = resource("trips", [
  belongsTo("driverId", "drivers"),
  belongsTo("vehicleId", "vehicles"),
]);
const vehicles = resource(
  "vehicles",
  [field("plate", "string")],
  [
    {
      name: "telemetry",
      label: "Telemetry",
      resource: "points",
      foreignKey: "vehicleId",
      kind: "hasMany",
    },
  ],
);
const points = resource("points", [belongsTo("vehicleId", "vehicles")]);
const all = [drivers, trips, vehicles, points];

describe("record relations", () => {
  it("should_list_the_records_that_point_at_a_record_when_none_are_declared", () => {
    expect(recordRelations(drivers, all)).toEqual([
      {
        name: "trips_driverId",
        label: "Trips",
        resource: "trips",
        foreignKey: "driverId",
        kind: "hasMany",
      },
    ]);
  });

  it("should_keep_declared_relations_and_not_infer_them_twice", () => {
    expect(recordRelations(vehicles, all).map((relation) => relation.name)).toEqual([
      "telemetry",
      "trips_vehicleId",
    ]);
  });

  it("should_not_infer_children_that_cannot_be_listed", () => {
    const hidden = { ...trips, operations: { ...OPERATIONS, list: false } };

    expect(recordRelations(drivers, [drivers, hidden])).toEqual([]);
  });
});

describe("record relations through a join table", () => {
  it("should_leave_out_the_join_rows_of_a_many_to_many_relation", () => {
    const members = resource("members", [belongsTo("userId", "people"), field("role", "string")]);
    const people = resource(
      "people",
      [field("name", "string")],
      [
        {
          name: "members_userId",
          label: "Members",
          resource: "members",
          foreignKey: "userId",
          kind: "hasMany",
        },
        {
          name: "teams_via_members",
          label: "Teams",
          resource: "teams",
          foreignKey: "userId",
          kind: "manyToMany",
          through: "members",
        },
      ],
    );

    expect(recordRelations(people, [people, members]).map((relation) => relation.name)).toEqual([
      "teams_via_members",
    ]);
  });
});

describe("hidden record relations", () => {
  it("should_leave_out_an_inferred_backlink_hidden_by_its_resource_or_name", () => {
    expect(recordRelations({ ...drivers, hiddenRelations: ["trips"] }, all)).toEqual([]);
    expect(recordRelations({ ...drivers, hiddenRelations: ["trips_driverId"] }, all)).toEqual([]);
  });
});

describe("record relations a list cannot filter", () => {
  it("should_not_infer_children_whose_list_cannot_filter_by_the_key", () => {
    const blind = resource("trips", [
      { ...belongsTo("driverId", "drivers"), filterOps: [] },
      belongsTo("vehicleId", "vehicles"),
    ]);

    expect(recordRelations(drivers, [drivers, blind])).toEqual([]);
  });
});

describe("record relations by child shape", () => {
  const chats = resource(
    "chats",
    [field("title", "string")],
    [
      {
        name: "readings",
        label: "Readings",
        resource: "chat-readings",
        foreignKey: "chatId",
        kind: "hasMany",
      },
      {
        name: "tickets",
        label: "Tickets",
        resource: "tickets",
        foreignKey: "chatId",
        kind: "hasMany",
      },
      {
        name: "messages",
        label: "Messages",
        resource: "chat-messages",
        foreignKey: "chatId",
        kind: "hasMany",
      },
    ],
  );
  const readings = resource("chat-readings", [
    belongsTo("chatId", "chats"),
    field("adminEmail", "email"),
    field("createdAt", "datetime"),
  ]);
  const tickets = resource("tickets", [
    belongsTo("chatId", "chats"),
    field("subject", "string"),
    field("createdAt", "datetime"),
  ]);
  const messages = resource("chat-messages", [
    belongsTo("chatId", "chats"),
    field("role", "enum", { enumValues: ["user", "assistant"] }),
    field("text", "text"),
    field("createdAt", "datetime"),
  ]);
  const shaped = [chats, readings, tickets, messages];

  it("should_put_the_conversation_first_and_who_read_it_last_when_a_record_has_both", () => {
    expect(recordRelations(chats, shaped).map((relation) => relation.name)).toEqual([
      "messages",
      "tickets",
      "readings",
    ]);
  });
});

describe("child shapes", () => {
  const people = resource("users", [field("email", "email"), field("name", "string")]);
  const all = [people];

  it.each([
    [
      "an admin email and a time",
      [field("adminEmail", "email"), field("createdAt", "datetime")],
      "audit",
    ],
    ["a person and a time", [belongsTo("userId", "users"), field("seenAt", "datetime")], "audit"],
    [
      "a speaker and a body",
      [field("role", "enum"), field("text", "text"), field("createdAt", "datetime")],
      "thread",
    ],
    ["a subject and a time", [field("subject", "string"), field("createdAt", "datetime")], "work"],
    ["only a time", [field("createdAt", "datetime")], "work"],
  ] as const)("should_read_a_child_with_%s_as_%s", (_, fields, shape) => {
    const child = resource("children", [belongsTo("chatId", "chats"), ...fields]);

    expect(childShape(child, "chatId", (name) => all.find((def) => def.name === name))).toBe(shape);
  });
});
