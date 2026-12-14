import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { idOfSegment, idSegment } from "../../../src/entities/resource/model/record-key";

const ORG = "10000000-0000-4000-8000-000000000005";
const USER = "20000000-0000-4000-8000-000000000049";

function field(name: string, type: FieldDef["type"]): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true };
}

function resource(fields: readonly FieldDef[], key?: readonly string[]): ResourceDef {
  return {
    name: "memberships",
    label: "Memberships",
    path: "/memberships",
    idField: "_id",
    ...(key === undefined ? {} : { key }),
    fields,
    operations: { list: true, get: true, create: true, update: true, delete: true },
  };
}

const MEMBERSHIPS = resource(
  [field("organization_id", "string"), field("user_id", "string")],
  ["organization_id", "user_id"],
);
const LINES = resource(
  [field("order_id", "integer"), field("position", "integer")],
  ["order_id", "position"],
);
const TAGS = resource([field("id", "string")]);

describe("record key segments", () => {
  it("should_write_a_composite_key_as_readable_parts_joined_by_a_tilde", () => {
    const id = JSON.stringify([ORG, USER]);

    expect(idSegment(MEMBERSHIPS, id)).toBe(`${ORG}~${USER}`);
  });

  it("should_read_the_readable_parts_back_into_the_same_key", () => {
    const id = JSON.stringify([ORG, USER]);

    expect(idOfSegment(MEMBERSHIPS, idSegment(MEMBERSHIPS, id))).toBe(id);
  });

  it("should_round_trip_numeric_parts_as_numbers", () => {
    const id = JSON.stringify([42, 3]);

    expect(idSegment(LINES, id)).toBe("42~3");
    expect(idOfSegment(LINES, "42~3")).toBe(id);
  });

  it("should_round_trip_parts_that_contain_the_separator_or_escapes", () => {
    for (const parts of [
      ["a~b", "c"],
      ["100%", "%7E"],
      ["", "x"],
      ["ü/ß ?#", "~~"],
    ]) {
      const id = JSON.stringify(parts);

      expect(idOfSegment(MEMBERSHIPS, idSegment(MEMBERSHIPS, id))).toBe(id);
    }
  });

  it("should_still_read_an_old_link_that_holds_the_raw_key", () => {
    const id = JSON.stringify([ORG, USER]);

    expect(idOfSegment(MEMBERSHIPS, id)).toBe(id);
  });

  it("should_leave_single_keys_and_malformed_values_as_they_are", () => {
    expect(idSegment(TAGS, "a~b")).toBe("a~b");
    expect(idOfSegment(TAGS, "a~b")).toBe("a~b");
    expect(idSegment(MEMBERSHIPS, "not json")).toBe("not json");
    expect(idSegment(MEMBERSHIPS, JSON.stringify([ORG]))).toBe(JSON.stringify([ORG]));
    expect(idOfSegment(MEMBERSHIPS, "only-one-part")).toBe("only-one-part");
  });
});
