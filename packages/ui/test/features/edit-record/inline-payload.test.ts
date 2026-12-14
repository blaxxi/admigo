import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { inlinePayload } from "../../../src/features/edit-record/model/inline";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false, ...extra };
}

const FIELDS = [
  field("id", "integer", { readOnly: true, nullable: false }),
  field("name", "string", { readOnly: true }),
  field("label", "string"),
  field("package_type_group_id", "integer"),
  field("delivery_size", "enum", { enumValues: ["box", "tube"] }),
];

function resource(partial?: boolean, routed = true): ResourceDef {
  return {
    name: "package-types",
    label: "Package types",
    path: "/package-types",
    idField: "id",
    fields: FIELDS,
    operations: { list: true, get: false, create: false, update: true, delete: false },
    ...(routed
      ? {
          writes: {
            update: { operation: "update", ...(partial === undefined ? {} : { partial }) },
          },
        }
      : {}),
  };
}

const ROW = { id: 7, name: "Box", label: "Small", package_type_group_id: 3, delivery_size: "box" };

describe("inline payload", () => {
  it("should_send_the_whole_update_body_when_the_update_route_is_not_partial", () => {
    expect(inlinePayload(resource(), FIELDS, ROW, { label: "Crossover" })).toEqual({
      label: "Crossover",
      package_type_group_id: 3,
      delivery_size: "box",
    });
  });

  it("should_send_only_the_edited_field_when_the_update_route_is_partial", () => {
    expect(inlinePayload(resource(true), FIELDS, ROW, { label: "Crossover" })).toEqual({
      label: "Crossover",
    });
  });

  it("should_send_only_the_edited_field_through_the_adapter_update", () => {
    expect(inlinePayload(resource(undefined, false), FIELDS, ROW, { label: "Crossover" })).toEqual({
      label: "Crossover",
    });
  });

  it("should_send_only_the_edited_field_when_the_row_is_unknown", () => {
    expect(inlinePayload(resource(), FIELDS, undefined, { label: "Crossover" })).toEqual({
      label: "Crossover",
    });
  });
});
