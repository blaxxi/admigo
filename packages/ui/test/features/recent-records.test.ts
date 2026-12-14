import { describe, expect, it } from "vitest";
import { parseRecent, withRecent } from "../../src/features/search-global/model/recent";

const LIMIT = 8;

describe("recent records", () => {
  it("should_put_the_opened_record_first_without_repeating_it", () => {
    const list = [
      { resource: "orders", id: "1" },
      { resource: "products", id: "2" },
    ];

    expect(withRecent(list, { resource: "products", id: "2" })).toEqual([
      { resource: "products", id: "2" },
      { resource: "orders", id: "1" },
    ]);
  });

  it("should_keep_the_latest_eight", () => {
    const list = Array.from({ length: LIMIT }, (_, index) => ({
      resource: "orders",
      id: String(index),
    }));

    const next = withRecent(list, { resource: "orders", id: "new" });

    expect(next).toHaveLength(LIMIT);
    expect(next[0]).toEqual({ resource: "orders", id: "new" });
    expect(next.at(-1)).toEqual({ resource: "orders", id: "6" });
  });

  it("should_drop_malformed_entries_from_storage", () => {
    expect(parseRecent([{ resource: "orders", id: "1" }, { resource: 2 }, "x", null])).toEqual([
      { resource: "orders", id: "1" },
    ]);
    expect(parseRecent("garbage")).toEqual([]);
  });
});
