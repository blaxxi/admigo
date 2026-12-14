import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { linkOperations, linkedTarget } from "../../../src/entities/resource/model/links";
import { listShape } from "../../../src/entities/resource/model/structure";
import { createTestAdmin } from "../../factories";

function fieldOf(resource: string, name: string): FieldDef {
  const field = createTestAdmin()
    .resource(resource)
    .def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) throw new Error(`${resource} has no ${name}`);
  return field;
}

type RelationDef = NonNullable<ResourceDef["relations"]>[number];

function withRelation(def: ResourceDef, relation: RelationDef): ResourceDef {
  return { ...def, relations: [relation] };
}

describe("linked records", () => {
  it("should_shape_a_list_of_named_references_as_chips", () => {
    expect(listShape(fieldOf("products", "tags"))).toBe("chips");
  });

  it("should_link_a_reference_list_to_the_resource_with_the_same_name", () => {
    const admin = createTestAdmin();

    const target = linkedTarget(admin, admin.resource("products").def, fieldOf("products", "tags"));

    expect(target?.def.name).toBe("tags");
  });

  it("should_prefer_a_many_to_many_relation_that_names_the_field", () => {
    const admin = createTestAdmin();
    const def = withRelation(admin.resource("products").def, {
      name: "tags",
      label: "Labels",
      resource: "categories",
      foreignKey: "product_id",
      kind: "manyToMany",
    });

    const target = linkedTarget(admin, def, fieldOf("products", "tags"));

    expect(target?.def.name).toBe("categories");
  });

  it("should_find_attach_detach_and_sync_operations_under_the_field", () => {
    const admin = createTestAdmin();

    const found = linkOperations(admin, admin.resource("products").def, "tags");

    expect(found.attach?.id).toBe("products.tags.store");
    expect(found.detach?.id).toBe("products.tags.destroy");
    expect(found.sync?.id).toBe("products.tags.update");
  });

  it("should_use_the_operations_a_relation_declares", () => {
    const admin = createTestAdmin();
    const def = withRelation(admin.resource("products").def, {
      name: "tags",
      label: "Tags",
      resource: "tags",
      foreignKey: "product_id",
      kind: "manyToMany",
      attachOperationId: "products.tags.update",
      detachOperationId: "products.tags.destroy",
    });

    const found = linkOperations(admin, def, "tags");

    expect(found.attach?.id).toBe("products.tags.update");
  });
});
