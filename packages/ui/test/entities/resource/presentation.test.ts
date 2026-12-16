import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { cellKind } from "../../../src/entities/resource/model/cell-kind";
import {
  isPerson,
  recordFace,
  recordId,
  titleField,
} from "../../../src/entities/resource/model/presentation";

function fieldOf(name: string, type: FieldDef["type"]): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: false };
}

function resourceWith(fields: readonly FieldDef[]): ResourceDef {
  return {
    name: "members",
    label: "Members",
    path: "/members",
    idField: "id",
    fields: [fieldOf("id", "string"), ...fields],
    operations: { list: true, get: true, create: true, update: true, delete: true },
  };
}

describe("titleField", () => {
  it("should_use_the_configured_title_field_over_name_guesses", () => {
    const def = {
      ...resourceWith([fieldOf("name", "string"), fieldOf("sale_label", "string")]),
      titleField: "sale_label",
    };

    expect(titleField(def)?.name).toBe("sale_label");
  });

  it("should_pick_a_long_text_column_named_title_when_no_title_is_configured", () => {
    const def = resourceWith([fieldOf("body", "text"), fieldOf("title", "text")]);

    expect(titleField(def)?.name).toBe("title");
  });

  it("should_title_a_record_by_its_question_when_it_has_no_name_field", () => {
    const def = resourceWith([
      fieldOf("started_at", "datetime"),
      fieldOf("first_question", "string"),
      fieldOf("answer", "text"),
    ]);

    expect(titleField(def)?.name).toBe("first_question");
  });

  it("should_ignore_a_text_column_whose_name_is_not_a_title", () => {
    const def = resourceWith([fieldOf("description", "text")]);

    expect(titleField(def)).toBeUndefined();
  });
});

describe("recordFace", () => {
  it("should_title_a_record_by_the_label_of_its_enum_title_field", () => {
    const feature = {
      ...fieldOf("feature", "enum"),
      enumValues: ["block"],
      enumLabels: { block: "Removal" },
    };
    const def = { ...resourceWith([feature]), titleField: "feature" };

    expect(recordFace(def, { id: "1", feature: "block" }).title).toBe("Removal");
  });

  it("should_title_a_record_by_its_reference_when_it_has_no_title_field", () => {
    const def = resourceWith([fieldOf("reference", "string")]);

    expect(recordFace(def, { id: "VHJpcDox", reference: "TR-19976" }).title).toBe("TR-19976");
  });
});

describe("isPerson", () => {
  it("should_treat_a_resource_with_an_avatar_image_as_a_person", () => {
    expect(isPerson(resourceWith([fieldOf("avatar_url", "image")]))).toBe(true);
  });

  it("should_treat_a_named_resource_with_phone_numbers_as_a_person", () => {
    const phones: FieldDef = { ...fieldOf("phones", "list"), items: fieldOf("phone", "string") };

    expect(isPerson(resourceWith([fieldOf("name", "string"), phones]))).toBe(true);
  });

  it("should_not_treat_a_resource_with_a_product_image_as_a_person", () => {
    expect(isPerson(resourceWith([fieldOf("image_url", "image")]))).toBe(false);
  });
});

describe("cellKind", () => {
  it("should_show_a_free_text_type_as_a_labeled_tag_when_the_field_names_a_kind", () => {
    const def = resourceWith([fieldOf("type", "string"), fieldOf("notes", "string")]);

    expect(def.fields.slice(1).map((field) => cellKind(def, field, {}))).toEqual(["tag", "text"]);
  });

  it("should_show_a_key_that_is_a_relation_as_that_relation", () => {
    const owner: FieldDef = {
      ...fieldOf("organization_id", "relation"),
      relation: { resource: "organizations", kind: "belongsTo" },
    };
    const def = { ...resourceWith([owner]), idField: "organization_id" };

    expect(cellKind(def, owner, {})).toBe("relation");
  });
});

describe("recordId with a composite key", () => {
  const base = { nullable: false, readOnly: true, required: true, label: "Part" };
  const sales: ResourceDef = {
    name: "sales",
    label: "Sales",
    path: "/sales",
    idField: "_key",
    key: ["group.id", "product_id"],
    fields: [
      { ...base, name: "group", type: "object" },
      { ...base, name: "product_id", type: "integer" },
    ],
    operations: { list: true, get: true, create: false, update: false, delete: false },
  };

  it("should_build_the_id_from_the_key_parts_when_the_row_lacks_the_id_field", () => {
    const first = recordId(sales, { group: { id: 3 }, product_id: 9 });
    const second = recordId(sales, { group: { id: 3 }, product_id: 10 });

    expect(first).toBe("[3,9]");
    expect(second).not.toBe(first);
  });

  it("should_keep_the_row_id_when_the_adapter_filled_it", () => {
    expect(recordId(sales, { _key: "[3,9]", group: { id: 4 }, product_id: 1 })).toBe("[3,9]");
  });

  it("should_leave_the_id_out_when_a_key_part_is_missing", () => {
    expect(recordId(sales, { group: { id: 3 } })).toBeUndefined();
  });
});

describe("recordFace pictures", () => {
  const COVER = "https://cdn.example.com/cover.jpg";
  const summary = {
    ...fieldOf("product_summary", "object"),
    fields: [fieldOf("name", "string"), fieldOf("thumbnail_url", "image")],
  };

  it("should_picture_a_record_by_a_nested_summary_image", () => {
    const def = resourceWith([fieldOf("title", "string"), summary]);

    expect(
      recordFace(def, { id: "1", title: "Rules", product_summary: { thumbnail_url: COVER } }).image,
    ).toBe(COVER);
  });

  it("should_not_wear_the_picture_of_a_related_record_its_row_already_links", () => {
    const game = {
      ...fieldOf("game_slug", "relation"),
      relation: { resource: "games", kind: "belongsTo" as const },
    };
    const gameSummary = {
      ...fieldOf("game_summary", "object"),
      fields: [fieldOf("name", "string"), fieldOf("image_url", "image")],
    };
    const def = resourceWith([fieldOf("kind", "string"), game, gameSummary]);

    const face = recordFace(def, {
      id: "1",
      kind: "summary",
      game_slug: "tannhauser",
      game_summary: { name: "Tannhäuser", image_url: COVER },
    });

    expect(face.image).toBeUndefined();
  });

  it("should_picture_a_record_by_the_configured_image_path", () => {
    const def = { ...resourceWith([fieldOf("media", "json")]), imageField: "media.poster" };

    expect(recordFace(def, { id: "1", media: { poster: COVER } }).image).toBe(COVER);
  });
});

describe("recordFace marks", () => {
  function thingWith(fields: readonly FieldDef[]): ResourceDef {
    return { ...resourceWith(fields), name: "providers", label: "Providers" };
  }

  it("should_mark_a_named_thing_with_a_monogram_when_it_has_no_picture", () => {
    const def = thingWith([fieldOf("name", "string"), fieldOf("state", "enum")]);

    expect(recordFace(def, { id: "1", name: "Wizz Air" }).mark).toBe("monogram");
  });

  it("should_mark_a_thing_with_a_dot_when_its_title_is_not_a_name", () => {
    const def = thingWith([fieldOf("title", "string")]);

    expect(recordFace(def, { id: "1", title: "Measure gradebook export" }).mark).toBe("dot");
  });

  it("should_mark_a_named_thing_with_a_dot_when_it_carries_its_own_color", () => {
    const def = thingWith([fieldOf("name", "string"), fieldOf("color", "string")]);

    expect(recordFace(def, { id: "1", name: "Urgent", color: "#ff0000" }).mark).toBe("dot");
  });

  it("should_mark_a_person_with_an_avatar", () => {
    const def = resourceWith([fieldOf("email", "email")]);

    expect(recordFace(def, { id: "1", email: "dana@cedar.test" }).mark).toBe("avatar");
  });
});

describe("recordFace names", () => {
  it.each([
    [{ name: "Dana Ruiz" }, "Dana Ruiz"],
    [{ name: "", full_name: "Dana Ruiz" }, "Dana Ruiz"],
    [{ displayName: "Dana" }, "Dana"],
    [{ first_name: "Dana", last_name: "Ruiz" }, "Dana Ruiz"],
    [{ firstName: "Dana" }, "Dana"],
    [{ name: "  " }, undefined],
  ])("should_read_the_display_name_%#_when_the_title_is_a_contact", (record, name) => {
    const def = {
      ...resourceWith([
        fieldOf("email", "email"),
        ...Object.keys(record).map((key) => fieldOf(key, "string")),
      ]),
      titleField: "email",
    };

    expect(recordFace(def, { id: "1", email: "d•••@cedar.test", ...record }).name).toBe(name);
  });
});

describe("isPerson hints", () => {
  it("should_treat_a_resource_with_a_picture_flag_and_a_name_as_a_person", () => {
    const def = resourceWith([fieldOf("name", "string"), fieldOf("picture", "boolean")]);

    expect(isPerson(def)).toBe(true);
  });

  it("should_not_treat_a_picture_flag_alone_as_a_person", () => {
    expect(isPerson(resourceWith([fieldOf("picture", "boolean")]))).toBe(false);
  });

  it.each(["photo", "picture", "photo_url"])(
    "should_not_treat_a_thing_with_a_%s_image_as_a_person",
    (name) => {
      const def = resourceWith([fieldOf("vehicle", "string"), fieldOf(name, "image")]);

      expect(isPerson(def)).toBe(false);
    },
  );

  it("should_treat_a_named_resource_with_a_photo_as_a_person", () => {
    const def = resourceWith([fieldOf("name", "string"), fieldOf("photo", "image")]);

    expect(isPerson(def)).toBe(true);
  });
});

describe("titleField fallbacks", () => {
  it("should_title_a_record_by_a_named_entity_noun_before_its_id", () => {
    const def = resourceWith([
      fieldOf("city", "string"),
      fieldOf("currency", "string"),
      fieldOf("price", "number"),
    ]);

    expect(titleField(def)?.name).toBe("city");
  });

  it("should_prefer_a_name_of_an_entity_over_its_code", () => {
    const def = resourceWith([fieldOf("country", "string"), fieldOf("countryName", "string")]);

    expect(titleField(def)?.name).toBe("countryName");
  });
});

describe("isPerson by whose email it is", () => {
  it.each(["email", "email_address", "contactEmail", "work_email"])(
    "should_treat_a_resource_with_its_own_%s_as_a_person",
    (name) => {
      expect(isPerson(resourceWith([fieldOf(name, "email")]))).toBe(true);
    },
  );

  it.each(["ownerEmail", "userEmail", "organizer_email", "adminEmail"])(
    "should_not_treat_a_record_that_names_someone_by_%s_as_a_person",
    (name) => {
      expect(isPerson(resourceWith([fieldOf("title", "string"), fieldOf(name, "email")]))).toBe(
        false,
      );
    },
  );

  it.each(["company", "organization", "business_name"])(
    "should_not_treat_a_%s_with_its_own_email_as_a_person",
    (title) => {
      const def = {
        ...resourceWith([fieldOf(title, "string"), fieldOf("email", "email")]),
        titleField: title,
      };

      expect(isPerson(def)).toBe(false);
    },
  );
});
