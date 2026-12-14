import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  featuredRelations,
  recordRelations,
  relationRoles,
} from "../../../src/entities/resource/model/relation-roles";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];

function field(name: string, type: FieldDef["type"], label = name): FieldDef {
  return { name, type, label, nullable: true, readOnly: false, required: false };
}

function resource(name: string, fields: readonly FieldDef[], relations: RelationDef[] = []) {
  return {
    name,
    label: name,
    path: `/${name}`,
    idField: "id",
    fields: [field("id", "integer"), ...fields],
    relations,
    operations: { list: true, get: true, create: true, update: true, delete: true },
  } satisfies ResourceDef;
}

function hasMany(resourceName: string, foreignKey: string, label: string): RelationDef {
  return {
    name: `${resourceName}_${foreignKey}`,
    label,
    resource: resourceName,
    foreignKey,
    kind: "hasMany",
  };
}

const invitations = resource("invitations", [
  field("email", "email"),
  field("invited_by", "relation", "Invited by"),
  field("accepted_by", "relation", "Accepted by"),
]);
const comments = resource("comments", [
  field("body", "text"),
  field("author_id", "relation", "Author"),
  field("created_at", "datetime"),
]);
const orders = resource("orders", [field("total", "money"), field("customer_id", "relation")]);
const people = resource(
  "profiles",
  [field("name", "string")],
  [
    hasMany("invitations", "invited_by", "Invitations"),
    hasMany("invitations", "accepted_by", "Invitations"),
    hasMany("comments", "author_id", "Comments"),
    hasMany("orders", "customer_id", "Orders"),
  ],
);
const tasks = resource("tasks", [
  field("assignee_id", "relation", "Assignee"),
  field("created_by", "relation", "Created by"),
]);
const all = [invitations, comments, orders, people, tasks];
const find = (name: string) => all.find((def) => def.name === name);

const ACTS: Readonly<Record<string, string>> = {
  invited: "they sent",
  accepted: "they accepted",
  created: "they created",
  assignee: "assigned to them",
};

const PHRASES = {
  acted: (noun: string, act: string) =>
    ACTS[act] === undefined ? undefined : `${noun} ${ACTS[act]}`,
  role: (noun: string, role: string) => `${noun} (${role})`,
};

describe("relationRoles", () => {
  it("should_name_two_relations_to_the_same_resource_by_the_role_of_their_key", () => {
    const names = relationRoles(
      people,
      find,
      (_, relation) => relation.label,
      (def, key) => key.label,
      (def) => def.label,
      PHRASES,
    );

    expect(names.get("invitations_invited_by")).toBe("invitations they sent");
    expect(names.get("invitations_accepted_by")).toBe("invitations they accepted");
  });

  it("should_name_a_relation_by_the_act_of_its_key_or_else_by_its_role", () => {
    const person = resource(
      "people",
      [field("name", "string")],
      [hasMany("tasks", "assignee_id", "Tasks"), hasMany("tasks", "created_by", "Tasks")],
    );

    const names = relationRoles(
      person,
      find,
      (_, relation) => relation.label,
      (def, key) => key.label,
      (def) => def.label,
      PHRASES,
    );

    expect(names.get("tasks_created_by")).toBe("tasks they created");
    expect(names.get("tasks_assignee_id")).toBe("tasks assigned to them");
  });

  it("should_keep_the_plain_name_of_an_unambiguous_relation", () => {
    const names = relationRoles(
      people,
      find,
      (_, relation) => relation.label,
      (def, key) => key.label,
      (def) => def.label,
      PHRASES,
    );

    expect(names.get("orders_customer_id")).toBe("Orders");
  });

  it("should_say_what_the_person_did_when_a_lone_relation_has_a_known_act", () => {
    const person = resource(
      "people",
      [field("name", "string")],
      [hasMany("tasks", "created_by", "Tasks")],
    );

    const names = relationRoles(
      person,
      find,
      (_, relation) => relation.label,
      (def, key) => key.label,
      (def) => def.label,
      PHRASES,
    );

    expect(names.get("tasks_created_by")).toBe("tasks they created");
  });
});

describe("relationRoles fallback", () => {
  it("should_name_an_unknown_act_by_the_resource_and_its_key", () => {
    const tickets = resource("tickets", [
      field("opened_by", "relation", "Opened by"),
      field("escalated_by", "relation", "Escalated by"),
    ]);
    const person = resource(
      "people",
      [field("name", "string")],
      [hasMany("tickets", "opened_by", "Tickets"), hasMany("tickets", "escalated_by", "Tickets")],
    );
    const lookup = (name: string) => [tickets, person].find((def) => def.name === name);

    const names = relationRoles(
      person,
      lookup,
      (_, relation) => relation.label,
      (def, key) => key.label,
      (def) => def.label,
      PHRASES,
    );

    expect(names.get("tickets_escalated_by")).toBe("tickets (escalated by)");
  });
});

describe("relationRoles naming", () => {
  it("should_call_a_relation_named_after_its_resource_by_the_resource_label", () => {
    const activity = {
      ...resource("activity_log", [field("actor_id", "relation")]),
      label: "Activity",
    };
    const person = resource(
      "people",
      [field("name", "string")],
      [hasMany("activity_log", "actor_id", "Activity log")],
    );
    const lookup = (name: string) => [activity, person].find((def) => def.name === name);

    const names = relationRoles(
      person,
      lookup,
      (_, relation) => relation.label,
      (def, key) => key.label,
      (def) => def.label,
      PHRASES,
    );

    expect(names.get("activity_log_actor_id")).toBe("Activity");
  });
});

describe("featuredRelations", () => {
  it("should_feature_an_unambiguous_relation_to_business_records", () => {
    expect(featuredRelations(people, find).has("orders_customer_id")).toBe(true);
  });

  it("should_not_feature_counts_of_event_logs_or_comments", () => {
    expect(featuredRelations(people, find).has("comments_author_id")).toBe(false);
  });

  it("should_not_feature_relations_that_need_a_role_to_tell_apart", () => {
    const featured = featuredRelations(people, find);

    expect(featured.has("invitations_invited_by")).toBe(false);
    expect(featured.has("invitations_accepted_by")).toBe(false);
  });

  it("should_not_feature_counts_of_a_join_table", () => {
    const memberships = resource("memberships", [
      field("user_id", "relation"),
      field("role", "string"),
    ]);
    const person = resource(
      "people",
      [field("name", "string")],
      [
        hasMany("memberships", "user_id", "Memberships"),
        {
          ...hasMany("organizations", "user_id", "Organizations"),
          kind: "manyToMany",
          through: "memberships",
        },
      ],
    );
    const lookup = (name: string) => [memberships, person].find((def) => def.name === name);

    expect(featuredRelations(person, lookup).has("memberships_user_id")).toBe(false);
  });
});

describe("assignment relations", () => {
  const person = { relation: { kind: "belongsTo", resource: "staff" } } as const;
  const work = resource("work", [
    { ...field("created_by", "relation", "Created by"), ...person },
    { ...field("assignee_id", "relation", "Assignee"), ...person },
  ]);
  const staff = resource(
    "staff",
    [field("name", "string")],
    [hasMany("work", "created_by", "Work")],
  );

  it("should_list_the_records_assigned_to_a_person_first_when_another_key_is_declared", () => {
    const relations = recordRelations(staff, [staff, work]);

    expect(relations.map((relation) => relation.foreignKey)).toEqual(["assignee_id", "created_by"]);
  });

  it("should_feature_the_assigned_records_when_a_person_has_several_keys_to_them", () => {
    const relations = recordRelations(staff, [staff, work]);
    const lookup = (name: string) => [staff, work].find((def) => def.name === name);

    const featured = featuredRelations({ ...staff, relations }, lookup);

    expect([...featured]).toEqual(["work_assignee_id"]);
  });
});
