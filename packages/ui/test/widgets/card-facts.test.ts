import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { dataShape } from "../../src/entities/resource";
import { cardFacts, informativeFacts } from "../../src/widgets/resource-views/model/facts";

function field(name: string, type: FieldDef["type"]): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false };
}

const LOCALE = field("locale", "string");
const PHONES = field("phones", "list");
const JOINED = field("created_at", "datetime");

describe("card facts", () => {
  it("should_drop_a_fact_that_is_the_same_on_every_card", () => {
    const rows = Array.from({ length: 6 }, (_, index) => ({
      locale: "en-US",
      phones: [`+1646697620${index}`],
      created_at: `2026-0${index + 1}-01T09:00:00Z`,
    }));

    const facts = informativeFacts([LOCALE, PHONES, JOINED], rows, 2);

    expect(facts.map((fact) => fact.name)).toEqual(["phones", "created_at"]);
  });

  it("should_keep_every_fact_while_there_are_too_few_cards_to_compare", () => {
    const rows = [{ locale: "en-US" }, { locale: "en-US" }];

    expect(informativeFacts([LOCALE], rows, 2).map((fact) => fact.name)).toEqual(["locale"]);
  });

  it("should_pick_meaningful_facts_and_never_slugs_ids_or_the_shown_image_address", () => {
    const def: ResourceDef = {
      name: "products",
      label: "Products",
      path: "/products",
      idField: "id",
      fields: [
        field("id", "integer"),
        field("slug", "string"),
        field("name", "string"),
        field("thumbnail_url", "image"),
        field("image_url", "image"),
        field("catalog_id", "integer"),
        field("source_url", "url"),
        field("min_seats", "integer"),
        field("max_seats", "integer"),
        field("catalog_rating", "number"),
        field("year", "integer"),
      ],
      operations: { list: true, get: true, create: false, update: false, delete: false },
    };

    const facts = cardFacts(
      def,
      dataShape(def, () => undefined),
      3,
    );

    expect(facts.map((fact) => fact.name)).toEqual(["year", "min_seats", "max_seats"]);
  });
});
