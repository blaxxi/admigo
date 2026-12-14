import { expect, it } from "vitest";
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { queryParams } from "../../src/postgrest/query.js";
import { decodeRows, identity, keyFilter } from "../../src/postgrest/keys.js";
import { responseError } from "../../src/postgrest/errors.js";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import type { Query } from "../../src/model/index.js";

const inferred = introspectPostgrest(spec, { baseUrl: "https://example.test" });
const labels = inferred.config.resources.find((r) => r.name === "labels")!;
const query: Query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 10 } };

it.each(["wfts", "plfts", "phfts", "fts"] as const)(
  "should_encode_%s_when_search_mode_is_explicit",
  (mode) => {
    expect(
      queryParams(
        labels,
        { ...query, search: "design review" },
        { search: { field: "name", mode } },
      ).get("name"),
    ).toBe(`${mode}.design review`);
  },
);
it("should_preserve_json_encoding_when_using_serialized_field_metadata", () => {
  const profiles = inferred.config.resources.find((r) => r.name === "profiles")!;
  const shaped = {
    ...profiles,
    fields: profiles.fields.map((f) =>
      f.name === "socials" ? { ...f, type: "list" as const, filterOps: ["contains" as const] } : f,
    ),
  };
  expect(
    queryParams(
      shaped,
      { ...query, filters: [{ field: "socials", op: "contains", value: [{ site: "test" }] }] },
      {},
    ).get("socials"),
  ).toBe('cs.[{"site":"test"}]');
});
it("should_send_excluded_values_as_not_in", () => {
  const shaped = {
    ...labels,
    fields: labels.fields.map((f) =>
      f.name === "name" ? { ...f, filterOps: ["notIn" as const] } : f,
    ),
  };
  expect(
    queryParams(
      shaped,
      { ...query, filters: [{ field: "name", op: "notIn", value: ["bug", "chore"] }] },
      {},
    ).get("name"),
  ).toBe('not.in.("bug","chore")');
});
it("should_normalize_composite_uuid_ids_when_case_differs", () => {
  const r = inferred.config.resources.find((r) => r.name === "memberships")!;
  const lower = '["abcdef01-1234-4000-8000-000000000001","abcdef02-1234-4000-8000-000000000002"]';
  expect(identity(r, {}, lower.toUpperCase())).toBe(identity(r, {}, lower));
  const values = JSON.parse(lower) as string[];
  expect(
    decodeRows([{ organization_id: values[0], user_id: values[1] }], r, {})[0]?.[r.idField],
  ).toBe(lower);
  expect(keyFilter(r, {}, [lower], true).get("not.or")).toContain('organization_id.eq."abcdef01');
});
it.each([0, 2, 10, 100])("should_classify_singular_responses_when_the_count_is_%s", (count) => {
  expect(
    responseError(406, { code: "PGRST116", details: `The result contains ${count} rows` }).kind,
  ).toBe(count ? "server" : "notFound");
});
