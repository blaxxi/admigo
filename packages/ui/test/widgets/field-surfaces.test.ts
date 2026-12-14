import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  choosesPageSize,
  defaultQuery,
  listedFields,
  recordFields,
} from "../../src/entities/resource";
import { recordLayout } from "../../src/widgets/record-view/model/layout";

function field(name: string, extra: Partial<FieldDef> = {}): FieldDef {
  return {
    name,
    type: "string",
    label: name,
    nullable: false,
    readOnly: false,
    required: false,
    ...extra,
  };
}

const PARCELS: ResourceDef = {
  name: "parcels",
  label: "Parcels",
  path: "/parcels",
  idField: "key",
  fields: [
    field("key"),
    field("name"),
    field("final_price", { type: "number", absentFrom: ["record"] }),
    field("sku", { absentFrom: ["list"] }),
    field("note", { writeOnly: true, absentFrom: ["list", "record"] }),
  ],
  operations: { list: true, get: true, create: false, update: false, delete: false },
};

function names(fields: readonly FieldDef[]): readonly string[] {
  return fields.map((f) => f.name);
}

describe("fields per surface", () => {
  it("should_list_only_fields_that_list_rows_carry", () => {
    expect(names(listedFields(PARCELS))).toEqual(["key", "name", "final_price"]);
  });

  it("should_show_only_fields_that_records_carry_on_the_record_page", () => {
    expect(names(recordFields(PARCELS))).toEqual(["key", "name", "sku"]);
    const layout = recordLayout(PARCELS, {});
    const shown = names([...layout.facts, ...layout.details, ...layout.links]);
    expect(shown).not.toContain("final_price");
  });
});

describe("page size", () => {
  const listed = (listing: ResourceDef["listing"]): ResourceDef => ({ ...PARCELS, listing });

  it("should_offer_a_page_size_only_when_the_server_accepts_one", () => {
    expect(choosesPageSize(listed(undefined))).toBe(true);
    expect(choosesPageSize(listed({ pageSize: "server" }))).toBe(false);
    expect(choosesPageSize(listed({ paginated: false }))).toBe(false);
  });

  it("should_page_by_the_declared_fixed_size", () => {
    const query = defaultQuery(listed({ pageSize: 40 }));
    expect(query.page).toEqual({ kind: "offset", page: 1, perPage: 40 });
  });
});
