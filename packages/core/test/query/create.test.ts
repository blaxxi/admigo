import { describe, expect, it } from "vitest";
import { createQuery } from "../../src/query/create.js";
import type { Page, Query } from "../../src/model/index.js";

describe("createQuery", () => {
  it("should_apply_defaults_when_query_is_empty", () => {
    const expected: Query = {
      filters: [],
      sort: [],
      page: { kind: "offset", page: 1, perPage: 25 },
    };

    const query = createQuery();

    expect(query).toEqual(expected);
  });

  it("should_keep_given_page_when_cursor_page_passed", () => {
    const page: Page = { kind: "cursor", first: 50 };

    const query = createQuery({ page });

    expect(query.page).toEqual(page);
  });

  it("should_keep_default_page_when_page_is_explicitly_undefined", () => {
    const expected = createQuery().page;

    const query = createQuery({ page: undefined });

    expect(query.page).toEqual(expected);
  });
});
