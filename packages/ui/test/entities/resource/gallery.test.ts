import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  galleryImages,
  galleryOperations,
  isGallery,
} from "../../../src/entities/resource/model/gallery";
import { createTestAdmin } from "../../factories";

const IMAGES = [
  { id: 12, url: "https://cdn.test/b.jpg", width: 800, height: 600, position: 1 },
  { id: 11, url: "https://cdn.test/a.jpg", width: 640, height: 640, position: 0 },
];

function fieldOf(resource: string, name: string): FieldDef {
  const field = createTestAdmin()
    .resource(resource)
    .def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) throw new Error(`${resource} has no ${name}`);
  return field;
}

describe("isGallery", () => {
  it("should_treat_a_list_of_sized_url_objects_as_a_gallery", () => {
    expect(isGallery(fieldOf("products", "images"))).toBe(true);
  });

  it.each([
    ["products", "tags"],
    ["customers", "socials"],
    ["orders", "lines"],
  ])("should_not_treat_%s_%s_as_a_gallery", (resource, name) => {
    expect(isGallery(fieldOf(resource, name))).toBe(false);
  });
});

describe("galleryImages", () => {
  it("should_order_images_by_position_and_keep_their_ids_and_sizes", () => {
    const images = galleryImages(fieldOf("products", "images"), IMAGES);

    expect(images.map((image) => image.id)).toEqual([11, 12]);
    expect(images[0]).toMatchObject({ url: "https://cdn.test/a.jpg", width: 640, height: 640 });
  });

  it("should_skip_items_without_a_url", () => {
    const images = galleryImages(fieldOf("products", "images"), [{ id: 1 }, null, "x"]);

    expect(images).toEqual([]);
  });
});

describe("galleryOperations", () => {
  it("should_find_upload_order_and_remove_operations_under_the_field", () => {
    const admin = createTestAdmin();
    const def = admin.resource("products").def;

    const found = galleryOperations(admin.config.operations, def, "images");

    expect(found.upload?.id).toBe("products.images.store");
    expect(found.order?.id).toBe("products.images.order");
    expect(found.remove?.id).toBe("products.images.destroy");
  });

  it("should_find_nothing_for_a_field_without_operations", () => {
    const admin = createTestAdmin();

    const found = galleryOperations(
      admin.config.operations,
      admin.resource("customers").def,
      "socials",
    );

    expect(found).toEqual({});
  });
});

describe("photo lists", () => {
  const photos: FieldDef = {
    name: "photos",
    label: "Photos",
    type: "list",
    nullable: true,
    readOnly: true,
    required: false,
    items: {
      name: "photos",
      label: "Photo",
      type: "string",
      nullable: false,
      readOnly: true,
      required: true,
    },
  };
  const urls = ["https://cdn.example.com/a.jpg", "https://cdn.example.com/b.jpg"];

  it("should_treat_a_list_of_photo_addresses_as_a_gallery", () => {
    expect(isGallery(photos)).toBe(true);
    expect(galleryImages(photos, urls).map((image) => image.url)).toEqual(urls);
  });

  it("should_keep_a_list_of_plain_strings_out_of_the_gallery", () => {
    expect(isGallery({ ...photos, name: "aliases" })).toBe(false);
  });
});
