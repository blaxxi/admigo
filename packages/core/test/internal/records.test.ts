import { describe, expect, it } from "vitest";
import { readField } from "../../src/internal/field-path.js";
import { readProperty, propertyPathSchema } from "../../src/internal/property-path.js";
import { redact } from "../../src/internal/redact.js";
import { readConstraints } from "../../src/internal/schema-constraints.js";
import { withoutUndefined } from "../../src/internal/defined.js";
import { ownEntry } from "../../src/internal/own-entry.js";
import { AdminError } from "../../src/errors.js";

const ORDER = {
  id: 7,
  customer: { name: "Ada" },
  lines: [{ sku: "A-1" }, { sku: "B-2" }],
  "total.net": 40,
};

describe("readField", () => {
  it("should_read_a_flat_key_before_a_dotted_path", () => {
    expect(readField(ORDER, "total.net")).toEqual({ each: false, values: [40] });
  });

  it("should_follow_a_dotted_path_into_nested_objects", () => {
    expect(readField(ORDER, "customer.name")).toEqual({ each: false, values: ["Ada"] });
  });

  it("should_read_every_item_when_the_path_walks_a_list", () => {
    expect(readField(ORDER, "lines[].sku")).toEqual({ each: true, values: ["A-1", "B-2"] });
  });

  it("should_read_an_item_by_its_position", () => {
    expect(readField(ORDER, "lines.1.sku")).toEqual({ each: false, values: ["B-2"] });
  });

  it("should_count_the_items_of_a_list_when_the_path_starts_with_a_hash", () => {
    expect(readField(ORDER, "#lines")).toEqual({ each: false, values: [2] });
  });

  it.each(["customer.email", "lines.x.sku", "#customer", "id.toString"])(
    "should_read_nothing_for_the_missing_path_%j",
    (path) => {
      expect(readField(ORDER, path).values).toEqual([undefined]);
    },
  );

  it("should_read_no_items_when_the_walked_value_is_not_a_list", () => {
    expect(readField(ORDER, "customer[].name")).toEqual({ each: true, values: [] });
  });
});

describe("property paths", () => {
  it.each(["data.items", "items[0]", "a\\.b"])("should_accept_%j", (path) => {
    expect(propertyPathSchema.safeParse(path).success).toBe(true);
  });

  it.each(["", "items[x"])("should_reject_%j", (path) => {
    expect(propertyPathSchema.safeParse(path).success).toBe(false);
  });

  it("should_read_a_value_by_a_property_path", () => {
    expect(readProperty({ data: { items: [1, 2] } }, "data.items[1]")).toBe(2);
  });

  it("should_throw_an_admin_error_when_the_path_is_invalid", () => {
    expect(() => readProperty({}, "items[x")).toThrow(AdminError);
  });
});

describe("redact", () => {
  it("should_return_the_same_record_when_no_paths_are_hidden", () => {
    expect(redact(ORDER, undefined)).toBe(ORDER);
    expect(redact(ORDER, [])).toBe(ORDER);
  });

  it("should_drop_nested_keys_in_every_list_item_without_changing_the_input", () => {
    const record = { id: 1, owner: { token: "x", name: "Ada" }, keys: [{ secret: "a", id: 2 }] };

    expect(redact(record, ["owner.token", "keys.secret"])).toEqual({
      id: 1,
      owner: { name: "Ada" },
      keys: [{ id: 2 }],
    });
    expect(record.owner.token).toBe("x");
  });

  it("should_leave_the_record_alone_when_a_path_is_missing", () => {
    expect(redact({ id: 1 }, ["owner.token"])).toEqual({ id: 1 });
  });
});

describe("readConstraints", () => {
  it("should_read_numeric_and_text_constraints", () => {
    expect(
      readConstraints({ minLength: 2, maxLength: 9, pattern: "^a", uniqueItems: true, title: "x" }),
    ).toEqual({ minLength: 2, maxLength: 9, pattern: "^a", uniqueItems: true });
  });

  it("should_read_a_numeric_exclusive_bound_and_keep_the_inclusive_one", () => {
    expect(readConstraints({ minimum: 0, exclusiveMinimum: 1 })).toEqual({
      minimum: 0,
      exclusiveMinimum: 1,
    });
  });

  it("should_move_a_bound_to_exclusive_when_the_schema_uses_the_boolean_form", () => {
    expect(readConstraints({ maximum: 10, exclusiveMaximum: true })).toEqual({
      exclusiveMaximum: 10,
    });
  });

  it("should_read_nothing_when_the_schema_has_no_constraints", () => {
    expect(readConstraints({ type: "string", minLength: "2" })).toBeUndefined();
  });
});

describe("small record helpers", () => {
  it("should_drop_undefined_entries_and_keep_null", () => {
    expect(withoutUndefined({ a: 1, b: undefined, c: null })).toEqual({ a: 1, c: null });
  });

  it("should_read_own_entries_only", () => {
    const record: Record<string, number> = { size: 3 };

    expect(ownEntry(record, "size")).toBe(3);
    expect(ownEntry(record, "toString")).toBeUndefined();
    expect(ownEntry(undefined, "size")).toBeUndefined();
  });
});
