import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { opensWide } from "../../../src/features/edit-record/model/inline";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: false, ...extra };
}

describe("inline editor width", () => {
  it("should_keep_a_short_text_editor_inside_its_cell", () => {
    expect(opensWide(field("name", "text"))).toBe(false);
  });

  it("should_widen_editors_for_long_text_relations_dates_and_phones", () => {
    expect(opensWide(field("description", "text"))).toBe(true);
    expect(opensWide(field("project_id", "relation"))).toBe(true);
    expect(opensWide(field("starts_at", "datetime"))).toBe(true);
    expect(opensWide(field("phone", "string"))).toBe(true);
  });
});
