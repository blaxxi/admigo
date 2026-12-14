import { describe, expect, it } from "vitest";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { availableColumns } from "../../src/widgets/resource-table/model/columns";

function resource(field: FieldDef): ResourceDef {
  return {
    name: "records",
    label: "Records",
    path: "/records",
    idField: "id",
    fields: [field],
    operations: { list: true, get: true, create: true, update: true, delete: true },
  };
}

function field(type: FieldDef["type"]): FieldDef {
  return {
    name: "details",
    label: "Details",
    type,
    nullable: false,
    readOnly: false,
    required: false,
  };
}

describe("structured columns", () => {
  it.each(["object", "list", "translatable"] as const)(
    "should_disable_sorting_when_a_structured_field_omits_sortability",
    (type) => {
      expect(availableColumns(resource(field(type)), {})[0]?.sortable).toBe(false);
    },
  );

  it("should_render_structured_values_when_a_relation_is_polymorphic", () => {
    const subject: FieldDef = {
      ...field("relation"),
      relation: {
        kind: "belongsTo",
        polymorphic: {
          location: "value",
          typeField: "type",
          idField: "id",
          resources: { product: "products" },
        },
      },
    };
    expect(availableColumns(resource(subject), {})[0]).toMatchObject({
      kind: "json",
      sortable: false,
    });
  });
});
