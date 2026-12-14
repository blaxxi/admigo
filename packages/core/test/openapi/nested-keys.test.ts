import { describe, expect, it } from "vitest";
import { createRestAdapter } from "../../src/openapi/index.js";
import { createQuery } from "../../src/query/create.js";
import { makeResource } from "../factories.js";
import { fakeFetch, jsonResponse } from "../fake-fetch.js";

const SOURCE_ID = 9;
const REVISION_ID = 14;
const parent = makeResource({ name: "sources", path: "/sources" });
const child = makeResource({
  name: "sources-revisions",
  path: "/sources/{source}/revisions",
  idField: "_key",
  key: ["source.id", "id"],
});
const operation = {
  id: "sources.revisions",
  method: "get",
  path: "/sources/{source}/revisions",
  label: "Revisions",
  tags: [],
  params: [],
  resource: "sources",
  scope: "member",
} as const;
const relation = {
  name: "revisions",
  kind: "hasMany",
  label: "Revisions",
  resource: "sources-revisions",
  foreignKey: "source.id",
  operationId: operation.id,
} as const;

function adapterWith(rows: readonly Record<string, unknown>[]) {
  const fake = fakeFetch({
    [`GET https://api.test/sources/${SOURCE_ID}/revisions?page=1&per_page=25`]: () =>
      jsonResponse({ data: rows }),
  });
  return createRestAdapter(
    {
      dataSource: { kind: "rest", baseUrl: "https://api.test" },
      operations: [operation],
      resources: [parent, child],
    },
    { fetch: fake.fetch },
  );
}

describe("nested record keys", () => {
  it("should_fill_the_parent_part_of_a_key_from_the_route_when_rows_leave_it_out", async () => {
    const adapter = adapterWith([{ id: REVISION_ID, number: 3 }]);

    const result = await adapter.listRelated({
      parent,
      parentId: SOURCE_ID,
      child,
      relation,
      query: createQuery(),
    });

    expect(result.items[0]?.["_key"]).toBe(JSON.stringify([SOURCE_ID, REVISION_ID]));
  });

  it("should_keep_the_parent_part_a_row_already_carries", async () => {
    const adapter = adapterWith([{ id: REVISION_ID, source: { id: 3 } }]);

    const result = await adapter.listRelated({
      parent,
      parentId: SOURCE_ID,
      child,
      relation,
      query: createQuery(),
    });

    expect(result.items[0]?.["_key"]).toBe(JSON.stringify([3, REVISION_ID]));
  });
});
