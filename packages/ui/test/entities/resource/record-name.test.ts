import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  distinctField,
  nameRelations,
  isOpaqueId,
  kindField,
  readableId,
  recordName,
  shortId,
  titleId,
} from "../../../src/entities/resource/model/record-name";
import type { NameContext } from "../../../src/entities/resource/model/record-name";

type Row = Readonly<Record<string, unknown>>;

const ONE = "Incident";
const PEOPLE = new Set(["profiles"]);
const TITLES: Readonly<Record<string, string>> = {
  "organizations:o1": "Cedar Learning",
  "profiles:p1": "Lucia Moreno",
  "trips:t1": "TR-19976",
  "tasks:k1": "Measure gradebook export",
  "labels:l1": "Accessibility",
};

function fieldOf(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: false, ...extra };
}

function relationTo(name: string, resource: string): FieldDef {
  return fieldOf(name, "relation", { relation: { resource, kind: "belongsTo" } });
}

function enumOf(name: string, values: readonly string[]): FieldDef {
  return fieldOf(name, "enum", { enumValues: values });
}

function resourceWith(fields: readonly FieldDef[], extra: Partial<ResourceDef> = {}): ResourceDef {
  return {
    name: "things",
    label: "Things",
    path: "/things",
    idField: "id",
    fields: [fieldOf("id", "string"), ...fields],
    operations: { list: true, get: true, create: true, update: true, delete: true },
    ...extra,
  };
}

const CONTEXT: NameContext = {
  one: ONE,
  relation: (field, value) => {
    const resource =
      field.relation !== undefined && "resource" in field.relation ? field.relation.resource : "";
    const title = TITLES[`${resource}:${String(value)}`];
    return title === undefined ? undefined : { title, person: PEOPLE.has(resource) };
  },
  enumLabel: (_field, value) => String(value).charAt(0).toUpperCase() + String(value).slice(1),
  joinIn: (member, group) => `${member} in ${group}`,
  acted: (actor, action) => `${actor} ${action.toLowerCase()}`,
  idText: (id) => `#${id}`,
  period: (value, unit) => `${unit} of ${value}`,
};

function nameOf(def: ResourceDef, record: Row): string {
  return recordName(def, record, CONTEXT);
}

describe("recordName", () => {
  it("should_name_a_record_by_its_title_with_the_title_replacements", () => {
    const def = resourceWith([fieldOf("name", "string", { replace: { shopsync: "AutoSync" } })], {
      titleField: "name",
    });

    expect(nameOf(def, { id: "s1", name: "shopsync" })).toBe("AutoSync");
  });

  it("should_name_a_logged_event_by_who_did_what_instead_of_its_number", () => {
    const def = resourceWith(
      [
        relationTo("organization_id", "organizations"),
        relationTo("actor_id", "profiles"),
        enumOf("action", ["task.status_changed"]),
        fieldOf("created_at", "datetime"),
      ],
      { idField: "id" },
    );
    const label: NameContext = { ...CONTEXT, enumLabel: () => "Moved a task" };

    expect(
      recordName(
        def,
        { id: 14_305, organization_id: "o1", actor_id: "p1", action: "task.status_changed" },
        label,
      ),
    ).toBe("Lucia Moreno moved a task");
  });

  it("should_name_a_period_keyed_record_by_its_period", () => {
    const def = resourceWith([
      relationTo("organization_id", "organizations"),
      fieldOf("month", "date"),
      fieldOf("tasks_created", "integer"),
    ]);

    expect(nameOf(def, { id: "u1", organization_id: "o1", month: "2026-11-01" })).toBe(
      "month of 2026-11-01",
    );
  });

  it("should_use_the_title_field_when_the_record_has_one", () => {
    const def = resourceWith([fieldOf("name", "string")]);

    expect(nameOf(def, { id: "1", name: "Cedar Learning" })).toBe("Cedar Learning");
  });

  it("should_use_a_reference_field_when_there_is_no_title_field", () => {
    const def = resourceWith([fieldOf("reference", "string")]);

    expect(nameOf(def, { id: "VHJpcDox", reference: "TR-19976" })).toBe("TR-19976");
  });

  it("should_name_a_join_row_by_its_member_in_its_group_when_the_key_is_two_relations", () => {
    const def = resourceWith(
      [
        relationTo("organization_id", "organizations"),
        relationTo("user_id", "profiles"),
        enumOf("role", ["owner"]),
      ],
      { idField: "_key", key: ["organization_id", "user_id"] },
    );

    expect(
      nameOf(def, { organization_id: "o1", user_id: "p1", role: "owner", _key: '["o1","p1"]' }),
    ).toBe("Lucia Moreno in Cedar Learning");
  });

  it("should_name_a_record_by_its_key_relation_without_its_category", () => {
    const def = resourceWith(
      [
        relationTo("organization_id", "organizations"),
        enumOf("plan", ["free"]),
        fieldOf("seats", "integer"),
      ],
      { idField: "organization_id", key: ["organization_id"] },
    );

    expect(nameOf(def, { organization_id: "o1", plan: "free", seats: 15 })).toBe("Cedar Learning");
  });

  it("should_ignore_the_shared_tenant_when_the_key_names_other_relations", () => {
    const def = resourceWith(
      [
        relationTo("organization_id", "organizations"),
        relationTo("task_id", "tasks"),
        relationTo("label_id", "labels"),
      ],
      { idField: "_key", key: ["task_id", "label_id"] },
    );

    expect(nameOf(def, { organization_id: "o1", task_id: "k1", label_id: "l1" })).toBe(
      "Measure gradebook export · Accessibility",
    );
  });

  it("should_use_an_excerpt_of_the_notes_when_the_record_has_no_identity_fields", () => {
    const def = resourceWith([
      relationTo("trip_id", "trips"),
      fieldOf("type", "string"),
      fieldOf("notes", "string"),
    ]);

    expect(
      nameOf(def, {
        id: "SW5jaWRlbnQ6Nzg2",
        trip_id: "t1",
        type: "traffic",
        notes: "Congestion near Munich",
      }),
    ).toBe("Congestion near Munich");
  });

  it("should_cut_a_long_excerpt_at_a_word_when_the_text_is_long", () => {
    const def = resourceWith([fieldOf("body", "text")]);
    const body = "Added the screenshots from the review session to the shared folder for everyone";

    expect(nameOf(def, { id: "x", body })).toBe(
      "Added the screenshots from the review session to the…",
    );
  });

  it("should_name_a_record_by_its_relation_without_its_category_when_it_has_no_text", () => {
    const def = resourceWith([relationTo("trip_id", "trips"), fieldOf("type", "string")]);

    expect(nameOf(def, { id: "SW5jaWRlbnQ6Nzg2", trip_id: "t1", type: "traffic" })).toBe(
      "TR-19976",
    );
  });

  it("should_name_a_record_by_its_embedded_subject_before_its_number", () => {
    const product = fieldOf("product_summary", "object", {
      fields: [
        fieldOf("id", "integer"),
        fieldOf("slug", "string"),
        fieldOf("name", "string"),
        fieldOf("thumbnail_url", "image"),
      ],
    });
    const def = resourceWith([fieldOf("locale", "string"), product], {
      fields: [fieldOf("id", "integer"), fieldOf("locale", "string"), product],
    });

    const name = recordName(
      def,
      { id: 15, locale: "de", product_summary: { id: 4, slug: "dune", name: "Dune: Wall lamp" } },
      CONTEXT,
    );

    expect(name).toBe(`${ONE} · Dune: Wall lamp`);
  });

  it("should_prefer_a_readable_id_to_a_related_record_when_the_id_is_a_number", () => {
    const def = resourceWith([relationTo("trip_id", "trips"), fieldOf("type", "string")]);

    expect(nameOf(def, { id: 589, trip_id: "t1", type: "traffic" })).toBe("#589");
  });

  it("should_show_a_short_numeric_id_when_nothing_else_names_the_record", () => {
    const def = resourceWith([fieldOf("total", "money")], { idField: "id" });

    expect(nameOf(def, { id: 589, total: 10 })).toBe("#589");
  });

  it("should_never_show_an_opaque_id_when_nothing_else_names_the_record", () => {
    const def = resourceWith([fieldOf("type", "string")]);

    expect(nameOf(def, { id: "SW5jaWRlbnQ6Nzg2", type: "traffic" })).toBe("#786");
    expect(nameOf(def, { id: "10000000-0000-4000-8000-000000000005" })).toBe("#1000…0005");
  });

  it("should_name_a_chat_by_its_first_question_when_it_has_no_title_field", () => {
    const def = resourceWith([
      fieldOf("first_question", "string"),
      fieldOf("started_at", "datetime"),
      relationTo("user_id", "profiles"),
    ]);

    expect(
      nameOf(def, {
        id: "10000000-0000-4000-8000-000000000005",
        first_question: "Can I trade on the first turn?",
        user_id: "p1",
      }),
    ).toBe("Can I trade on the first turn?");
  });

  it("should_compose_a_chat_name_from_its_relations_when_the_question_is_empty", () => {
    const def = resourceWith([
      fieldOf("first_question", "string"),
      relationTo("user_id", "profiles"),
      relationTo("task_id", "tasks"),
    ]);

    expect(
      nameOf(def, {
        id: "10000000-0000-4000-8000-000000000005",
        first_question: "",
        user_id: "p1",
        task_id: "k1",
      }),
    ).toBe("Lucia Moreno in Measure gradebook export");
  });
});

describe("readableId", () => {
  it.each([[589], ["A-17"], ["inv_204"]])("should_accept_%s_as_a_readable_id", (id) => {
    expect(readableId(id)).toBe(true);
  });

  it.each([
    ["10000000-0000-4000-8000-000000000005"],
    ["SW5jaWRlbnQ6Nzg2"],
    ['["o1","p1"]'],
    ["aB3dE5fG"],
    ["VmVoaWNsZToy"],
    ["VHJpcDox"],
  ])("should_reject_%s_as_an_opaque_id", (id) => {
    expect(readableId(id)).toBe(false);
  });
});

describe("nameRelations", () => {
  it("should_ask_for_no_relations_when_the_record_has_a_title", () => {
    const def = resourceWith([
      fieldOf("name", "string"),
      relationTo("organization_id", "organizations"),
    ]);

    expect(nameRelations(def, { id: "1", name: "Cedar" })).toEqual([]);
  });

  it("should_ask_for_the_key_relations_when_the_record_is_a_join_row", () => {
    const def = resourceWith(
      [relationTo("organization_id", "organizations"), relationTo("user_id", "profiles")],
      { idField: "_key", key: ["organization_id", "user_id"] },
    );

    expect(
      nameRelations(def, { organization_id: "o1", user_id: "p1" }).map(({ field }) => field.name),
    ).toEqual(["organization_id", "user_id"]);
  });

  it("should_skip_a_relation_keyed_by_another_field_of_its_target", () => {
    const def = resourceWith(
      [
        fieldOf("organization_id", "relation", {
          relation: { resource: "organizations", kind: "belongsTo", key: "id" },
        }),
        relationTo("organization_slug", "organizations"),
        relationTo("user_id", "profiles"),
      ],
      { idField: "_key", key: ["organization_id", "organization_slug", "user_id"] },
    );

    expect(
      nameRelations(def, { organization_id: 19, organization_slug: "o1", user_id: "p1" }).map(
        ({ field }) => field.name,
      ),
    ).toEqual(["organization_slug", "user_id"]);
  });
});

describe("shortId", () => {
  it("should_decode_a_global_id_without_digits_or_padding", () => {
    expect(shortId("VmVoaWNsZToy")).toBe("2");
    expect(shortId("VHJpcDox")).toBe("1");
  });

  it("should_keep_a_readable_id_whole", () => {
    expect(shortId(589)).toBe("589");
  });

  it("should_join_the_parts_of_a_composite_key_instead_of_showing_the_raw_key", () => {
    expect(shortId("[9,14]")).toBe("9 · 14");
    expect(titleId("[9,14]")).toBe("9 · 14");
    expect(titleId('["cedar","de"]')).toBe("cedar · de");
  });

  it("should_not_show_a_key_with_a_missing_part", () => {
    expect(titleId("[9,null]")).toBeUndefined();
  });

  it("should_keep_a_human_readable_key_whole_when_it_is_a_long_slug_or_code", () => {
    expect(shortId("walnut-sideboard-extension")).toBe("walnut-sideboard-extension");
    expect(shortId("ORDER_2026_11_0001")).toBe("ORDER_2026_11_0001");
    expect(isOpaqueId("walnut-sideboard-extension")).toBe(false);
  });

  it("should_mark_uuids_ulids_hex_and_encoded_keys_as_opaque", () => {
    expect(isOpaqueId("10000000-0000-4000-8000-000000002417")).toBe(true);
    expect(isOpaqueId("01ARZ3NDEKTSV4RRFFQ69G5FAV")).toBe(true);
    expect(isOpaqueId("9f86d081884c7d659a2feaa0c55ad015")).toBe(true);
    expect(isOpaqueId("a1B2c3D4e5F6g7H8")).toBe(true);
    expect(isOpaqueId(btoa("Trip:10000000-0000-4000-8000-000000002417"))).toBe(true);
    expect(isOpaqueId(42)).toBe(false);
  });

  it("should_shorten_an_opaque_id_to_its_ends_when_it_is_long", () => {
    expect(shortId("10000000-0000-4000-8000-000000002417")).toBe("1000…2417");
    expect(shortId("a1B2c3D4e5F6g7H8")).toBe("a1B2…g7H8");
  });

  it("should_show_the_own_part_of_a_type_prefixed_global_id", () => {
    expect(shortId(btoa("Incident:786"))).toBe("786");
    expect(shortId(btoa("Trip:10000000-0000-4000-8000-000000002417"))).toBe("1000…2417");
    expect(shortId(btoa("not a global id"))).not.toBe("not a global id");
  });
});

describe("distinctField", () => {
  it("should_pick_the_first_field_whose_value_tells_same_named_records_apart", () => {
    const def = resourceWith([
      fieldOf("title", "string"),
      fieldOf("status", "enum"),
      fieldOf("due_on", "date"),
    ]);
    const rows = [
      { id: 1, title: "Ship lesson templates", status: "todo", due_on: "2026-11-20" },
      { id: 2, title: "Ship lesson templates", status: "todo", due_on: "2026-12-02" },
    ];

    expect(distinctField(def, [rows])?.name).toBe("due_on");
  });

  it("should_give_up_when_no_field_tells_the_records_apart", () => {
    const def = resourceWith([fieldOf("title", "string"), fieldOf("status", "enum")]);
    const rows = [
      { id: 1, title: "Same", status: "todo" },
      { id: 2, title: "Same", status: "todo" },
    ];

    expect(distinctField(def, [rows])).toBeUndefined();
  });
});

describe("recordName for kinds of events", () => {
  it("should_name_an_untitled_record_by_its_kind_and_day_instead_of_a_hash", () => {
    const def = resourceWith([
      fieldOf("kind", "string"),
      fieldOf("userEmail", "email"),
      fieldOf("createdAt", "datetime"),
    ]);
    const record = {
      id: "b5e30000-0000-4000-8000-00000000fdd2",
      kind: "flight_search",
      createdAt: "2026-12-06T10:00:00Z",
    };

    expect(recordName(def, record, CONTEXT)).toBe("Flight_search · day of 2026-12-06T10:00:00Z");
  });

  it("should_tell_the_kind_field_that_names_untitled_records", () => {
    const def = resourceWith([fieldOf("kind", "string"), fieldOf("createdAt", "datetime")]);

    expect(kindField(def)?.name).toBe("kind");
  });

  it("should_not_name_records_by_kind_when_they_have_a_title", () => {
    const def = resourceWith([
      fieldOf("title", "string"),
      fieldOf("kind", "string"),
      fieldOf("createdAt", "datetime"),
    ]);

    expect(kindField(def)).toBeUndefined();
  });
});
