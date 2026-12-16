import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { cellKind } from "../../../src/entities/resource/model/cell-kind";
import {
  imageSource,
  linkText,
  numberRole,
  primaryImage,
} from "../../../src/entities/resource/model/field-roles";
import { recordCovers, recordFace } from "../../../src/entities/resource/model/presentation";
import { webHref } from "../../../src/shared/lib";

const COVER = "https://images.example.test/cover.jpg";
const THUMB = "https://images.example.test/thumb.jpg";

function fieldOf(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false, ...extra };
}

function resourceWith(fields: readonly FieldDef[]): ResourceDef {
  return {
    name: "products",
    label: "Products",
    path: "/products",
    idField: "id",
    fields: [fieldOf("id", "integer"), fieldOf("name", "string"), ...fields],
    operations: { list: true, get: true, create: true, update: true, delete: true },
  };
}

describe("numberRole", () => {
  it("should_read_years_when_integers_are_named_or_bounded_like_years", () => {
    const fields = [
      fieldOf("year", "integer"),
      fieldOf("release_year", "integer"),
      fieldOf("yearPublished", "integer"),
      fieldOf("founded", "integer", { constraints: { minimum: 1000, maximum: 2999 } }),
    ];

    expect(fields.map(numberRole)).toEqual(["year", "year", "year", "year"]);
  });

  it("should_read_identifiers_when_integers_name_ids_or_codes", () => {
    const fields = [
      fieldOf("catalog_id", "integer"),
      fieldOf("externalId", "integer"),
      fieldOf("ids", "integer"),
      fieldOf("sku", "integer"),
      fieldOf("ean", "integer"),
      fieldOf("zip", "integer"),
      fieldOf("postal_code", "integer"),
      fieldOf("phone", "integer"),
      fieldOf("code", "integer"),
    ];

    expect(new Set(fields.map(numberRole))).toEqual(new Set(["identifier"]));
  });

  it("should_keep_counts_and_amounts_grouped_when_names_are_quantities", () => {
    const fields = [
      fieldOf("sales_count", "integer"),
      fieldOf("catalog_rank", "integer"),
      fieldOf("price", "number"),
      fieldOf("years_active", "integer"),
      fieldOf("weight", "number"),
    ];

    expect(fields.map(numberRole)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it("should_give_years_and_identifiers_their_own_cell_kinds", () => {
    const def = resourceWith([fieldOf("year", "integer"), fieldOf("catalog_id", "integer")]);

    expect(def.fields.slice(2).map((field) => cellKind(def, field, {}))).toEqual(["year", "code"]);
  });
});

describe("primaryImage", () => {
  it("should_prefer_a_thumbnail_when_a_resource_has_several_images", () => {
    const def = resourceWith([fieldOf("image_url", "image"), fieldOf("thumbnail_url", "image")]);

    expect(primaryImage(def)?.name).toBe("thumbnail_url");
    expect(recordFace(def, { id: 1, image_url: COVER, thumbnail_url: THUMB }).image).toBe(THUMB);
  });

  it("should_fall_back_to_the_next_image_when_the_preferred_one_is_empty", () => {
    const def = resourceWith([fieldOf("image_url", "image"), fieldOf("thumbnail_url", "image")]);

    expect(recordFace(def, { id: 1, image_url: COVER, thumbnail_url: null }).image).toBe(COVER);
  });

  it("should_ignore_an_image_value_that_is_not_a_safe_address", () => {
    const def = resourceWith([fieldOf("image_url", "image")]);

    const face = recordFace(def, { id: 1, image_url: "javascript:alert(1)" });

    expect(face.image).toBeUndefined();
    expect(face.pictured).toBe(true);
  });
});

describe("record pictures", () => {
  const STORED = "https://storage.example.test/stored.jpg";
  const SOURCE = "https://source.example.test/original.jpg";

  function listOf(name: string, items: FieldDef): FieldDef {
    return fieldOf(name, "list", { items });
  }

  function relatedCovers(): FieldDef {
    return listOf(
      "expansions",
      fieldOf("expansion", "object", {
        fields: [fieldOf("name", "string"), fieldOf("thumbnail_url", "image")],
      }),
    );
  }

  it("should_wear_the_first_photo_when_the_record_only_lists_photos", () => {
    const def = resourceWith([listOf("images", fieldOf("image", "image"))]);

    expect(recordFace(def, { id: 1, images: [COVER, THUMB] }).image).toBe(COVER);
  });

  it("should_not_wear_a_picture_of_a_related_record_listed_on_it", () => {
    const def = resourceWith([relatedCovers()]);

    expect(
      recordFace(def, { id: 1, expansions: [{ name: "Edison", thumbnail_url: COVER }] }).image,
    ).toBeUndefined();
  });

  it("should_prefer_the_plainest_name_when_image_fields_rank_alike", () => {
    const def = resourceWith([fieldOf("image_source_url", "image"), fieldOf("image_url", "image")]);

    expect(primaryImage(def)?.name).toBe("image_url");
  });

  it("should_offer_the_other_filled_images_when_the_configured_picture_is_empty", () => {
    const def = {
      ...resourceWith([
        fieldOf("image_source_url", "image"),
        fieldOf("image_url", "image"),
        fieldOf("image_thumb_url", "image"),
      ]),
      imageField: "image_thumb_url",
    };
    const record = { id: 1, image_source_url: SOURCE, image_url: STORED, image_thumb_url: null };

    expect(recordCovers(def, record)).toEqual([STORED, SOURCE]);
  });

  it("should_put_the_configured_picture_first_and_the_photo_list_last", () => {
    const def = {
      ...resourceWith([
        fieldOf("image_url", "image"),
        fieldOf("thumbnail_url", "image"),
        listOf("photos", fieldOf("photo", "image")),
      ]),
      imageField: "thumbnail_url",
    };
    const record = { id: 1, image_url: STORED, thumbnail_url: THUMB, photos: [COVER, STORED] };

    expect(recordCovers(def, record)).toEqual([THUMB, STORED, COVER]);
  });

  it("should_leave_related_records_out_of_the_record_covers", () => {
    const def = resourceWith([relatedCovers()]);

    expect(
      recordCovers(def, { id: 1, expansions: [{ name: "Edison", thumbnail_url: COVER }] }),
    ).toEqual([]);
  });
});

describe("web addresses", () => {
  it("should_link_only_http_addresses_when_values_carry_other_schemes", () => {
    expect(webHref("https://northwind.example/products/291457")).toBe(
      "https://northwind.example/products/291457",
    );
    expect(webHref("javascript:alert(1)")).toBeUndefined();
    expect(webHref("JaVaScRiPt:alert(1)")).toBeUndefined();
    expect(webHref("data:text/html,<script>alert(1)</script>")).toBeUndefined();
    expect(webHref("ftp://files.example.com/a")).toBeUndefined();
    expect(webHref("not a url")).toBeUndefined();
    expect(webHref(42)).toBeUndefined();
  });

  it("should_show_host_and_path_tail_when_a_link_is_written_out", () => {
    expect(linkText("https://www.northwind.example/")).toBe("northwind.example");
    expect(linkText("https://example.com/rules")).toBe("example.com/rules");
    expect(linkText("https://example.com/files/2024/rules.pdf?x=1")).toBe(
      "example.com/…/rules.pdf",
    );
  });

  it("should_accept_image_sources_when_they_are_web_relative_or_inline_images", () => {
    expect(imageSource(COVER)).toBe(COVER);
    expect(imageSource("/storage/covers/1.png")).toBe("/storage/covers/1.png");
    expect(imageSource("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    expect(imageSource("data:text/html,x")).toBeUndefined();
    expect(imageSource("//evil.example/x.png")).toBeUndefined();
    expect(imageSource("javascript:alert(1)")).toBeUndefined();
    expect(imageSource("")).toBeUndefined();
  });
});
