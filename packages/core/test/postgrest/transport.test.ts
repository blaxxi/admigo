import { describe, expect, it } from "vitest";
import spec from "../fixtures/teamflow.postgrest.json" with { type: "json" };
import { introspectPostgrest } from "../../src/postgrest/introspect.js";
import { createPostgrestAdapter } from "../../src/postgrest/adapter.js";
import type { PostgrestAdapterOptions } from "../../src/postgrest/types.js";
import { responseError } from "../../src/postgrest/errors.js";

const result = introspectPostgrest(spec, { baseUrl: "https://teamflow.test" });
const tasks = result.config.resources.find((r) => r.name === "tasks")!;
const query = { filters: [], sort: [], page: { kind: "offset" as const, page: 1, perPage: 10 } };
const rlsOnlyResources = Object.fromEntries(
  result.config.resources
    .filter((r) => !r.fields.some((f) => f.name === "organization_id"))
    .map((r) => [r.name, null]),
);
const adapter = (options: PostgrestAdapterOptions) =>
  createPostgrestAdapter(result.config, options);

describe("PostgREST errors and session recovery", () => {
  it.each([
    ["23505", 409, "conflict"],
    ["23503", 409, "conflict"],
    ["23514", 400, "validation"],
    ["23502", 400, "validation"],
    ["42501", 403, "forbidden"],
    ["42501", 401, "unauthorized"],
    ["PGRST301", 401, "unauthorized"],
    ["PGRST202", 404, "notFound"],
    ["PGRST100", 400, "unsupported"],
    ["PGRST123", 400, "unsupported"],
    ["PGRST000", 503, "server"],
  ])("should_map_%s_when_database_rejects_request", (code, status, kind) => {
    expect(responseError(Number(status), { code, message: "Rejected" }, tasks)).toMatchObject({
      kind,
      status,
      delivery: "answered",
      ...(kind === "validation" && { formError: "Rejected" }),
    });
  });
  it("should_carry_the_database_code", () => {
    expect(responseError(409, { code: "23505", message: "Taken" }, tasks).code).toBe("23505");
  });
  it("should_assign_field_errors_when_constraint_names_known_columns", () => {
    expect(
      responseError(
        409,
        { code: "23505", message: "Unique title", details: "Key (title)=(demo) already exists." },
        tasks,
      ).fieldErrors,
    ).toEqual({ title: ["Unique title"] });
    expect(
      responseError(
        400,
        { code: "23514", message: 'violates check constraint "tasks_status_check"' },
        tasks,
      ).fieldErrors,
    ).toHaveProperty("status");
    expect(responseError(502, "Bad gateway").delivery).toBe("sent");
  });
  it("should_share_refresh_when_concurrent_requests_return_401", async () => {
    let session = { access_token: "old", refresh_token: "refresh" };
    let refreshes = 0;
    const a = adapter({
      gotrue: {
        url: "https://auth.test",
        getSession: () => session,
        setSession: (next) => {
          session = next;
        },
      },
      fetch: async (input, init) => {
        const req = new Request(input, init);
        if (req.url.startsWith("https://auth.test")) {
          refreshes++;
          expect(await req.json()).toEqual({ refresh_token: "refresh" });
          return Response.json({ access_token: "new", refresh_token: "rotated" });
        }
        return req.headers.get("Authorization") === "Bearer new"
          ? Response.json([{ id: "t1" }], { headers: { "Content-Range": "0-0/1" } })
          : Response.json({ code: "PGRST301", message: "Expired" }, { status: 401 });
      },
    });
    await Promise.all([a.get(tasks, "t1"), a.get(tasks, "t1")]);
    expect(refreshes).toBe(1);
    expect(session.refresh_token).toBe("rotated");
  });
  it("should_stop_retrying_when_recovered_session_returns_401", async () => {
    let recoveries = 0;
    let calls = 0;
    const a = adapter({
      headers: () => ({ Authorization: "Bearer token" }),
      recover: async () => {
        recoveries++;
        return true;
      },
      fetch: async () => {
        calls++;
        return Response.json({ message: "No" }, { status: 401 });
      },
    });
    await expect(a.get(tasks, "t1")).rejects.toMatchObject({
      kind: "unauthorized",
      delivery: "answered",
    });
    expect(calls).toBe(2);
    expect(recoveries).toBe(1);
  });
  it("should_preserve_original_error_when_refresh_fails", async () => {
    const a = adapter({
      recover: async () => {
        throw new Error("Refresh failed");
      },
      fetch: async () => Response.json({ code: "PGRST301", message: "Expired" }, { status: 401 }),
    });
    await expect(a.update!(tasks, "t1", {})).rejects.toMatchObject({
      kind: "unauthorized",
      delivery: "answered",
    });
  });
  it("should_classify_delivery_when_request_fails", async () => {
    const badHeaders = adapter({
      headers: () => {
        throw new Error("No session");
      },
    });
    await expect(badHeaders.get(tasks, "t1")).rejects.toMatchObject({ delivery: "notSent" });
    const invalidJson = adapter({ fetch: async () => new Response("invalid") });
    await expect(invalidJson.update!(tasks, "t1", {})).rejects.toMatchObject({
      kind: "server",
      delivery: "sent",
    });
    const a = adapter({
      fetch: async () => {
        throw new TypeError("Connection reset");
      },
    });
    await expect(a.update!(tasks, "t1", {})).rejects.toMatchObject({
      kind: "network",
      delivery: "sent",
    });
  });
  it("should_report_sent_when_cancelled_after_dispatch", async () => {
    let sent!: () => void;
    const dispatched = new Promise<void>((resolve) => {
      sent = resolve;
    });
    const controller = new AbortController();
    const a = adapter({
      fetch: async (_input, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
          sent();
        }),
    });
    const pending = a.get(tasks, "t1", { signal: controller.signal });
    const checked = expect(pending).rejects.toMatchObject({ kind: "network", delivery: "sent" });
    await dispatched;
    controller.abort();
    await checked;
  });
});

describe("PostgREST tenant scope", () => {
  it("should_protect_scope_header_when_call_headers_collide", async () => {
    const observed: Request[] = [];
    const a = adapter({
      scope: { kind: "header", name: "X-Organization", value: "org" },
      fetch: async (input, init) => {
        observed.push(new Request(input, init));
        return Response.json([{ id: "t1" }]);
      },
    });
    await a.list(tasks, query, { meta: { headers: { "X-Organization": "other" } } });
    await a.create!(tasks, {});
    await a.invoke!(result.config.operations[0]!, {
      headers: { "X-Organization": "other" },
      body: { p_token: "t" },
    });
    expect(observed.map((r) => r.headers.get("X-Organization"))).toEqual(["org", "org", "org"]);
  });
  it("should_apply_scope_when_filter_and_rpc_mappings_are_configured", async () => {
    const observed: Request[] = [];
    const a = adapter({
      scope: {
        kind: "filter",
        field: "organization_id",
        value: "org",
        resources: rlsOnlyResources,
        rpc: { usage_aggregates: "p_organization_id" },
      },
      fetch: async (input, init) => {
        observed.push(new Request(input, init));
        return Response.json([{ id: "t1" }]);
      },
    });
    await a.list(
      tasks,
      { ...query, filters: [{ field: "organization_id", op: "eq", value: "other" }] },
      { meta: { query: { organization_id: "eq.other" } } },
    );
    expect(new URL(observed[0]!.url).searchParams.getAll("organization_id")).toEqual([
      "eq.other",
      "eq.org",
    ]);
    await a.create!(tasks, { title: "New" });
    expect(await observed[1]!.json()).toEqual({ title: "New", organization_id: "org" });
    await expect(a.update!(tasks, "t1", { organization_id: "other" })).rejects.toMatchObject({
      kind: "forbidden",
      delivery: "notSent",
    });
    const op = result.config.operations.find((op) => op.id === "usage_aggregates")!;
    await a.invoke!(op, { body: { p_from: "2026-11-01", p_to: "2026-11-02" } });
    expect(await observed[2]!.json()).toMatchObject({ p_organization_id: "org" });
    await expect(
      a.invoke!(
        result.config.operations.find((op) => op.id === "accept_invitation")!,
        { body: { p_token: "t" } },
      ),
    ).rejects.toMatchObject({ kind: "unsupported", delivery: "notSent" });
  });
});

it.each(["getMany", "updateMany"] as const)(
  "should_capture_one_scope_when_%s_spans_chunks",
  async (method) => {
    let tenant = "one";
    const seen: (string | null)[] = [];
    const a = adapter({
      maxIdsPerRequest: 1,
      scope: {
        kind: "filter",
        field: "organization_id",
        value: () => tenant,
        resources: rlsOnlyResources,
      },
      fetch: async (input, init) => {
        const request = new Request(input, init);
        const params = new URL(request.url).searchParams;
        seen.push(params.get("organization_id"));
        tenant = "two";
        const ids = JSON.parse(`[${params.get("id")!.slice(4, -1)}]`) as string[];
        return Response.json(
          ids.map((id) => ({ id })),
          { headers: { "Content-Range": "0-0/1" } },
        );
      },
    });
    if (method === "getMany") await a.getMany(tasks, ["a", "b"]);
    else await a.updateMany(tasks, { kind: "ids", ids: ["a", "b"] }, { title: "Changed" });
    expect(seen).toEqual(["eq.one", "eq.one"]);
  },
);

describe("PostgREST transport protections", () => {
  it("should_protect_auth_and_protocol_headers_when_call_headers_collide", async () => {
    let observed!: Headers;
    const a = adapter({
      headers: () => ({ Authorization: "Bearer trusted" }),
      fetch: async (_url, init) => {
        observed = new Headers(init?.headers);
        return Response.json([{ id: "t1" }]);
      },
    });
    await a.list(tasks, query, {
      meta: {
        headers: {
          Authorization: "Bearer attacker",
          Range: "0-100000",
          Prefer: "count=planned",
          Accept: "text/csv",
          "Accept-Profile": "private",
          "X-Trace": "trace",
        },
      },
    });
    expect(observed.get("Authorization")).toBe("Bearer trusted");
    expect(observed.get("Range")).toBeNull();
    expect(observed.get("Prefer")).toBe("count=exact");
    expect(observed.get("Accept")).toBe("application/json");
    expect(observed.get("Accept-Profile")).toBeNull();
    expect(observed.get("X-Trace")).toBe("trace");
  });

  it("should_reject_unknown_scope_resource_when_adapter_is_created", () => {
    expect(() =>
      adapter({
        scope: {
          kind: "filter",
          field: "organization_id",
          value: "org",
          resources: { organisations: "id" },
        },
      }),
    ).toThrow(/Unknown resource/);
  });

  it("should_reject_missing_scope_column_when_adapter_is_created", () => {
    expect(() =>
      adapter({ scope: { kind: "filter", field: "missing_tenant", value: "org" } }),
    ).toThrow(/Tenant field/);
  });

  it("should_reject_unknown_scope_rpc_when_adapter_is_created", () => {
    expect(() =>
      adapter({
        scope: { kind: "filter", field: "organization_id", value: "org", rpc: { typo: "p_org" } },
      }),
    ).toThrow(/Unknown RPC/);
  });

  it("should_send_rpc_body_unchanged_when_the_rpc_is_declared_unscoped", async () => {
    const bodies: unknown[] = [];
    const a = adapter({
      scope: {
        kind: "filter",
        field: "organization_id",
        value: "org",
        resources: rlsOnlyResources,
        rpc: { organization_usage: null, usage_aggregates: "p_organization_id" },
      },
      fetch: async (input, init) => {
        bodies.push(await new Request(input, init).json());
        return Response.json([]);
      },
    });
    const usage = result.config.operations.find((op) => op.id === "organization_usage")!;
    await a.invoke!(usage, { body: { p_month: "2026-11-01" } });
    await a.invoke!(usage, { body: { p_month: "2026-11-01", organization_id: "other" } });
    expect(bodies).toEqual([
      { p_month: "2026-11-01" },
      { p_month: "2026-11-01", organization_id: "other" },
    ]);
  });

  it("should_reject_unknown_unscoped_rpc_when_adapter_is_created", () => {
    expect(() =>
      adapter({
        scope: { kind: "filter", field: "organization_id", value: "org", rpc: { typo: null } },
      }),
    ).toThrow(/Unknown RPC/);
  });

  it("should_reject_missing_rpc_argument_when_adapter_is_created", () => {
    expect(() =>
      adapter({
        scope: {
          kind: "filter",
          field: "organization_id",
          value: "org",
          rpc: { usage_aggregates: "missing" },
        },
      }),
    ).toThrow(/Tenant argument/);
  });

  it("should_read_rls_only_resources_when_no_tenant_is_chosen_yet", async () => {
    const profiles = result.config.resources.find((r) => r.name === "profiles")!;
    const observed: Request[] = [];
    const a = adapter({
      scope: {
        kind: "filter",
        field: "organization_id",
        value: () => "",
        resources: rlsOnlyResources,
      },
      fetch: async (url, init) => {
        observed.push(new Request(url, init));
        return Response.json([{ id: "p1" }], { headers: { "Content-Range": "0-0/1" } });
      },
    });
    await expect(a.list(profiles, query)).resolves.toMatchObject({ items: [{ id: "p1" }] });
    await expect(a.getMany(profiles, ["p1"])).resolves.toMatchObject({ missing: [] });
    await expect(a.list(tasks, query)).rejects.toMatchObject({
      kind: "unsupported",
      delivery: "notSent",
    });
    await expect(a.getMany(tasks, ["t1"])).rejects.toMatchObject({
      kind: "unsupported",
      delivery: "notSent",
    });
    expect(observed).toHaveLength(2);
  });

  it("should_scope_a_hidden_tenant_column_when_the_mapping_names_it", async () => {
    const hiddenTenant = {
      ...tasks,
      fields: tasks.fields.filter((field) => field.name !== "organization_id"),
    };
    const config = {
      ...result.config,
      resources: result.config.resources.map((r) => (r.name === "tasks" ? hiddenTenant : r)),
    };
    const observed: Request[] = [];
    const a = createPostgrestAdapter(config, {
      scope: {
        kind: "filter",
        field: "organization_id",
        value: "org",
        resources: { ...rlsOnlyResources, tasks: "organization_id" },
      },
      fetch: async (url, init) => {
        observed.push(new Request(url, init));
        return Response.json([{ id: "t1" }]);
      },
    });
    await a.list(hiddenTenant, query);
    await a.create!(hiddenTenant, { title: "New" });
    expect(new URL(observed[0]!.url).searchParams.get("organization_id")).toBe("eq.org");
    expect(await observed[1]!.json()).toEqual({ title: "New", organization_id: "org" });
  });

  it("should_allow_rls_only_resource_when_scope_mapping_is_null", async () => {
    const profiles = result.config.resources.find((r) => r.name === "profiles")!;
    let observed!: Request;
    const a = adapter({
      scope: {
        kind: "filter",
        field: "organization_id",
        value: "org",
        resources: Object.fromEntries(
          result.config.resources
            .filter((r) => !r.fields.some((f) => f.name === "organization_id"))
            .map((r) => [r.name, null]),
        ),
      },
      fetch: async (url, init) => {
        observed = new Request(url, init);
        return Response.json([]);
      },
    });
    await a.list(profiles, query);
    expect(new URL(observed.url).searchParams.has("organization_id")).toBe(false);
  });
});

it.each(["create", "update"] as const)(
  "should_assign_rejected_uuid_field_when_%s_contains_multiple_fields",
  async (method) => {
    const a = adapter({
      fetch: async () =>
        Response.json(
          { code: "22P02", message: 'invalid input syntax for type uuid: "not-a-uuid"' },
          { status: 400 },
        ),
    });
    const body = { title: "Valid title", project_id: "not-a-uuid" };
    const pending = method === "create" ? a.create!(tasks, body) : a.update!(tasks, "t1", body);
    await expect(pending).rejects.toHaveProperty("fieldErrors", {
      project_id: ['invalid input syntax for type uuid: "not-a-uuid"'],
    });
  },
);

it("should_attribute_invalid_lookup_ids_when_the_write_body_is_valid", async () => {
  const a = adapter({
    fetch: async () =>
      Response.json(
        { code: "22P02", message: 'invalid input syntax for type uuid: "bad-id"' },
        { status: 400 },
      ),
  });
  await expect(a.update(tasks, "bad-id", { title: "Valid title" })).rejects.toMatchObject({
    kind: "validation",
    delivery: "answered",
    fieldErrors: { id: ['invalid input syntax for type uuid: "bad-id"'] },
  });
});
