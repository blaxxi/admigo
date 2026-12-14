import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { listShape, itemSummary, linkHandle } from "../../../src/entities/resource/model/structure";
import { createTestAdmin } from "../../factories";

const E164 = "+442079460000";

function fieldOf(resource: string, name: string): FieldDef {
  const field = createTestAdmin()
    .resource(resource)
    .def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) throw new Error(`${resource} has no ${name}`);
  return field;
}

describe("listShape", () => {
  it.each([
    ["customers", "phones", "list"],
    ["customers", "socials", "list"],
    ["orders", "lines", "items"],
    ["orders", "refunds", "items"],
  ] as const)("should_shape_%s_%s_as_%s", (resource, name, shape) => {
    expect(listShape(fieldOf(resource, name))).toBe(shape);
  });
});

describe("itemSummary", () => {
  it("should_lead_a_phone_item_with_its_number_and_keep_the_label_as_a_note", () => {
    const summary = itemSummary(fieldOf("customers", "phones"), {
      label: "work",
      number: E164,
    });

    expect(summary).toMatchObject({
      lead: { kind: "phone", value: E164 },
      note: { field: expect.objectContaining({ name: "label" }), value: "work" },
    });
  });

  it("should_lead_a_social_item_with_its_link_and_mark_it_by_network", () => {
    const summary = itemSummary(fieldOf("customers", "socials"), {
      network: "github",
      url: "https://github.com/ada",
    });

    expect(summary).toMatchObject({
      lead: { kind: "link", value: "https://github.com/ada" },
      mark: { field: expect.objectContaining({ name: "network" }), value: "github" },
    });
  });

  it("should_read_a_calendar_date_in_a_text_part_as_a_date_and_a_plural_phone_list_as_phones", () => {
    const text = (name: string): FieldDef => ({
      name,
      label: name,
      type: "string",
      nullable: false,
      readOnly: false,
      required: false,
    });
    const certifications: FieldDef = {
      ...text("certifications"),
      type: "list",
      items: {
        ...text("certifications"),
        type: "object",
        fields: [text("name"), text("expiresAt")],
      },
    };
    const phones: FieldDef = { ...text("phones"), type: "list", items: text("phones") };

    expect(itemSummary(certifications, { name: "ADR", expiresAt: "2027-12-31" })?.rest).toEqual([
      expect.objectContaining({ kind: "date", value: "2027-12-31" }),
    ]);
    expect(itemSummary(phones, E164)?.lead.kind).toBe("phone");
  });

  it("should_lead_a_scalar_item_with_its_own_value", () => {
    const tags: FieldDef = {
      name: "aliases",
      label: "Aliases",
      type: "list",
      nullable: false,
      readOnly: false,
      required: false,
      items: {
        name: "alias",
        label: "Alias",
        type: "string",
        nullable: false,
        readOnly: false,
        required: false,
      },
    };

    expect(itemSummary(tags, "Ada")).toMatchObject({ lead: { kind: "text", value: "Ada" } });
  });

  it.each(["phones", "mobiles", "phone_numbers", "telephones"])(
    "should_lead_a_scalar_item_of_%s_as_a_phone",
    (name) => {
      const phones: FieldDef = {
        name,
        label: "Phones",
        type: "list",
        nullable: false,
        readOnly: false,
        required: false,
        items: {
          name: "item",
          label: "Item",
          type: "string",
          nullable: true,
          readOnly: false,
          required: false,
        },
      };

      expect(itemSummary(phones, E164)).toMatchObject({ lead: { kind: "phone", value: E164 } });
    },
  );
});

describe("itemSummary dates", () => {
  it("should_read_a_calendar_date_held_in_a_string_part_as_a_date", () => {
    const certifications: FieldDef = {
      name: "certifications",
      label: "Certifications",
      type: "list",
      nullable: false,
      readOnly: false,
      required: false,
      items: {
        name: "certification",
        label: "Certification",
        type: "object",
        nullable: false,
        readOnly: false,
        required: false,
        fields: [
          {
            name: "name",
            label: "Name",
            type: "string",
            nullable: false,
            readOnly: false,
            required: true,
          },
          {
            name: "expiresAt",
            label: "Expires",
            type: "string",
            nullable: false,
            readOnly: false,
            required: true,
          },
        ],
      },
    };

    expect(itemSummary(certifications, { name: "ADR", expiresAt: "2027-12-31" })?.rest).toEqual([
      expect.objectContaining({ kind: "date", value: "2027-12-31" }),
    ]);
  });
});

describe("itemSummary moments", () => {
  it("should_keep_a_datetime_part_a_moment_and_a_date_part_a_day", () => {
    const part = (name: string, type: FieldDef["type"]): FieldDef => ({
      name,
      label: name,
      type,
      nullable: false,
      readOnly: false,
      required: true,
    });
    const stops: FieldDef = {
      ...part("stops", "list"),
      items: {
        ...part("stop", "object"),
        fields: [part("name", "string"), part("arrivedAt", "datetime"), part("dueOn", "date")],
      },
    };

    const summary = itemSummary(stops, {
      name: "Depot",
      arrivedAt: "2026-11-15T00:00:00Z",
      dueOn: "2026-11-16",
    });

    expect(summary?.rest.map((item) => item.kind)).toEqual(["datetime", "date"]);
  });
});

describe("linkHandle", () => {
  it.each([
    ["https://github.com/ada", "@ada"],
    ["https://www.linkedin.com/in/ada-lovelace/", "in/ada-lovelace"],
    ["https://t.me/ada", "@ada"],
    ["https://www.tiktok.com/@tara.pagac", "@tara.pagac"],
    ["https://www.youtube.com/@matvei-bobrov", "@matvei-bobrov"],
    ["https://ada.dev", "ada.dev"],
    ["not a url", "not a url"],
  ])("should_write_%s_as_%s", (url, handle) => {
    expect(linkHandle(url)).toBe(handle);
  });
});

describe("itemSummary with nested values", () => {
  const TEXT = "string" as const;
  const base = { nullable: true, readOnly: false, required: false };
  const chapters: FieldDef = {
    ...base,
    name: "chapters",
    label: "Chapters",
    type: "list",
    items: {
      ...base,
      name: "chapters",
      label: "Chapter",
      type: "object",
      fields: [
        { ...base, name: "title", label: "Title", type: TEXT },
        {
          ...base,
          name: "voice",
          label: "Voice",
          type: "object",
          fields: [{ ...base, name: "name", label: "Name", type: TEXT }],
        },
        { ...base, name: "fragments", label: "Fragments", type: "list" },
      ],
    },
  };

  it("should_name_a_nested_object_and_skip_a_nested_list_when_an_item_holds_them", () => {
    const summary = itemSummary(chapters, {
      title: "Setup",
      voice: { id: 4, name: "Narrator" },
      fragments: [{ id: 1 }, { id: 2 }],
    });

    expect(summary?.rest.map((part) => part.value)).toEqual(["Narrator"]);
  });

  it("should_drop_a_nested_object_without_a_name_when_an_item_holds_it", () => {
    const summary = itemSummary(chapters, { title: "Setup", voice: { id: 4 } });

    expect(summary?.rest).toEqual([]);
  });
});
