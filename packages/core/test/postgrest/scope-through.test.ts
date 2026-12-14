import { describe, expect, it } from "vitest";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { createPostgrestAdapter } from "../../src/postgrest/adapter.js";
import type { Query } from "../../src/model/index.js";
import type { PostgrestAdapterOptions } from "../../src/postgrest/types.js";

const ORG = "org-1";
const PERSON = "person-1";
const ALIAS = "memberships_tenant";
const OUTSIDE = 1;
const inferred = introspectPostgrest(spec, { baseUrl: "https://postgrest.test" });
const named = (name: string) => inferred.config.resources.find((r) => r.name === name)!;
const profiles = named("profiles");
const memberships = named("memberships");
const config = { ...inferred.config, resources: [profiles, memberships] };
const query: Query = { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 10 } };
const SCOPE = {
  kind: "filter" as const,
  field: "organization_id",
  value: ORG,
  resources: { profiles: { through: "memberships" } },
};

function rows(data: unknown[], total = data.length): Response {
  const range = data.length === 0 ? "*" : `0-${data.length - 1}`;
  return Response.json(data, { headers: { "Content-Range": `${range}/${total}` } });
}

function setup(
  respond: (request: Request) => Response,
  scope: PostgrestAdapterOptions["scope"] = SCOPE,
) {
  const requests: Request[] = [];
  const adapter = createPostgrestAdapter(config, {
    scope,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request.clone());
      return respond(request);
    },
  });
  return { adapter, requests };
}

describe("tenant scope through a linking resource", () => {
  it("should_list_only_records_linked_to_the_tenant_and_strip_the_join", async () => {
    const { adapter, requests } = setup(() =>
      rows([{ id: PERSON, name: "Lucia", [ALIAS]: [{ organization_id: ORG }] }]),
    );

    const result = await adapter.list(profiles, query);

    expect(result.items).toEqual([{ id: PERSON, name: "Lucia" }]);
    const params = new URL(requests[0]!.url).searchParams;
    expect(params.get("select")).toBe(`*,${ALIAS}:memberships!inner(organization_id)`);
    expect(params.getAll(`${ALIAS}.organization_id`)).toEqual([`eq.${ORG}`]);
    expect(params.has("organization_id")).toBe(false);
  });

  it("should_scope_a_single_record_read_the_same_way", async () => {
    const { adapter, requests } = setup(() =>
      rows([{ id: PERSON, [ALIAS]: [{ organization_id: ORG }] }]),
    );

    expect(await adapter.get(profiles, PERSON)).toEqual({ id: PERSON });
    const params = new URL(requests[0]!.url).searchParams;
    expect(params.getAll(`${ALIAS}.organization_id`)).toEqual([`eq.${ORG}`]);
  });

  it("should_refuse_a_write_to_a_record_outside_the_tenant_before_sending_it", async () => {
    const { adapter, requests } = setup((request) =>
      request.method === "GET" ? rows([], OUTSIDE) : rows([]),
    );

    await expect(adapter.update(profiles, PERSON, { name: "Other" })).rejects.toMatchObject({
      kind: "forbidden",
      delivery: "notSent",
    });
    expect(requests.map((request) => request.method)).toEqual(["GET"]);
    const params = new URL(requests[0]!.url).searchParams;
    expect(params.get("select")).toBe(`${ALIAS}:memberships()`);
    expect(params.get(ALIAS)).toBe("is.null");
  });

  it("should_write_a_record_inside_the_tenant_without_a_tenant_column", async () => {
    const { adapter, requests } = setup((request) =>
      request.method === "GET" ? rows([], 0) : rows([{ id: PERSON, name: "Lucia" }]),
    );

    await adapter.update(profiles, PERSON, { name: "Lucia" });

    const patch = requests.find((request) => request.method === "PATCH")!;
    expect(new URL(patch.url).searchParams.has(`${ALIAS}.organization_id`)).toBe(false);
    expect(await patch.json()).toEqual({ name: "Lucia" });
  });

  it.each([
    ["an unknown linking resource", { profiles: { through: "teams" } }],
    [
      "a linking resource without a tenant column",
      { profiles: { through: "memberships" }, memberships: null },
    ],
  ])("should_refuse_%s", (_, resources) => {
    expect(() => createPostgrestAdapter(config, { scope: { ...SCOPE, resources } })).toThrow(
      /tenant scope/i,
    );
  });
});
