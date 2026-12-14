import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { isOnePerParent } from "../../../src/entities/resource/model/singleton";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true, ...extra };
}

const belongsTo = (resource: string) => ({ relation: { kind: "belongsTo" as const, resource } });

function resource(idField: string, fields: readonly FieldDef[], key?: readonly string[]) {
  return {
    name: "subscriptions",
    label: "Subscriptions",
    path: "/subscriptions",
    idField,
    ...(key === undefined ? {} : { key }),
    fields,
    operations: { list: true, get: true, create: false, update: true, delete: false },
  } satisfies ResourceDef;
}

describe("isOnePerParent", () => {
  it("should_treat_a_resource_keyed_by_its_parent_as_one_record_per_parent", () => {
    const def = resource(
      "organization_id",
      [field("organization_id", "relation", belongsTo("organizations")), field("seats", "integer")],
      ["organization_id"],
    );

    expect(isOnePerParent(def)).toBe(true);
  });

  it("should_not_treat_a_resource_with_its_own_id_as_one_per_parent", () => {
    const def = resource("id", [
      field("id", "integer"),
      field("organization_id", "relation", belongsTo("organizations")),
    ]);

    expect(isOnePerParent(def)).toBe(false);
  });

  it("should_not_treat_a_composite_key_as_one_per_parent", () => {
    const def = resource(
      "_postgrestId",
      [field("organization_id", "relation", belongsTo("organizations")), field("month", "date")],
      ["organization_id", "month"],
    );

    expect(isOnePerParent(def)).toBe(false);
  });
});
