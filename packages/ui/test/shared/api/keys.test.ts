import { createQuery } from "@admigo/core";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { keys } from "../../../src/shared/api";

const RESOURCE = "products";
const ID = 7;
const MODE = "update";
const RULES = { name: { required: true } };

function seeded(): QueryClient {
  const client = new QueryClient();
  client.setQueryData(keys.record(RESOURCE, ID), { id: ID });
  client.setQueryData(keys.rules(RESOURCE, ID, MODE), RULES);
  client.setQueryData(keys.rules(RESOURCE, undefined, "create"), RULES);
  client.setQueryData(keys.list(RESOURCE, createQuery()), []);
  return client;
}

function invalidated(client: QueryClient): string[] {
  return client
    .getQueryCache()
    .getAll()
    .filter((query) => query.state.isInvalidated)
    .map((query) => JSON.stringify(query.queryKey));
}

describe("query keys", () => {
  it("should_invalidate_rules_when_record_key_is_invalidated", async () => {
    const client = seeded();

    await client.invalidateQueries({ queryKey: keys.record(RESOURCE, ID) });

    expect(invalidated(client)).toEqual([
      JSON.stringify(keys.record(RESOURCE, ID)),
      JSON.stringify(keys.rules(RESOURCE, ID, MODE)),
    ]);
  });

  it("should_invalidate_everything_of_resource_when_all_key_is_invalidated", async () => {
    const client = seeded();

    await client.invalidateQueries({ queryKey: keys.all(RESOURCE) });

    expect(invalidated(client)).toHaveLength(client.getQueryCache().getAll().length);
  });

  it("should_match_record_key_when_id_is_number_or_string", () => {
    const fromRoute = keys.record(RESOURCE, String(ID));

    const fromRecord = keys.record(RESOURCE, ID);

    expect(fromRoute).toEqual(fromRecord);
  });
});
