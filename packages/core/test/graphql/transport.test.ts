import { WIDGET } from "./response-fixture.js";
import { responseFixture } from "./response-fixture.js";
import { QUERY } from "./fixture.js";
import { required } from "./fixture.js";
import { describe, expect, it } from "vitest";
import { createGraphqlAdapter } from "../../src/graphql/adapter.js";
import { introspectGraphql } from "../../src/graphql/introspect.js";
import { introspectGraphqlEndpoint } from "../../src/graphql/live.js";
import { graphqlError } from "../../src/graphql/errors.js";
import { ENDPOINT, SDL, graphqlFixture } from "./fixture.js";

const generated = introspectGraphql(SDL, { endpoint: ENDPOINT });
const resource = required(generated.config.resources.find((r) => r.name === "regions"));
function setup(fetch: typeof globalThis.fetch, options = {}) {
  return createGraphqlAdapter(generated.config, {
    metadata: generated.metadata,
    fetch,
    ...options,
  });
}

describe("GraphQL transport", () => {
  it("should_introspect_endpoint_when_auth_callbacks_are_supplied", async () => {
    const fixture = graphqlFixture();
    const result = await introspectGraphqlEndpoint({
      endpoint: ENDPOINT,
      fetch: fixture.fetch,
      headers: () => ({ Authorization: "Bearer test" }),
    });
    expect(result).toEqual(generated);
  });

  it.each([
    [401, "unauthorized", "answered"],
    [403, "forbidden", "answered"],
    [422, "validation", "answered"],
    [500, "server", "answered"],
    [502, "server", "sent"],
    [504, "server", "sent"],
  ])("should_map_http_status_when_server_returns_%s", async (status, kind, delivery) => {
    const adapter = setup(async () => new Response("failure", { status: Number(status) }));
    await expect(adapter.get(resource, "r1")).rejects.toMatchObject({ kind, status, delivery });
  });

  it("should_report_sent_when_execution_or_response_is_uncertain", async () => {
    for (const response of [
      new Response("invalid json"),
      Response.json({}),
      Response.json({ data: { r0: {} } }),
      Response.json({ errors: [{ message: "Resolver failed", path: ["r0"] }], data: { r0: null } }),
    ]) {
      await expect(setup(async () => response).get(resource, "r1")).rejects.toMatchObject({
        kind: "server",
        delivery: "sent",
      });
    }
  });

  it("should_preserve_error_paths_when_domain_failures_are_typed", () => {
    expect(
      graphqlError(
        [
          { message: "Required", path: ["input", "stops", 0, "name"], code: "VALIDATION" },
          { message: "Too short", field: "stops.0.name", code: "VALIDATION" },
          { message: "Review trip", code: "VALIDATION" },
        ],
        true,
      ),
    ).toMatchObject({
      kind: "validation",
      delivery: "answered",
      fieldErrors: { "stops.0.name": ["Required", "Too short"] },
      formError: "Review trip",
    });
    for (const [code, kind] of [
      ["FORBIDDEN", "forbidden"],
      ["NOT_FOUND", "notFound"],
      ["CONFLICT", "conflict"],
      ["INVALID_TRANSITION", "conflict"],
      ["UNAUTHENTICATED", "unauthorized"],
    ]) {
      expect(graphqlError([{ message: "Denied", extensions: { code } }])).toMatchObject({
        kind,
        delivery: "answered",
      });
    }
  });

  it("should_carry_the_first_code_when_several_errors_carry_codes", () => {
    expect(
      graphqlError([
        { message: "Stale", extensions: { code: "CONFLICT" } },
        { message: "Again", code: "VALIDATION" },
      ])?.code,
    ).toBe("CONFLICT");
  });

  it("should_reject_before_sending_when_aborted_or_preparation_fails", async () => {
    let requests = 0;
    const adapter = setup(async () => {
      requests++;
      return Response.json({});
    });
    await expect(
      adapter.get(resource, "r1", { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ kind: "network", delivery: "notSent" });
    const broken = setup(
      async () => {
        requests++;
        return Response.json({});
      },
      {
        headers: () => {
          throw new Error("No session");
        },
      },
    );
    await expect(broken.get(resource, "r1")).rejects.toMatchObject({ delivery: "notSent" });
    expect(requests).toBe(0);
  });

  it("should_report_sent_when_abort_follows_dispatch", async () => {
    const controller = new AbortController();
    const adapter = setup(async (_url, init) => {
      controller.abort();
      init?.signal?.throwIfAborted();
      return Response.json({});
    });
    await expect(adapter.get(resource, "r1", { signal: controller.signal })).rejects.toMatchObject({
      kind: "network",
      delivery: "sent",
    });
  });

  it("should_share_recovery_when_requests_are_unauthorized_together", async () => {
    const fixture = graphqlFixture();
    let token = "expired";
    let recoveries = 0;
    const seen: string[] = [];
    const adapter = setup(
      async (url, init) => {
        const header = required(new Headers(init?.headers).get("authorization"));
        seen.push(header);
        return header === "Bearer expired"
          ? new Response(null, { status: 401 })
          : fixture.fetch(url, init);
      },
      {
        headers: () => ({ Authorization: `Bearer ${token}` }),
        recover: async () => {
          recoveries++;
          await Promise.resolve();
          token = "fresh";
          return true;
        },
      },
    );
    expect(
      (await Promise.all([adapter.get(resource, "r1"), adapter.get(resource, "r2")])).map(
        (r) => r["id"],
      ),
    ).toEqual(["r1", "r2"]);
    expect(recoveries).toBe(1);
    expect(seen).toEqual(["Bearer expired", "Bearer expired", "Bearer fresh", "Bearer fresh"]);
  });
});

it("should_not_retry_mutation_when_unauthorized_error_follows_partial_execution", async () => {
  let recoveries = 0;
  const adapter = setup(
    async () =>
      Response.json({
        data: { r0: { node: { id: "created" } } },
        errors: [
          {
            message: "Nested field denied",
            path: ["r0", "node", "name"],
            extensions: { code: "UNAUTHENTICATED" },
          },
        ],
      }),
    {
      recover: async () => {
        recoveries++;
        return true;
      },
    },
  );
  await expect(adapter.create(resource, { name: "Faro", kind: "REGION" })).rejects.toMatchObject({
    kind: "unauthorized",
    delivery: "sent",
  });
  expect(recoveries).toBe(0);
});

it.each([
  { errors: [{ extensions: { code: "UNAUTHENTICATED" } }] },
  {
    errors: [
      { message: "Login required", extensions: { code: "UNAUTHENTICATED" } },
      { message: "Execution failed" },
    ],
  },
])("should_not_recover_mutation_when_error_outcome_is_uncertain_%j", async ({ errors }) => {
  let recoveries = 0;
  const adapter = setup(async () => Response.json({ errors }), {
    recover: async () => {
      recoveries++;
      return true;
    },
  });
  await expect(adapter.create(resource, { name: "Faro", kind: "REGION" })).rejects.toMatchObject({
    kind: "server",
    delivery: "sent",
  });
  expect(recoveries).toBe(0);
});

it("should_report_sent_when_payload_error_entries_are_malformed", () => {
  expect(graphqlError([{}], true)).toMatchObject({ kind: "server", delivery: "sent" });
});

it.each([200, 400])(
  "should_report_schema_drift_when_validation_fails_with_http_%s",
  async (status) => {
    const { adapter, resource } = responseFixture(
      SDL,
      {},
      {
        errors: [
          {
            message: "Cannot query field obsolete",
            extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
          },
        ],
      },
      status,
    );
    const result = adapter.create(resource("regions"), { name: "Test", kind: "COUNTRY" });
    await expect(result).rejects.not.toHaveProperty("formError");
    await expect(result).rejects.toMatchObject({
      kind: "server",
      delivery: "answered",
      message: expect.stringMatching(/schema.*drift.*introspect --refresh/i),
    });
  },
);

it("should_classify_cursor_error_when_server_rejects_stale_cursor", async () => {
  const { adapter, resource } = responseFixture(
    SDL,
    {},
    { errors: [{ message: "Cursor is invalid for this query", path: ["r0"] }] },
  );
  await expect(
    adapter.list(resource("regions"), {
      ...QUERY,
      page: { kind: "cursor", first: 1, after: "old" },
    }),
  ).rejects.toMatchObject({
    kind: "validation",
    delivery: "answered",
    fieldErrors: { after: ["Cursor is invalid for this query"] },
  });
});

it("should_report_forbidden_when_a_node_alias_denies_access", async () => {
  const adapter = setup(async () =>
    Response.json({
      data: { r0: null, r1: { __typename: "Region", id: "allowed" } },
      errors: [{ message: "No access", path: ["r0"], extensions: { code: "FORBIDDEN" } }],
    }),
  );
  await expect(adapter.getMany(resource, ["denied", "allowed"])).rejects.toMatchObject({
    kind: "forbidden",
    status: 403,
    delivery: "answered",
  });
});

it.each(["application/json", "application/graphql-response+json"])(
  "should_preserve_error_body_when_http_400_uses_%s",
  async (contentType) => {
    const adapter = setup(async () =>
      Response.json(
        { errors: [{ message: "Cannot query field obsolete" }] },
        { status: 400, headers: { "Content-Type": `${contentType}; charset=utf-8` } },
      ),
    );
    await expect(adapter.create(resource, { name: "Test", kind: "REGION" })).rejects.toMatchObject({
      kind: "server",
      status: 400,
      delivery: "answered",
      message: "Cannot query field obsolete",
    });
  },
);

it("should_report_schema_drift_when_http_400_uses_legacy_json", async () => {
  const adapter = setup(async () =>
    Response.json(
      {
        errors: [
          {
            message: "Cannot query field obsolete",
            extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
          },
        ],
      },
      { status: 400 },
    ),
  );
  await expect(adapter.create(resource, { name: "Test", kind: "REGION" })).rejects.toMatchObject({
    kind: "server",
    status: 400,
    delivery: "answered",
    message: expect.stringContaining("introspect --refresh"),
  });
});

it("should_strip_declared_argument_when_user_error_has_a_path", async () => {
  const { adapter, operation } = responseFixture(
    WIDGET,
    {},
    {
      data: { r0: { errors: [{ message: "Name taken", field: "patch.name" }], userErrors: [] } },
    },
  );
  await expect(
    adapter.invoke(operation("renameWidget"), { body: { patch: { name: "Taken" } } }),
  ).rejects.toMatchObject({ fieldErrors: { name: ["Name taken"] } });
});
