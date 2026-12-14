import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { chipList, partText } from "../../../src/entities/resource/model/chip-list";
import type { ItemPart } from "../../../src/entities/resource/model/structure";
import type { TemplateFill } from "../../../src/entities/resource/model/use-template";
import { useFormat, useLabel } from "../../../src/shared/i18n";
import { createTestAdmin } from "../../factories";
import { renderWithProviders } from "../../render";

const BASE = { nullable: true, readOnly: true, required: false } as const;
const TAG: FieldDef = { ...BASE, name: "tag", label: "Tag", type: "string" };
const TAGS: FieldDef = { ...BASE, name: "tags", label: "Tags", type: "list", items: TAG };
const PEOPLE: FieldDef = { ...BASE, name: "people", label: "People", type: "list" };
const CHIPS_SHOWN = 2;

const fill: TemplateFill = (template, record) => {
  const value = record[template.slice(1, -1)];
  return typeof value === "string" ? value : undefined;
};
const asIs = (part: ItemPart) => String(part.value);

function field(overrides: Partial<FieldDef>): FieldDef {
  return { ...BASE, name: "value", label: "Value", type: "string", ...overrides };
}

function PartText({ part }: { readonly part: ItemPart }) {
  const admin = createTestAdmin();
  const text = partText(admin.resource("orders").def, part, useLabel(), useFormat());
  return <output>{text}</output>;
}

async function shown(part: ItemPart): Promise<string> {
  const screen = await renderWithProviders(<PartText part={part} />);
  const output = screen.getByRole("status");
  await expect.element(output).toBeInTheDocument();
  return output.element().textContent;
}

describe("chipList", () => {
  it("should_list_item_titles_and_images_from_the_item_template", () => {
    const people = [
      { name: "Ada", photo: "/ada.png" },
      { photo: "/nobody.png" },
      "loose text",
      { name: "Lin" },
    ];

    expect(
      chipList(PEOPLE, people, { item: { title: "{name}", image: "{photo}" } }, fill, asIs),
    ).toEqual({ titles: ["Ada", "Lin"], images: ["/ada.png", undefined], max: CHIPS_SHOWN });
  });

  it("should_cap_template_chips_at_the_display_limit", () => {
    expect(chipList(PEOPLE, [], { item: { title: "{name}" }, limit: 5 }, fill, asIs)?.max).toBe(5);
  });

  it("should_list_every_plain_value_when_the_field_shows_as_chips", () => {
    expect(chipList(TAGS, ["new", "", "sale"], { as: "chips" }, fill, asIs)).toEqual({
      titles: ["new", "sale"],
      images: [],
      max: 2,
    });
  });

  it("should_skip_object_items_when_the_field_shows_plain_values_as_chips", () => {
    expect(chipList(TAGS, [{ name: "new" }], { as: "chips", limit: 1 }, fill, asIs)).toEqual({
      titles: [],
      images: [],
      max: 1,
    });
  });

  it.each([undefined, { as: "text" as const }])(
    "should_make_no_chips_when_the_display_is_%j",
    (display) => {
      expect(chipList(TAGS, ["new"], display, fill, asIs)).toBeUndefined();
    },
  );
});

describe("partText", () => {
  it.each<[string, ItemPart, string]>([
    ["text", { kind: "text", field: field({}), value: "Blue" }, "Blue"],
    ["email", { kind: "email", field: field({}), value: "ada@example.com" }, "ada@example.com"],
    ["a number", { kind: "number", field: field({ type: "number" }), value: 1234.5 }, "1,234.5"],
    ["a non-number", { kind: "number", field: field({ type: "number" }), value: "n/a" }, "n/a"],
    ["money", { kind: "number", field: field({ type: "money" }), value: 12 }, "$12.00"],
    [
      "a link",
      { kind: "link", field: field({}), value: "https://example.com/a/" },
      "example.com/a",
    ],
    ["an enum", { kind: "enum", field: field({ type: "enum" }), value: "on_hold" }, "On hold"],
  ])("should_write_%s_as_shown_text", async (_, part, text) => {
    expect(await shown(part)).toBe(text);
  });
});
