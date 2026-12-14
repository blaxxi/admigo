import { describe, expect, it } from "vitest";
import { parseSearch, stringifySearch } from "../../src/app/router/search";

const REPEATED = "?a=1&a=2&b=x";
const PAGE = 2;

describe("search params", () => {
  it("should_keep_repeated_keys_when_round_tripping", () => {
    const search = parseSearch(REPEATED);

    const text = stringifySearch(search);

    expect(search).toEqual({ a: ["1", "2"], b: "x" });
    expect(text).toBe(REPEATED);
  });

  it("should_write_numbers_and_booleans_as_text_when_stringifying", () => {
    const search = { page: PAGE, archived: false, ids: [1, 2] };

    const text = stringifySearch(search);

    expect(text).toBe("?page=2&archived=false&ids=1&ids=2");
  });

  it("should_drop_empty_values_when_stringifying", () => {
    const search = { page: undefined, filter: null, sort: "name" };

    const text = stringifySearch(search);

    expect(text).toBe("?sort=name");
  });
});
