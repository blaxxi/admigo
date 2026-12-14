import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { embeddedDef, embeddedTarget } from "../../../src/entities/resource/model/embedded";
import { recordFace } from "../../../src/entities/resource/model/presentation";

const COVER = "https://images.example.test/thumb.jpg";

function fieldOf(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: true, required: false, ...extra };
}

const SUMMARY = fieldOf("product_summary", "object", {
  fields: [
    fieldOf("id", "integer"),
    fieldOf("slug", "string"),
    fieldOf("name", "string"),
    fieldOf("thumbnail_url", "image"),
  ],
});

describe("embedded records", () => {
  it("should_read_an_object_with_a_key_and_a_name_as_an_embedded_record", () => {
    const def = embeddedDef(SUMMARY);

    expect(def?.idField).toBe("id");
    const face =
      def === undefined
        ? undefined
        : recordFace(def, { id: 4, name: "Dune", thumbnail_url: COVER });
    expect(face?.title).toBe("Dune");
    expect(face?.image).toBe(COVER);
  });

  it("should_not_read_a_plain_value_object_as_a_record", () => {
    const address = fieldOf("address", "object", {
      fields: [fieldOf("street", "string"), fieldOf("city", "string")],
    });

    expect(embeddedDef(address)).toBeUndefined();
  });

  it("should_find_the_resource_an_embedded_record_belongs_to_by_its_name", () => {
    expect(embeddedTarget(SUMMARY, ["users", "products", "product-guides"])).toBe("products");
    expect(embeddedTarget(fieldOf("category", "object"), ["categories"])).toBe("categories");
    expect(embeddedTarget(fieldOf("owner_ref", "object"), ["products"])).toBeUndefined();
  });
});
