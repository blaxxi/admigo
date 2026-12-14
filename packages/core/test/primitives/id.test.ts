import { describe, expect, it } from "vitest";
import { compositeKeyParts, isId } from "../../src/primitives/index.js";

describe("isId", () => {
  it.each([7, 0, "7", "ord_1"])("should_accept_%j_as_a_record_id", (value) => {
    expect(isId(value)).toBe(true);
  });

  it.each([undefined, null, "", true, {}, ["7"]])("should_reject_%j_as_a_record_id", (value) => {
    expect(isId(value)).toBe(false);
  });
});

describe("compositeKeyParts", () => {
  it("should_read_every_part_when_the_id_holds_several_keys", () => {
    expect(compositeKeyParts(JSON.stringify(["acme", 7]))).toEqual(["acme", 7]);
  });

  it.each([7, "7", "acme", '["acme"]', '["acme",null]', '["acme"', "[acme]"])(
    "should_read_nothing_when_the_id_is_%j",
    (id) => {
      expect(compositeKeyParts(id)).toBeUndefined();
    },
  );
});
