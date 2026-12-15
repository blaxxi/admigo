import { copyFile, cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as httpServer } from "node:http";
import { z } from "zod";
import { plan as planSchema } from "../src/schemas.js";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { defaults, init } from "@admigo/cli/operations";
import { afterEach, expect, it, vi } from "vitest";
import { createServer } from "../src/index.js";

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const close of cleanup.splice(0).reverse()) await close();
});
async function setup(
  elicitation?: (params: {
    message: string;
    requestedSchema?: unknown;
  }) => Promise<{ action: "accept" | "decline" | "cancel"; content?: Record<string, boolean> }>,
) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "admigo-mcp-")));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, ".git"));
  const server = await createServer({ root });
  const client = new Client(
    { name: "integration-test", version: "1" },
    { capabilities: elicitation ? { elicitation: { form: {} } } : {} },
  );
  if (elicitation)
    client.setRequestHandler("elicitation/create", (request) => elicitation(request.params));
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  cleanup.push(async () => {
    await client.close();
    await server.close();
  });
  return {
    root,
    client,
    call: (name: string, args: Record<string, unknown> = {}) =>
      client.callTool({ name, arguments: args }),
  };
}
const answers = defaults("admin", "http://localhost:8000");

it("should_list_components_and_looks_when_an_agent_asks", async () => {
  const { call } = await setup();

  const components = await call("list_components", {});
  const looks = await call("list_looks", {});

  expect(JSON.stringify(components.structuredContent)).toContain('"name":"Shell"');
  expect(JSON.stringify(components.structuredContent)).toContain('"kinds":[{"name":"color"');
  expect(JSON.stringify(looks.structuredContent)).toContain('"id":"graphite"');
  expect(JSON.stringify(looks.structuredContent)).toContain('"id":"dark"');
});

it("should_pin_the_color_scheme_when_a_plan_asks_for_one", async () => {
  const { root, call } = await setup();
  const result = await call("plan", { source: "manual", answers, scheme: "dark" });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;

  expect((await call("apply", { planId: plan.planId })).isError).toBeFalsy();

  expect(await readFile(join(root, "admin/src/app/layout.tsx"), "utf8")).toContain(
    "<Header themeSwitch={false} />",
  );
  expect(await readFile(join(root, "admin/src/admin.config.ts"), "utf8")).toContain('look: "dark"');
});

it("should_install_from_the_workspace_root_when_the_plan_adds_a_member", async () => {
  const { root, call } = await setup();
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ private: true, packageManager: "pnpm@12.18.0" }),
  );
  await writeFile(join(root, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n");

  const result = await call("plan", {
    dir: "apps/admin",
    source: "manual",
    answers,
    workspace: "member",
  });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;

  expect(plan.nextSteps).toEqual([
    `in ${root}: pnpm install --no-frozen-lockfile --filter admigo-admin...`,
    `in ${join(root, "apps/admin")}: pnpm run build`,
  ]);
});

const PLAIN_SITE = new URL("../../cli/test/fixtures/sites/plain/", import.meta.url).pathname;

it("should_match_the_site_when_a_plan_gives_a_look_source", async () => {
  const { root, call } = await setup();
  await cp(PLAIN_SITE, join(root, "site"), { recursive: true });

  const result = await call("plan", { source: "manual", answers, look: { from: "site" } });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  expect((await call("apply", { planId: plan.planId })).isError).toBeFalsy();

  expect(await readFile(join(root, "admin/src/app/theme.css"), "utf8")).toContain(
    "--admigo-theme-source",
  );
  expect(await readFile(join(root, "admin/public/brand/mark.svg"), "utf8")).toContain("<svg");
});

it("should_match_the_site_when_a_refresh_plan_gives_a_look_source", async () => {
  const { root, call } = await setup();
  await cp(PLAIN_SITE, join(root, "site"), { recursive: true });
  const created = z
    .object({ result: planSchema })
    .parse((await call("plan", { source: "manual", answers, preset: "linen" })).structuredContent);
  await call("apply", { planId: created.result.planId });

  const result = await call("plan", { refresh: true, look: { from: "site" } });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  expect((await call("apply", { planId: plan.planId })).isError).toBeFalsy();

  expect(await readFile(join(root, "admin/src/app/theme.css"), "utf8")).toContain(
    "--admigo-theme-source",
  );
});

it("should_refuse_a_look_source_outside_the_project_when_planning", async () => {
  const { call } = await setup();

  const result = await call("plan", { source: "manual", answers, look: { from: PLAIN_SITE } });

  expect(result.isError).toBe(true);
});

it("should_list_schema_defined_tools_when_client_connects", async () => {
  const { client } = await setup();
  expect(client.getInstructions()).toContain("consent");
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual([
    "apply",
    "check_ui",
    "conform",
    "describe_resources",
    "detect_project",
    "doctor",
    "list_components",
    "list_looks",
    "list_sources",
    "plan",
    "probe",
    "read_plan_file",
    "validate",
  ]);
  for (const tool of tools) {
    expect(tool.inputSchema.type).toBe("object");
    expect(tool.outputSchema?.type).toBe("object");
    expect(tool.annotations?.readOnlyHint).toBe(
      !["apply", "plan", "conform", "validate", "doctor"].includes(tool.name),
    );
  }
});

it("should_keep_the_tool_contract_when_a_client_lists_tools", async () => {
  const { client } = await setup();

  const { tools } = await client.listTools();

  await expect(
    `${JSON.stringify({ instructions: client.getInstructions(), tools }, null, 2)}\n`,
  ).toMatchFileSnapshot("../api/tools.json");
});

it.each([
  ["openapi", "lumen-store.openapi.json", 7],
  ["postgrest", "teamflow.postgrest.json", 12],
  ["graphql", "fleetwatch.graphql", 11],
] as const)("should_plan_apply_and_refresh_when_source_is_%s", async (source, file, count) => {
  const { root, call } = await setup();
  await copyFile(new URL(`../../core/test/fixtures/${file}`, import.meta.url), join(root, file));
  const network = vi.fn(() => {
    throw new Error("Unexpected network access");
  });
  vi.stubGlobal("fetch", network);
  const result = await call("plan", { dir: "admin", source, input: file, answers });
  expect(result.isError, JSON.stringify(result)).not.toBe(true);
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  expect(plan).toHaveProperty("resources.length", count);
  await expect(readFile(join(root, "admin/package.json"))).rejects.toThrow();
  expect(plan).toHaveProperty("changes");
  const id = plan.planId;
  expect((await call("apply", { planId: id })).isError).not.toBe(true);
  const metadata = await readFile(join(root, "admin/src/admin.generated.ts"), "utf8");
  expect(metadata).toContain(`source: "${source}"`);
  expect((await call("apply", { planId: id })).isError).toBe(true);
  const refreshed = await call("plan", { refresh: true, dir: "admin" });
  expect(refreshed.isError, JSON.stringify(refreshed)).not.toBe(true);
  expect((await call("doctor", { dir: "admin" })).isError).not.toBe(true);
  const validation = await call("validate", { dir: "admin", skipSteiger: true });
  expect(validation.isError).toBe(source === "graphql" ? true : undefined);
  expect(network).not.toHaveBeenCalled();
});

it("should_preserve_files_when_plan_conflicts", async () => {
  const { root, call } = await setup();
  const result = await call("plan", { source: "manual", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await mkdir(join(root, "admin"));
  await writeFile(join(root, "admin/package.json"), "keep");
  expect((await call("apply", { planId: plan.planId })).isError).toBe(true);
  expect(await readFile(join(root, "admin/package.json"), "utf8")).toBe("keep");
  expect((await call("apply", { planId: "unknown" })).isError).toBe(true);
});

it("should_detect_locally_and_restrict_inputs_when_planning", async () => {
  const { root, call } = await setup();
  await writeFile(join(root, "openapi.json"), '{"openapi":"3.0.0","paths":{}}');
  expect(await call("detect_project")).toHaveProperty("structuredContent.result.root", root);
  expect(await call("list_sources")).toHaveProperty(
    "structuredContent.result.proposed.kind",
    "openapi",
  );
  for (const input of ["../outside.json", "https://example.test/schema.json"]) {
    const result = await call("plan", { source: "openapi", input, answers });
    expect(result.isError).toBe(true);
  }
});

it("should_require_production_consent_when_probing_without_exposing_values", async () => {
  const { call } = await setup();
  const methods: string[] = [];
  const api = httpServer((request, response) => {
    methods.push(request.method ?? "");
    response.end(
      JSON.stringify([
        { id: 1, name: "private sampled value", password: "private sampled secret" },
      ]),
    );
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  cleanup.push(
    () =>
      new Promise<void>((resolve, reject) =>
        api.close((error) => (error ? reject(error) : resolve())),
      ),
  );
  const address = api.address();
  if (!address || typeof address === "string") throw new Error("Missing test address");
  const url = `http://127.0.0.1:${address.port}/items`;
  expect((await call("probe", { url, allowRead: false })).isError).toBe(true);
  expect((await call("probe", { url, allowRead: true, environment: "production" })).isError).toBe(
    true,
  );
  expect(methods).toEqual([]);
  const result = await call("probe", {
    url,
    allowRead: true,
    environment: "production",
    allowProduction: true,
  });
  expect(result.isError).not.toBe(true);
  expect(methods).toEqual(["GET"]);
  expect(JSON.stringify(result)).not.toContain("private sampled");
});

it("should_omit_sensitive_details_when_operation_fails", async () => {
  const { root, call } = await setup();
  await writeFile(join(root, "broken.json"), "private invalid source secret");
  const result = await call("plan", { source: "openapi", input: "broken.json", answers });
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result)).not.toContain("private invalid");
  expect(JSON.stringify(result)).not.toContain(root);
  expect(
    JSON.stringify(
      await call("probe", { url: "https://user:private-secret@example.test", allowRead: true }),
    ),
  ).not.toContain("private-secret");
});

it("should_refuse_plan_when_expired_or_from_another_session", async () => {
  const first = await setup();
  const second = await setup();
  const result = await first.call("plan", { source: "manual", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  expect((await second.call("apply", { planId: plan.planId })).isError).toBe(true);
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61 * 60 * 1000);
  try {
    expect((await first.call("apply", { planId: plan.planId })).isError).toBe(true);
  } finally {
    now.mockRestore();
  }
  await expect(readFile(join(first.root, "admin/package.json"))).rejects.toThrow();
});

it("should_use_read_only_requests_when_contract_probe_is_consented", async () => {
  const { root, call } = await setup();
  const methods: string[] = [];
  const records = [
    { id: 1, name: "First" },
    { id: 2, name: "Second" },
  ];
  const api = httpServer((request, response) => {
    methods.push(request.method ?? "");
    const url = new URL(request.url ?? "/", "http://localhost");
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/items") {
      const size = Number(url.searchParams.get("per_page") ?? 25);
      const start = (Number(url.searchParams.get("page") ?? 1) - 1) * size;
      response.end(
        JSON.stringify({ data: records.slice(start, start + size), total: records.length }),
      );
    } else {
      const record = records.find((row) => String(row.id) === url.pathname.split("/").at(-1));
      response.statusCode = record ? 200 : 404;
      response.end(JSON.stringify(record ? { data: record } : { message: "Not found" }));
    }
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  cleanup.push(
    () =>
      new Promise<void>((resolve, reject) =>
        api.close((error) => (error ? reject(error) : resolve())),
      ),
  );
  const address = api.address();
  if (!address || typeof address === "string") throw new Error("Missing test address");
  const url = `http://127.0.0.1:${address.port}`;
  const result = await call("plan", { source: "manual", answers, baseUrl: url });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });
  const fields = ["id", "name"].map((name) => ({
    name,
    label: name,
    type: name === "id" ? "integer" : "string",
    nullable: false,
    readOnly: true,
    required: true,
    sortable: false,
    filterOps: [],
  }));
  await writeFile(
    join(root, "admin/src/admin.generated.ts"),
    `export const generated = ${JSON.stringify({ version: 1, dataSource: { kind: "rest", baseUrl: url }, resources: [{ name: "items", label: "Items", path: "/items", source: "manual", origin: "manual", idField: "id", search: false, fields, operations: { list: true, get: true, create: false, update: false, delete: false } }], operations: [] })};`,
  );
  const configPath = join(root, "admin/src/admin.config.ts");
  await writeFile(
    configPath,
    (await readFile(configPath, "utf8")).replace(
      'mapping: "generic"',
      'mapping: { filter: { param: "{field}", ops: {}, opStyle: "suffix", arraySeparator: "," }, sort: { param: "sort", descPrefix: "-", separator: "," }, page: { kind: "offset", pageParam: "page", perPageParam: "per_page" }, response: { itemsPath: "data", totalPath: "total", itemEnvelope: { key: "data", siblings: [] } } }',
    ),
  );
  await writeFile(
    join(root, "contract.ts"),
    `export const fixtures = [{ resource: "items", records: ${JSON.stringify(records)}, missingId: 999, mode: "fixture", writes: { create: { name: "Forbidden" } } }];`,
  );
  const args = { url, dir: "admin", fixture: "contract.ts", allowRead: false };
  expect((await call("conform", args)).isError).toBe(true);
  expect(methods).toEqual([]);
  const conformance = await call("conform", { ...args, allowRead: true });
  expect(conformance.isError, JSON.stringify(conformance)).not.toBe(true);
  expect(methods.length).toBeGreaterThan(4);
  expect(new Set(methods)).toEqual(new Set(["GET"]));
});

it("should_refuse_discovered_schema_when_it_is_a_symlink", async () => {
  const { symlink } = await import("node:fs/promises");
  const { root, call } = await setup();
  const outside = await setup();
  await writeFile(join(outside.root, "schema.json"), '{"openapi":"3.0.0","paths":{}}');
  await symlink(join(outside.root, "schema.json"), join(root, "openapi.json"));
  expect((await call("plan", { answers })).isError).toBe(true);
  await expect(readFile(join(root, "admin/package.json"))).rejects.toThrow();
});

it("should_replace_remote_source_when_refresh_uses_local_snapshot", async () => {
  const { root, call } = await setup();
  await writeFile(join(root, "openapi.json"), '{"openapi":"3.0.0","paths":{}}');
  const result = await call("plan", { source: "openapi", input: "openapi.json", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });
  const path = join(root, "admin/src/admin.config.ts");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      'input: "openapi.json"',
      'input: "https://example.test/openapi.json"',
    ),
  );
  expect(
    (await call("plan", { refresh: true, dir: "admin", input: "openapi.json" })).isError,
  ).not.toBe(true);
});

it("should_reject_remote_probe_when_caller_claims_staging", async () => {
  const { call } = await setup();
  const network = vi.fn(async () => new Response('[{"id":1}]'));
  vi.stubGlobal("fetch", network);
  const result = await call("probe", {
    url: "https://api.example.test/users",
    allowRead: true,
    environment: "staging",
  });
  expect(result).toHaveProperty("structuredContent.error.code", "production_consent_required");
  expect(network).not.toHaveBeenCalled();
});

it("should_preserve_diagnostics_when_validation_fails", async () => {
  const { root, call } = await setup();
  await copyFile(
    new URL("../../core/test/fixtures/fleetwatch.graphql", import.meta.url),
    join(root, "schema.graphql"),
  );
  const result = await call("plan", { source: "graphql", input: "schema.graphql", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });
  const validation = await call("validate", { dir: "admin", skipSteiger: true });
  expect(validation).toHaveProperty("structuredContent.error.code", "validation_failed");
  expect(validation).toHaveProperty(
    "structuredContent.result.messages",
    expect.arrayContaining([expect.stringMatching(/:/)]),
  );
});

it("should_summarize_snapshots_when_plan_contains_large_generated_files", async () => {
  const { root, call } = await setup();
  await writeFile(
    join(root, "schema.json"),
    JSON.stringify({
      openapi: "3.0.0",
      info: { title: "Large", version: "1" },
      paths: {},
      "x-description": "z".repeat(200000),
    }),
  );
  const result = await call("plan", { source: "openapi", input: "schema.json", answers });
  expect(result.isError).not.toBe(true);
  expect(JSON.stringify(result).length).toBeLessThan(40000);
  const data = z.object({ result: planSchema }).parse(result.structuredContent).result;
  expect(data.changes.find((change) => change.path.endsWith("openapi.json"))).toMatchObject({
    generated: true,
    bytes: expect.any(Number),
    sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
});

it.each([
  [{ source: "openapi" }, "input_required"],
  [{ source: "openapi", input: "missing.json" }, "input_not_found"],
])("should_return_actionable_error_when_input_is_%j", async (args, code) => {
  const { call } = await setup();
  expect(await call("plan", { ...args, answers })).toHaveProperty(
    "structuredContent.error.code",
    code,
  );
});

it.each(["https://staging.example.test", "http://10.0.0.1"])(
  "should_allow_saved_nonproduction_origin_when_user_completed_interview_for_%s",
  async (origin) => {
    const { root, call } = await setup();
    await init(
      {
        cwd: root,
        source: "manual",
        baseUrl: `${origin}/api`,
        environment: "staging",
        install: false,
      },
      {
        log: () => {},
        prompt: {
          text: async (_, value) => value,
          select: async (_, choices, initial) => initial ?? choices[0]!.value,
          confirm: async () => true,
          note: () => {},
        },
      },
    );
    const network = vi.fn(async () => new Response('[{"id":1}]'));
    vi.stubGlobal("fetch", network);
    expect((await call("probe", { url: `${origin}/users`, allowRead: true })).isError).not.toBe(
      true,
    );
    expect(
      await call("probe", {
        url: "https://production.example.test/users",
        allowRead: true,
        environment: "staging",
      }),
    ).toHaveProperty("structuredContent.error.code", "production_consent_required");
    expect(network).toHaveBeenCalledTimes(1);
  },
);

it("should_refuse_saved_exception_when_mcp_answers_claim_nonproduction", async () => {
  const { call } = await setup();
  const result = await call("plan", {
    source: "manual",
    baseUrl: "https://api.example.test",
    answers: {
      ...answers,
      environment: "staging",
      nonProductionOrigin: "https://api.example.test",
    },
  });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });
  expect(
    await call("probe", { url: "https://api.example.test/users", allowRead: true }),
  ).toHaveProperty("structuredContent.error.code", "production_consent_required");
});

it.each(["decline", "cancel", "accept"] as const)(
  "should_obey_user_response_when_elicitation_returns_%s",
  async (action) => {
    const prompts: string[] = [];
    const { call } = await setup(async ({ message }) => {
      prompts.push(message);
      return { action, content: { allowRead: true, allowProduction: true } };
    });
    const network = vi.fn(async () => new Response('[{"id":1}]'));
    vi.stubGlobal("fetch", network);
    const result = await call("probe", {
      url: "https://api.example.test/users",
      allowRead: true,
      allowProduction: true,
    });
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("https://api.example.test");
    expect(result.isError).toBe(action === "accept" ? undefined : true);
    expect(network).toHaveBeenCalledTimes(action === "accept" ? 1 : 0);
  },
);

it("should_require_separate_permission_when_user_only_consents_to_read", async () => {
  const { call } = await setup(async () => ({
    action: "accept",
    content: { allowRead: true, allowProduction: false },
  }));
  const network = vi.fn(async () => new Response('[{"id":1}]'));
  vi.stubGlobal("fetch", network);
  expect(
    await call("probe", {
      url: "https://api.example.test/users",
      allowRead: true,
      allowProduction: true,
    }),
  ).toHaveProperty("structuredContent.error.code", "production_consent_required");
  expect(network).not.toHaveBeenCalled();
});

it.each([
  "10.0.0.1",
  "172.16.0.1",
  "192.168.0.1",
  "[fc00::1]",
  "[fd12::1]",
  "169.254.1.1",
  "[fe80::1]",
])("should_require_production_consent_when_probing_private_host_%s", async (host) => {
  const { call } = await setup();
  const network = vi.fn(async () => new Response('[{"id":1}]'));
  vi.stubGlobal("fetch", network);
  const input = { url: `http://${host}/users`, allowRead: true };
  expect(await call("probe", input)).toHaveProperty(
    "structuredContent.error.code",
    "production_consent_required",
  );
  expect(network).not.toHaveBeenCalled();
  expect((await call("probe", { ...input, allowProduction: true })).isError).not.toBe(true);
  expect(network).toHaveBeenCalledTimes(1);
});

it.each([false, true])(
  "should_request_separate_production_permission_when_private_host_elicitation_returns_%s",
  async (allowProduction) => {
    const elicit = vi.fn(async () => ({
      action: "accept" as const,
      content: { allowRead: true, allowProduction },
    }));
    const { call } = await setup(elicit);
    const network = vi.fn(async () => new Response('[{"id":1}]'));
    vi.stubGlobal("fetch", network);
    const result = await call("probe", { url: "http://10.0.0.1/users", allowRead: true });
    expect(elicit).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("separate production permission is required"),
        requestedSchema: expect.objectContaining({
          properties: expect.objectContaining({
            allowProduction: expect.objectContaining({ type: "boolean", default: false }),
          }),
          required: ["allowRead", "allowProduction"],
        }),
      }),
    );
    if (!allowProduction)
      expect(result).toHaveProperty("structuredContent.error.code", "production_consent_required");
    else expect(result.isError).not.toBe(true);
    expect(network).toHaveBeenCalledTimes(allowProduction ? 1 : 0);
  },
);

it("should_return_diagnostics_when_installed_validation_command_fails", async () => {
  const { chmod, symlink } = await import("node:fs/promises");
  const { root, call } = await setup();
  const result = await call("plan", { source: "manual", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });
  const app = join(root, "admin");
  const pkg = JSON.parse(await readFile(join(app, "package.json"), "utf8"));
  await writeFile(
    join(app, "package.json"),
    JSON.stringify({ ...pkg, packageManager: "npm@11.13.0" }),
  );
  await mkdir(join(app, "node_modules/steiger"), { recursive: true });
  await mkdir(join(app, "node_modules/.bin"), { recursive: true });
  await writeFile(
    join(app, "node_modules/steiger/package.json"),
    JSON.stringify({
      name: "steiger",
      version: "0.10.0",
      type: "module",
      exports: { ".": { import: "./index.js" } },
      bin: { steiger: "bin.js" },
    }),
  );
  await writeFile(join(app, "node_modules/steiger/index.js"), "export {};\n");
  await writeFile(
    join(app, "node_modules/steiger/bin.js"),
    '#!/usr/bin/env node\nprocess.stdout.write("FSD layer violation\\n"); process.exit(1);\n',
  );
  await chmod(join(app, "node_modules/steiger/bin.js"), 0o755);
  await symlink("../steiger/bin.js", join(app, "node_modules/.bin/steiger"));
  const validation = await call("validate", { dir: "admin" });
  expect(validation).toHaveProperty("structuredContent.error.code", "validation_failed");
  expect(validation).toHaveProperty(
    "structuredContent.result.messages",
    expect.arrayContaining([expect.stringContaining("FSD layer violation")]),
  );
});

it("should_bound_plan_preview_when_resource_names_are_large", async () => {
  const { root, call } = await setup();
  const name = "r".repeat(100000);
  await writeFile(
    join(root, "probe.json"),
    JSON.stringify({
      collection: "array",
      generated: {
        version: 1,
        dataSource: { kind: "rest", baseUrl: "http://localhost" },
        resources: [
          {
            name,
            label: name,
            path: "/items",
            idField: "id",
            fields: [],
            search: false,
            operations: { list: true, get: false, create: false, update: false, delete: false },
          },
        ],
        operations: [],
      },
    }),
  );
  const result = await call("plan", { source: "probe", input: "probe.json", answers });
  expect(result.isError).not.toBe(true);
  expect(JSON.stringify(result).length).toBeLessThan(40000);
  expect(result).toHaveProperty("structuredContent.result.resourceCount", 1);
  expect(result).toHaveProperty("structuredContent.result.resourcesTruncated", true);
});

it.each([
  [{ source: "code" }, "unsupported_recipe"],
  [{ source: "probe", input: "bad.json" }, "invalid_source"],
])("should_report_known_source_error_when_planning_%j", async (args, code) => {
  const { root, call } = await setup();
  await writeFile(join(root, "bad.json"), "{}");
  expect(await call("plan", { ...args, answers })).toHaveProperty(
    "structuredContent.error.code",
    code,
  );
});

it("should_report_invalid_url_when_probe_url_is_malformed", async () => {
  const { call } = await setup();
  expect(await call("probe", { url: "invalid", allowRead: true })).toHaveProperty(
    "structuredContent.error.code",
    "invalid_url",
  );
});

it("should_report_invalid_source_when_schema_cannot_be_parsed", async () => {
  const { root, call } = await setup();
  await writeFile(join(root, "bad.json"), "invalid: [");
  expect(await call("plan", { source: "openapi", input: "bad.json", answers })).toHaveProperty(
    "structuredContent.error.code",
    "invalid_source",
  );
});

it("should_report_source_conflict_when_refresh_changes_adapter", async () => {
  const { call } = await setup();
  const result = await call("plan", { source: "manual", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });
  expect(await call("plan", { refresh: true, source: "openapi" })).toHaveProperty(
    "structuredContent.error.code",
    "source_conflict",
  );
});

it("should_report_invalid_fixture_when_module_has_no_contracts", async () => {
  const { root, call } = await setup();
  const result = await call("plan", { source: "manual", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });
  await writeFile(join(root, "contract.ts"), "export const fixtures = [];\n");
  expect(
    await call("conform", { url: "http://localhost", fixture: "contract.ts", allowRead: true }),
  ).toHaveProperty("structuredContent.error.code", "invalid_fixture");
});

it.each([
  ["openapi", '{"openapi":"2.0","paths":{}}'],
  ["graphql", "type Query { broken: }"],
] as const)("should_report_invalid_schema_when_source_is_%s", async (source, text) => {
  const { root, call } = await setup();
  await writeFile(join(root, "schema.txt"), text);
  expect(await call("plan", { source, input: "schema.txt", answers })).toHaveProperty(
    "structuredContent.error.code",
    "invalid_source",
  );
});

it.each([
  [500, "{}", "backend_http_error"],
  [200, "not json", "invalid_response"],
  [200, "[]", "invalid_response"],
] as const)(
  "should_report_backend_failure_when_status_is_%s_and_body_is_%s",
  async (status, body, code) => {
    const { call } = await setup();
    vi.stubGlobal("fetch", async () => new Response(body, { status }));
    expect(await call("probe", { url: "http://localhost/items", allowRead: true })).toHaveProperty(
      "structuredContent.error.code",
      code,
    );
  },
);

it("should_read_bounded_chunks_when_reviewing_a_planned_file", async () => {
  const { call } = await setup();
  const result = await call("plan", {
    source: "manual",
    answers: { ...answers, audience: "x".repeat(20000) },
  });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  const first = await call("read_plan_file", { planId: plan.planId, path: plan.installationPath });
  const chunk = z
    .object({ result: z.object({ text: z.string(), nextOffset: z.number(), done: z.boolean() }) })
    .parse(first.structuredContent).result;
  expect(chunk.text.length).toBe(8192);
  expect(chunk.done).toBe(false);
  const second = await call("read_plan_file", {
    planId: plan.planId,
    path: plan.installationPath,
    offset: chunk.nextOffset,
  });
  expect(second).toHaveProperty("structuredContent.result.nextOffset", 16384);
  expect(await call("read_plan_file", { planId: plan.planId, path: "/outside" })).toHaveProperty(
    "structuredContent.error.code",
    "invalid_path",
  );
  await call("apply", { planId: plan.planId });
  expect(
    await call("read_plan_file", { planId: plan.planId, path: plan.installationPath }),
  ).toHaveProperty("structuredContent.error.code", "plan_conflict");
});

async function localAdmin(body: string): Promise<string> {
  const server = httpServer((_request, response) => {
    response.setHeader("content-type", "text/html");
    response.end(
      `<!doctype html><html lang="en" data-app-ready="true"><head><title>Orders</title></head><body><main>${body}</main></body></html>`,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("Missing address");
  return `http://127.0.0.1:${address.port}`;
}

const NAVIGATION_MS = 30_000;
const IDLE_MS = 5000;
const READY_MS = 15_000;
const SETUP_MS = 10_000;
const CHECK_UI_BUDGET_MS = NAVIGATION_MS + IDLE_MS + READY_MS + SETUP_MS;

it(
  "should_return_violations_with_fixes_when_checking_a_local_admin",
  async () => {
    const { call } = await setup();
    const url = await localAdmin('<button style="height:44px">Save</button>');

    const result = await call("check_ui", {
      url,
      routes: ["/"],
      rules: ["scale.control"],
      viewports: "1280x800",
      schemes: "light",
    });

    expect(result.isError, JSON.stringify(result)).not.toBe(true);
    const text = JSON.stringify(result.structuredContent);
    expect(text).toMatch(/"violations":[1-9]/);
    expect(text).toContain("Fix: Keep controls 28–32px high");
  },
  CHECK_UI_BUDGET_MS,
);

it("should_refuse_check_ui_when_the_admin_is_not_on_this_machine", async () => {
  const { call } = await setup();

  const result = await call("check_ui", { url: "https://admin.example.com", routes: ["/"] });

  expect(result.isError).toBe(true);
  expect(JSON.stringify(result.structuredContent)).toContain("local_admin_only");
});

it("should_read_a_planned_file_when_the_path_is_relative_to_the_project_or_the_app", async () => {
  const { call } = await setup();
  const result = await call("plan", { source: "manual", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  for (const path of ["admin/src/admin.config.ts", "src/admin.config.ts", "./admin/README.md"])
    expect((await call("read_plan_file", { planId: plan.planId, path })).isError, path).toBeFalsy();
  const missing = await call("read_plan_file", { planId: plan.planId, path: "nope.ts" });
  expect(JSON.stringify(missing.structuredContent)).toContain("admin/src/admin.config.ts");
});

it("should_plan_and_apply_into_a_directory_that_holds_only_the_schema", async () => {
  const { root, call } = await setup();
  await mkdir(join(root, "admin"));
  await copyFile(
    new URL("../../core/test/fixtures/lumen-store.openapi.json", import.meta.url),
    join(root, "admin/openapi.json"),
  );
  const result = await call("plan", {
    dir: "admin",
    source: "openapi",
    input: "admin/openapi.json",
    answers,
  });
  expect(result.isError, JSON.stringify(result.structuredContent)).toBeFalsy();
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  const applied = await call("apply", { planId: plan.planId });
  expect(applied.isError, JSON.stringify(applied.structuredContent)).toBeFalsy();
  expect(await readFile(join(root, "admin/src/admin.config.ts"), "utf8")).toContain(
    "admin/openapi.json",
  );
});

it("should_refuse_apply_when_another_installer_holds_the_directory", async () => {
  const { acquireInstallLock } = await import("@admigo/cli/operations");
  const { root, call } = await setup();
  const result = await call("plan", { source: "manual", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  const release = await acquireInstallLock(join(root, "admin"), "admigo init");
  try {
    expect(await call("apply", { planId: plan.planId })).toHaveProperty(
      "structuredContent.error.code",
      "install_in_progress",
    );
  } finally {
    await release();
  }
});

it("should_describe_planned_and_applied_resources_without_reading_the_generated_file", async () => {
  const { root, call } = await setup();
  await copyFile(
    new URL("../../core/test/fixtures/lumen-store.openapi.json", import.meta.url),
    join(root, "openapi.json"),
  );
  const result = await call("plan", { source: "openapi", input: "openapi.json", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  const name = plan.resources[0]!;
  const planned = await call("describe_resources", { planId: plan.planId, resource: name });
  expect(planned.isError, JSON.stringify(planned.structuredContent)).toBeFalsy();
  expect(planned).toHaveProperty("structuredContent.result.resource.name", name);
  expect(JSON.stringify(planned.structuredContent)).toContain('"fields":[{');
  await call("apply", { planId: plan.planId });
  const applied = await call("describe_resources", {});
  expect(applied).toHaveProperty("structuredContent.result.resources.0.name");
  expect(JSON.stringify(applied.structuredContent).length).toBeLessThan(64 * 1024);
});

it("should_summarize_schema_changes_when_planning_a_refresh", async () => {
  const { root, call } = await setup();
  await writeFile(join(root, "openapi.json"), JSON.stringify({ openapi: "3.0.0", paths: {} }));
  const first = await call("plan", { source: "openapi", input: "openapi.json", answers });
  const created = z.object({ result: planSchema }).parse(first.structuredContent).result;
  await call("apply", { planId: created.planId });
  const refreshed = await call("plan", { refresh: true });
  expect(refreshed).toHaveProperty("structuredContent.result.summary", [
    "Schema unchanged: same resources, fields, params and bodies.",
  ]);
});

it("should_plan_the_menu_fix_when_a_refresh_finds_a_navigation_that_breaks_the_menu_rules", async () => {
  const { root, call } = await setup();
  await writeFile(join(root, "openapi.json"), JSON.stringify({ openapi: "3.0.0", paths: {} }));
  const first = await call("plan", { source: "openapi", input: "openapi.json", answers });
  const created = z.object({ result: planSchema }).parse(first.structuredContent).result;
  await call("apply", { planId: created.planId });
  const menu = join(root, "admin/src/app/display.ts");
  const groups = Array.from({ length: 10 }, (_, index) => ({
    label: `Page ${String(index)}`,
    items: [`/page-${String(index)}`],
  }));
  await writeFile(menu, `export const display = { navigation: ${JSON.stringify(groups)} };\n`);

  const result = await call("plan", { refresh: true, navigation: "drop" });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });

  expect(plan.summary?.join("\n")).toContain("The menu has 10 top-level entries");
  expect(plan.changes.find((change) => change.path === menu)?.diff).toContain(
    "-export const display",
  );
  expect(await readFile(menu, "utf8")).not.toContain("navigation");
});

function listSpec(names: readonly string[]) {
  const row = {
    type: "object",
    required: ["id", "name"],
    properties: { id: { type: "integer" }, name: { type: "string" } },
  };
  return {
    openapi: "3.0.0",
    paths: Object.fromEntries(
      names.map((name) => [
        `/${name}`,
        {
          get: {
            operationId: `${name}.index`,
            responses: {
              "200": {
                description: "ok",
                content: { "application/json": { schema: { type: "array", items: row } } },
              },
            },
          },
        },
      ]),
    ),
  };
}

it("should_plan_the_rewritten_menu_when_every_group_keeps_an_entry", async () => {
  const { root, call } = await setup();
  await writeFile(
    join(root, "openapi.json"),
    JSON.stringify(listSpec(["users", "trips", "orders", "cars"])),
  );
  const first = await call("plan", { source: "openapi", input: "openapi.json", answers });
  const created = z.object({ result: planSchema }).parse(first.structuredContent).result;
  await call("apply", { planId: created.planId });
  const config = join(root, "admin/src/admin.config.ts");
  await writeFile(
    config,
    (await readFile(config, "utf8")).replace(
      "export const overrides: ConfigOverrides = {};",
      'export const overrides: ConfigOverrides = { resources: { cars: { role: "monitor" } } };',
    ),
  );
  const menu = join(root, "admin/src/app/display.ts");
  await writeFile(
    menu,
    'export const display = {\n  navigation: [\n    { label: "People", items: ["users", "trips"] },\n    { label: "Ops", items: ["orders", "cars"] },\n  ],\n};\n',
  );

  const result = await call("plan", { refresh: true, navigation: "rewrite" });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });

  expect(plan.changes.find((change) => change.path === menu)?.diff).toContain(
    '+    { label: "Ops", items: ["orders"] },',
  );
  expect(await readFile(menu, "utf8")).toContain('{ label: "People", items: ["users", "trips"] }');
  expect(await readFile(menu, "utf8")).not.toContain("cars");
});

it("should_say_the_menu_follows_the_roles_when_a_refresh_plan_asks_to_fix_a_compliant_menu", async () => {
  const { root, call } = await setup();
  await writeFile(join(root, "openapi.json"), JSON.stringify(listSpec(["users", "trips"])));
  const first = await call("plan", { source: "openapi", input: "openapi.json", answers });
  const created = z.object({ result: planSchema }).parse(first.structuredContent).result;
  await call("apply", { planId: created.planId });
  const menu = join(root, "admin/src/app/display.ts");
  const text =
    'export const display = { navigation: [{ label: "People", items: ["users", "trips"] }] };\n';
  await writeFile(menu, text);

  const result = await call("plan", { refresh: true, navigation: "rewrite" });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;

  expect(plan.warnings.join("\n")).toContain(
    "display.navigation in src/app/display.ts already follows the roles: nothing to change.",
  );
  expect(plan.changes.find((change) => change.path === menu)).toBeUndefined();
  expect(await readFile(menu, "utf8")).toBe(text);
});

it("should_list_only_real_orphans_when_a_refresh_plan_checks_the_navigation", async () => {
  const { root, call } = await setup();
  await writeFile(
    join(root, "openapi.json"),
    JSON.stringify(listSpec(["users", "orders", "cars", "prices", "rates"])),
  );
  const first = await call("plan", { source: "openapi", input: "openapi.json", answers });
  const created = z.object({ result: planSchema }).parse(first.structuredContent).result;
  await call("apply", { planId: created.planId });
  const config = join(root, "admin/src/admin.config.ts");
  const roles = {
    cars: { role: "monitor" },
    prices: { role: "reference" },
    rates: { role: "reference" },
  };
  await writeFile(
    config,
    (await readFile(config, "utf8")).replace(
      "export const overrides: ConfigOverrides = {};",
      `export const overrides: ConfigOverrides = { resources: ${JSON.stringify(roles)} };`,
    ),
  );
  await writeFile(
    join(root, "admin/src/app/display.ts"),
    'export const display = { navigation: [{ label: "People", items: ["users"] }] };\n',
  );

  const result = await call("plan", { refresh: true });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;

  expect(plan.summary).toContain("Not in display.navigation (shown ungrouped):");
  expect(plan.summary).toContain("  orders (src/app/display.ts)");
  expect(plan.summary?.join("\n")).not.toMatch(/^ {2}(cars|prices|rates) /mu);
});

it("should_offer_the_browser_check_setup_as_optional_steps", async () => {
  const { call } = await setup();
  const result = await call("plan", { source: "manual", answers });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  expect(plan.optionalSteps.join("\n")).toContain("playwright install chromium");
});

it("should_write_the_chosen_number_and_date_format_when_planning", async () => {
  const { root, call } = await setup();
  const result = await call("plan", { source: "manual", answers, format: "european" });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });
  expect(await readFile(join(root, "admin/src/app/main.tsx"), "utf8")).toContain(
    'date: "dd.MM.yyyy"',
  );
});

it("should_raise_the_backend_question_without_a_request_when_the_schema_server_names_no_port", async () => {
  const { root, call } = await setup();
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  await writeFile(
    join(root, "openapi.json"),
    JSON.stringify({
      openapi: "3.0.0",
      info: { title: "Store", version: "1" },
      servers: [{ url: "http://localhost/admin-api" }],
      paths: {},
    }),
  );
  const result = await call("plan", { source: "openapi", input: "openapi.json", answers });
  expect(result.isError, JSON.stringify(result.structuredContent)).toBeFalsy();
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  expect(plan.warnings.join("\n")).toContain(
    "Confirm the backend URL: the schema's server http://localhost/admin-api names no port",
  );
  expect(request).not.toHaveBeenCalled();
});

it("should_write_the_site_icon_answer_when_planning", async () => {
  const { root, call } = await setup();
  const result = await call("plan", {
    source: "manual",
    answers: { ...answers, defaults: { ...answers.defaults, favicons: "google" } },
  });
  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  await call("apply", { planId: plan.planId });
  expect(await readFile(join(root, "admin/src/app/main.tsx"), "utf8")).toContain(
    'favicons: "google"',
  );
  expect(await readFile(join(root, "admin/src/admin.config.ts"), "utf8")).toContain(
    'favicons: "google"',
  );
});

function nestedListing(parent: string, child: string) {
  const id = { type: "string" };
  return {
    [`/${parent}`]: {
      get: {
        responses: {
          "200": {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: { type: "object", required: ["id"], properties: { id } },
                },
              },
            },
          },
        },
      },
    },
    [`/${parent}/{id}/${child}`]: {
      get: {
        parameters: [{ name: "id", in: "path", required: true, schema: id }],
        responses: {
          "200": {
            description: "OK",
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: { type: "object", required: ["id"], properties: { id, text: id } },
                },
              },
            },
          },
        },
      },
    },
  };
}

it("should_return_every_structure_line_of_the_plan_when_many_resources_have_roles", async () => {
  const { root, call } = await setup();
  const parents = ["alphas", "betas", "gammas", "deltas", "epsilons", "zetas", "etas", "thetas"];
  await writeFile(
    join(root, "openapi.json"),
    JSON.stringify({
      openapi: "3.0.0",
      info: { title: "Store", version: "1" },
      paths: Object.assign({}, ...parents.map((parent) => nestedListing(parent, "notes"))),
    }),
  );

  const result = await call("plan", { source: "openapi", input: "openapi.json", answers });

  const plan = z.object({ result: planSchema }).parse(result.structuredContent).result;
  expect(plan.warnings).toContainEqual(expect.stringMatching(/^thetas-notes opens inside thetas/u));
});
