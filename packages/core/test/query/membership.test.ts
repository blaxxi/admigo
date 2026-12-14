import { describe, expect, it } from "vitest";
import { createQuery } from "../../src/query/create.js";
import { parseQuery, serializeQuery } from "../../src/query/url.js";
import { FILTER_OPS } from "../../src/model/index.js";
import { makeField, makeResource } from "../factories.js";

const TAG = 7;
const LABEL = "00000000-0000-4000-8000-0000000000c1";

const resource = makeResource({
  fields: [
    makeField({ name: "id", type: "integer" }),
    makeField({ name: "title", type: "string" }),
    makeField({ name: "tags", type: "list", items: makeField({ name: "tag", type: "object" }) }),
  ],
});

describe("membership filters in the URL", () => {
  it("should_list_the_membership_operators_among_the_filter_operators", () => {
    expect(FILTER_OPS).toEqual(expect.arrayContaining(["hasAny", "hasAll", "hasNone"]));
  });

  it.each(["hasAny", "hasAll", "hasNone"] as const)(
    "should_round_trip_a_%s_filter_on_a_list_field",
    (op) => {
      const query = createQuery({ filters: [{ field: "tags", op, value: [TAG, LABEL] }] });

      const params = serializeQuery(query);
      const parsed = parseQuery(params, resource);

      expect(params.getAll(`f.tags.${op}`)).toEqual([String(TAG), LABEL]);
      expect(parsed).toEqual({ query, dropped: [] });
    },
  );

  it("should_drop_a_membership_filter_on_a_field_that_is_not_a_list", () => {
    const parsed = parseQuery(new URLSearchParams("f.title.hasAny=a"), resource);

    expect(parsed.dropped).toEqual(["f.title.hasAny"]);
    expect(parsed.query.filters).toEqual([]);
  });

  it("should_drop_a_membership_filter_without_values", () => {
    const parsed = parseQuery(new URLSearchParams("f.tags.hasAny="), resource);

    expect(parsed.dropped).toEqual(["f.tags.hasAny"]);
  });
});
