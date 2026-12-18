import type { PostgrestAdapterOptions } from "@admigo/core/postgrest";
import { fileURLToPath } from "node:url";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it } from "vitest";
import { buildSchema, introspectionFromSchema } from "graphql";
import { api } from "./config-fixture.js";
import { loadSource } from "../src/sources/load.js";
import { assertRead, readOnlyFetch } from "../src/sources/network.js";
import { laravel } from "../src/sources/recipes/laravel.js";
import { fastapi } from "../src/sources/recipes/fastapi.js";
import { readCode } from "../src/sources/recipes/load.js";

const fixture = fileURLToPath(
  new URL("../../core/test/fixtures/lumen-store.openapi.json", import.meta.url),
);
const temporaryDirectories: string[] = [];

async function temporaryProject(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "admigo-sources-"));
  temporaryDirectories.push(root);
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});
it("should_add_source_provenance_when_openapi_is_loaded", async () => {
  const result = await loadSource(
    { kind: "openapi", input: fixture, baseUrl: "http://localhost:8080/api" },
    { root: "." },
  );
  expect(result.generated.resources.map((r) => r.name)).toEqual([
    "api-keys",
    "categories",
    "customers",
    "orders",
    "products",
    "tags",
    "users",
  ]);
  expect(result.generated.resources.every((r) => r.source === "openapi")).toBe(true);
  expect(result.document).toHaveProperty("openapi");
});
it("should_require_consent_when_reading_localhost", () => {
  expect(() => assertRead("http://localhost:8000", {})).toThrow("consent");
});
it("should_require_production_consent_when_reading_remote_apis", () => {
  expect(() => assertRead("https://api.example.com", { allowRead: true })).toThrow("production");
  expect(() =>
    assertRead("https://api.example.com", { allowRead: true, environment: "production" }),
  ).toThrow("production");
  expect(() =>
    assertRead("https://api.example.com", { allowRead: true, environment: "staging" }),
  ).toThrow("production");
});
it("should_block_writes_when_using_read_only_transport", async () => {
  await expect(
    readOnlyFetch({ allowRead: true })("http://localhost:8000", { method: "POST" }),
  ).rejects.toThrow("refused POST");
});
it("should_extract_fields_when_laravel_routes_and_validation_are_static", () => {
  const result = laravel.extract([
    {
      path: "routes/api.php",
      content: "Route::apiResource('products', ProductController::class);",
    },
    {
      path: "app/Models/Product.php",
      content:
        "class Product { protected $fillable = ['name', 'price']; protected $casts = ['price' => 'integer']; }",
    },
    {
      path: "app/Http/Requests/StoreProductRequest.php",
      content: "return ['name' => 'required|string|max:120', 'price' => 'required|integer|min:0'];",
    },
  ]);
  expect(result[0]?.name).toBe("products");
  expect(result[0]?.fields.find((f) => f.name === "price")).toMatchObject({
    type: "integer",
    required: true,
    constraints: { minimum: 0 },
  });
  expect(result[0]?.source).toBe("code");
});
it("should_extract_fields_when_fastapi_routes_use_pydantic_models", () => {
  const result = fastapi.extract([
    {
      path: "main.py",
      content:
        'class Product(BaseModel):\n    id: int\n    name: str = Field(max_length=120)\n\n@app.get("/products", response_model=list[Product])\ndef products():\n    pass\n\n@app.get("/products/{id}", response_model=Product)\ndef product(id: int):\n    pass\n',
    },
  ]);
  expect(result[0]?.fields.find((f) => f.name === "name")).toMatchObject({
    type: "string",
    constraints: { maxLength: 120 },
  });
  expect(result[0]?.operations.create).toBe(false);
});

it("should_preserve_graphql_metadata_and_warnings_when_loading_a_schema", async () => {
  const input = fileURLToPath(
    new URL("../../core/test/fixtures/fleetwatch.graphql", import.meta.url),
  );
  const result = await loadSource(
    { kind: "graphql", input, baseUrl: "http://localhost:8000/graphql" },
    { root: "." },
  );
  expect(result.generated.dataSource).toEqual({
    kind: "graphql",
    baseUrl: "http://localhost:8000/graphql",
  });
  expect(result.generated.resources).toHaveLength(11);
  expect(result.generated.resources.every((resource) => resource.source === "graphql")).toBe(true);
  expect(result.adapterOptions).toMatchObject({
    metadata: { resources: { trips: { type: "Trip", list: "trips", update: "updateTrip" } } },
    issues: expect.arrayContaining([expect.objectContaining({ path: "Query.dashboard" })]),
  });
  expect(result.warnings).toEqual(
    expect.arrayContaining([expect.stringMatching(/explicit resource or aggregate/)]),
  );
  expect(result.warnings.every((warning) => typeof warning === "string")).toBe(true);
});

it("should_preserve_adapter_settings_when_postgrest_is_loaded", async () => {
  const input = fileURLToPath(
    new URL("../../core/test/fixtures/teamflow.postgrest.json", import.meta.url),
  );
  const result = await loadSource(
    { kind: "postgrest", input, baseUrl: "http://localhost:8090" },
    { root: "." },
  );
  expect(result.generated.dataSource.kind).toBe("postgrest");
  expect(result.generated.resources).toHaveLength(12);
  expect(result.generated.resources.every((resource) => resource.source === "postgrest")).toBe(
    true,
  );
  expect(
    (result.adapterOptions as PostgrestAdapterOptions | undefined)?.resources?.["memberships"]
      ?.primaryKey,
  ).toEqual(["organization_id", "user_id"]);
  expect(
    (result.adapterOptions as PostgrestAdapterOptions | undefined)?.resources?.["invitations"]
      ?.foreignKeys,
  ).toContainEqual({
    columns: ["organization_id"],
    resource: "organizations",
    referencedColumns: ["id"],
  });
  expect(result.warnings).toEqual(expect.arrayContaining([expect.stringMatching(/RLS/)]));
  expect(result.mapping).toBeUndefined();
});

it.each([
  ["openapi", "lumen-store.openapi.json"],
  ["postgrest", "teamflow.postgrest.json"],
] as const)("should_use_portable_snapshot_when_local_%s_is_loaded", async (kind, filename) => {
  const input = fileURLToPath(new URL(`../../core/test/fixtures/${filename}`, import.meta.url));
  const result = await loadSource({ kind, input, baseUrl: "http://localhost:8000" }, { root: "." });
  expect(result.generated.dataSource.specUrl).toBe("./openapi.json");
  expect(JSON.stringify(result.generated)).not.toContain(input);
  expect(result.document).toBeDefined();
});

it.each([
  ["remote", ["https://api.example.com/v1", "http://localhost:9000"], "http://localhost:8000"],
  ["loopback", ["http://localhost:9000/api"], "http://localhost:9000/api"],
  ["templated", ["http://localhost:{port}/api"], "http://localhost:8000"],
] as const)(
  "should_choose_safe_default_when_first_server_is_%s",
  async (_label, servers, expected) => {
    const document = JSON.parse(await readFile(fixture, "utf8"));
    document.servers = servers.map((url) => ({ url }));
    const root = await temporaryProject({ "openapi.json": JSON.stringify(document) });
    const result = await loadSource(
      { kind: "openapi", input: "openapi.json", baseUrl: "http://localhost:8000" },
      { root, preferSchemaUrl: true },
    );
    expect(result.generated.dataSource.baseUrl).toBe(expected);
    expect(result.declaredServers).toEqual(servers);
  },
);

it("should_keep_explicit_url_when_schema_has_a_different_server", async () => {
  const result = await loadSource(
    { kind: "openapi", input: fixture, baseUrl: "https://staging.example.com" },
    { root: ".", preferSchemaUrl: false },
  );
  expect(result.generated.dataSource.baseUrl).toBe("https://staging.example.com");
});

it("should_choose_local_default_when_probe_metadata_points_to_remote_api", async () => {
  const root = await temporaryProject({
    "probe.json": JSON.stringify({
      generated: {
        version: 1,
        dataSource: { kind: "rest", baseUrl: "https://api.example.com" },
        resources: [],
        operations: [],
      },
      collection: "array",
    }),
  });
  const result = await loadSource(
    { kind: "probe", input: "probe.json", baseUrl: "http://localhost:8000" },
    { root, preferSchemaUrl: true },
  );
  expect(result.generated.dataSource.baseUrl).toBe("http://localhost:8000");
  expect(result.declaredServers).toEqual(["https://api.example.com"]);
});

it("should_load_typescript_recipe_when_module_path_is_relative_to_project", async () => {
  const record = {
    name: "items",
    label: "Items",
    path: "/inventory/items",
    idField: "id",
    origin: "code",
    source: "code",
    fields: [
      { name: "id", label: "Id", type: "integer", nullable: false, required: true, readOnly: true },
    ],
    operations: { list: true, get: true, create: false, update: false, delete: false },
  };
  const root = await temporaryProject({
    "custom-recipe.ts": `export default {
      name: "inventory",
      patterns: ["**/*.record.json"],
      extract(files: { path: string; content: string }[]) {
        return files.map((file) => JSON.parse(file.content));
      },
    };`,
    "backend/items.record.json": JSON.stringify(record),
    "backend/vendor/ignored.record.json": "invalid",
  });
  const result = await loadSource(
    {
      kind: "code",
      recipe: "./custom-recipe.ts",
      input: "backend",
      baseUrl: "http://localhost:8000",
    },
    { root },
  );
  expect(result.generated.resources).toEqual([record]);
});

it.each([
  ["patterns", 'export default { name: "broken", patterns: [], extract() { return []; } };'],
  ["extract", 'export default { name: "broken", patterns: ["*.json"], extract: "invalid" };'],
] as const)("should_reject_recipe_module_when_%s_is_invalid", async (_label, content) => {
  const root = await temporaryProject({ "invalid.ts": content });
  await expect(readCode(root, "http://localhost:8000", "./invalid.ts")).rejects.toThrow(
    /Invalid recipe module.*(?:patterns|extract)/s,
  );
});

it("should_explain_registered_recipes_when_name_is_unknown", async () => {
  await expect(readCode(".", "http://localhost:8000", "rails")).rejects.toThrow(
    /laravel.*fastapi.*module path/i,
  );
});

it("should_infer_lumen_resources_when_reading_actual_laravel_example", async () => {
  const root = fileURLToPath(new URL("../../../examples/lumen-store", import.meta.url));
  const result = await readCode(root, "http://localhost:8000", "laravel");
  expect(result.generated.resources.map((resource) => resource.path)).toEqual([
    "/api/api-keys",
    "/api/categories",
    "/api/tags",
    "/api/products",
    "/api/customers",
    "/api/orders",
  ]);
  const categories = result.generated.resources.find((resource) => resource.name === "categories");
  expect(categories?.fields.map((field) => field.name)).toEqual(["id", "name", "parent_id"]);
  const products = result.generated.resources.find((resource) => resource.name === "products");
  expect(products?.fields.find((field) => field.name === "price")).toMatchObject({
    type: "number",
    required: true,
    constraints: { minimum: 0 },
  });
  expect(products?.fields.find((field) => field.name === "image")).toMatchObject({
    nullable: true,
  });
  expect(products?.fields.map((field) => field.name)).not.toEqual(
    expect.arrayContaining(["filter", "ids", "page", "per_page"]),
  );
  const customers = result.generated.resources.find((resource) => resource.name === "customers");
  expect(customers?.fields.find((field) => field.name === "name")).toMatchObject({
    type: "string",
    required: true,
    constraints: { maxLength: 120 },
  });
  expect(customers?.fields.find((field) => field.name === "email")).toMatchObject({
    type: "email",
    required: true,
    constraints: { maxLength: 255 },
  });
});

it("should_apply_configured_prefix_when_laravel_bootstrap_overrides_api_prefix", () => {
  const result = laravel.extract([
    {
      path: "routes/api.php",
      content: "Route::apiResource('products', ProductController::class);",
    },
    { path: "routes/web.php", content: "Route::resource('pages', PageController::class);" },
    {
      path: "bootstrap/app.php",
      content:
        "Application::configure()->withRouting(api: 'routes/api.php', apiPrefix: 'v2/api')->create();",
    },
  ]);
  expect(result.map((resource) => resource.path)).toEqual(["/v2/api/products", "/pages"]);
});

it("should_infer_number_when_laravel_cast_has_decimal_precision", () => {
  const result = laravel.extract([
    {
      path: "routes/api.php",
      content: "Route::apiResource('products', ProductController::class);",
    },
    {
      path: "app/Models/Product.php",
      content: "class Product { protected $casts = ['price' => 'decimal:2']; }",
    },
  ]);
  expect(result[0]?.fields.find((field) => field.name === "price")?.type).toBe("number");
});

it("should_exclude_query_fields_when_laravel_requests_are_not_for_store_or_update", () => {
  const result = laravel.extract([
    {
      path: "routes/api.php",
      content: "Route::apiResource('products', ProductController::class);",
    },
    { path: "app/Http/Requests/ListProductsRequest.php", content: "return ['page' => 'integer'];" },
    {
      path: "app/Http/Requests/BulkDeleteProductsRequest.php",
      content: "return ['ids' => ['array']];",
    },
  ]);
  expect(result[0]?.fields.map((field) => field.name)).toEqual(["id"]);
});

it("should_suggest_graphql_when_actual_fleetwatch_has_no_rest_resources", async () => {
  const root = fileURLToPath(new URL("../../../examples/fleetwatch", import.meta.url));
  const result = await readCode(root, "http://localhost:8000", "fastapi");
  expect(result.generated.resources).toEqual([]);
  expect(result.warnings).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/No resources.*fastapi/i),
      expect.stringContaining("--source graphql"),
      expect.stringContaining(
        "--source openapi --input http://localhost:8000/openapi.json --allow-read",
      ),
    ]),
  );
});

it("should_suggest_graphql_when_schema_exists_without_known_dependencies", async () => {
  const root = await temporaryProject({ "schema.graphql": "type Query { products: [String!]! }" });
  const result = await readCode(root, "http://localhost:8000", "fastapi");
  expect(result.warnings.some((warning) => warning.includes("--source graphql"))).toBe(true);
});

it("should_suggest_openapi_when_fastapi_has_no_inferred_resources", async () => {
  const root = await temporaryProject({
    "main.py": "from fastapi import FastAPI\napp = FastAPI()\n",
  });
  const result = await readCode(root, "http://localhost:8000", "fastapi");
  expect(result.warnings.some((warning) => /No resources.*fastapi/i.test(warning))).toBe(true);
  expect(result.warnings.some((warning) => warning.includes("admigo probe"))).toBe(true);
  expect(result.warnings.some((warning) => warning.includes("--source graphql"))).toBe(false);
});

it.each([
  "https://api.example.com?apikey=private-value",
  "https://user:private-value@api.example.com",
  "http://localhost:{port}/api?access_token=private-value",
] as const)("should_reject_secret_in_schema_when_server_is_%s", async (server) => {
  const document = {
    openapi: "3.1.0",
    info: { title: "Test", version: "1" },
    servers: [{ url: server }],
    paths: {},
  };
  const root = await temporaryProject({ "openapi.json": JSON.stringify(document) });
  await expect(
    loadSource(
      { kind: "openapi", input: "openapi.json", baseUrl: "http://localhost:8000" },
      { root },
    ),
  ).rejects.toThrow(/credential/i);
});

it("should_reject_secret_in_schema_when_postgrest_base_path_has_credentials", async () => {
  const root = await temporaryProject({
    "postgrest.json": JSON.stringify({
      swagger: "2.0",
      host: "localhost:8090",
      basePath: "/?apikey=private-value",
      schemes: ["http"],
      paths: {},
      definitions: {},
    }),
  });
  await expect(
    loadSource(
      { kind: "postgrest", input: "postgrest.json", baseUrl: "http://localhost:8090" },
      { root },
    ),
  ).rejects.toThrow(/credential/i);
});

it("should_hint_at_an_authenticated_export_when_the_schema_hides_its_tables", async () => {
  const root = await temporaryProject({
    "postgrest.json": JSON.stringify({
      swagger: "2.0",
      host: "localhost:8090",
      basePath: "/",
      schemes: ["http"],
      paths: {
        "/": { get: { responses: { "200": { description: "OK" } } } },
        "/rpc/my_permissions": { post: { responses: { "200": { description: "OK" } } } },
      },
    }),
  });

  const loading = loadSource(
    { kind: "postgrest", input: "postgrest.json", baseUrl: "http://localhost:8090" },
    { root },
  );

  await expect(loading).rejects.toMatchObject({
    code: "schema_hidden",
    safeMessage: expect.stringMatching(/no tables.*access token.*--input/s),
  });
});

it.each([
  ["non_array", '"invalid"'],
  ["invalid_resource", '[{ name: "items" }]'],
] as const)("should_reject_recipe_output_when_result_is_%s", async (_label, result) => {
  const root = await temporaryProject({
    "invalid.ts": `export default { name: "invalid", patterns: ["*.txt"], extract() { return ${result}; } };`,
  });
  await expect(readCode(root, "http://localhost:8000", "./invalid.ts")).rejects.toThrow(
    /Invalid recipe output/,
  );
});

it.each([
  ["localhost:8090", "http://localhost:8090/api"],
  ["api.example.com", "http://localhost:8000"],
] as const)("should_choose_safe_default_when_postgrest_host_is_%s", async (host, expected) => {
  const root = await temporaryProject({
    "postgrest.json": JSON.stringify({
      swagger: "2.0",
      host,
      basePath: "/api",
      schemes: ["http"],
      paths: {},
      definitions: {},
    }),
  });
  const result = await loadSource(
    { kind: "postgrest", input: "postgrest.json", baseUrl: "http://localhost:8000" },
    { root, preferSchemaUrl: true },
  );
  expect(result.generated.dataSource.baseUrl).toBe(expected);
  expect(result.declaredServers).toEqual([`http://${host}/api`]);
});

it("should_introspect_graphql_over_get_only_after_read_consent", async () => {
  const sdl = await readFile(
    new URL("../../core/test/fixtures/fleetwatch.graphql", import.meta.url),
    "utf8",
  );
  const introspection = introspectionFromSchema(buildSchema(sdl));
  const requests: { method: string | undefined; url: URL }[] = [];
  const endpoint = await api((request, response) => {
    requests.push({ method: request.method, url: new URL(request.url!, "http://localhost") });
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ data: introspection }));
  });
  const source = { kind: "graphql" as const, input: endpoint, baseUrl: endpoint };
  await expect(loadSource(source, { root: "." })).rejects.toThrow(/consent/);
  expect(requests).toEqual([]);
  const result = await loadSource(source, { root: ".", permission: { allowRead: true } });
  expect(requests).toHaveLength(1);
  expect(requests[0]?.method).toBe("GET");
  expect(requests[0]?.url.searchParams.get("query")).toContain("IntrospectionQuery");
  expect(result.generated.resources).toHaveLength(11);
  expect(result.adapterOptions).toHaveProperty("metadata.resources.regions.list", "regions");
});

it.each(['"Public API"', '"""Public API"""'])(
  "should_load_graphql_sdl_when_it_starts_with_description_%s",
  async (description) => {
    const sdl = `${description}\n${await readFile(new URL("../../core/test/fixtures/fleetwatch.graphql", import.meta.url), "utf8")}`;
    const root = await temporaryProject({ "schema.graphql": sdl });
    const result = await loadSource(
      { kind: "graphql", input: "schema.graphql", baseUrl: "http://localhost:8000/graphql" },
      { root },
    );
    expect(result.generated.resources).toHaveLength(11);
  },
);

it("should_pick_flat_laravel_filters_when_a_laravel_spec_declares_no_bracket_filters", async () => {
  const catalog = fileURLToPath(
    new URL("../../core/test/fixtures/scramble-catalog.openapi.json", import.meta.url),
  );
  const result = await loadSource(
    { kind: "openapi", input: catalog, baseUrl: "http://127.0.0.1:8000/admin-api" },
    { root: "." },
  );

  expect(result.mapping).toMatchObject({
    filter: { param: "{field}", booleans: { true: "1", false: "0" } },
    response: { itemsPath: "data", totalPath: "meta.total" },
  });
});

it("should_report_what_the_openapi_import_skipped", async () => {
  const operations = fileURLToPath(
    new URL("../../core/test/fixtures/scramble-operations.openapi.json", import.meta.url),
  );
  const result = await loadSource(
    { kind: "openapi", input: operations, baseUrl: "http://127.0.0.1:8100/admin-api" },
    { root: "." },
  );

  expect(result.warnings).toContainEqual(expect.stringContaining('"scan-logs"'));
});

it("should_not_assume_spatie_filters_when_a_laravel_app_does_not_use_the_query_builder", async () => {
  const root = await temporaryProject({
    "composer.json": JSON.stringify({ require: { "laravel/framework": "^12.0" } }),
    "routes/api.php": "<?php Route::apiResource('posts', PostController::class);",
    "app/Models/Post.php": "<?php class Post { protected $fillable = ['title']; }",
  });

  const result = await readCode(root, "http://localhost:8000", "laravel");

  expect(result.mapping).toMatchObject({ filter: { param: "{field}" } });
});

it("should_pass_recipe_resource_hints_to_graphql_introspection", async () => {
  const sdl = await readFile(
    new URL("../../core/test/fixtures/fleetwatch.graphql", import.meta.url),
    "utf8",
  );
  const filterValues = { status: { AVAILABLE: "available" } };
  const root = await temporaryProject({
    "schema.graphql": sdl,
    "fleet-recipe.ts": `export default {
      name: "fleet",
      resourceHints() {
        return { vehicles: { filterValues: ${JSON.stringify(filterValues)} } };
      },
    };`,
  });

  const result = await loadSource(
    {
      kind: "graphql",
      input: "schema.graphql",
      recipe: "./fleet-recipe.ts",
      baseUrl: "http://localhost:8000/graphql",
    },
    { root },
  );

  expect(result.adapterOptions).toMatchObject({
    metadata: { resources: { vehicles: { filterValues } } },
  });
});

it("should_pass_recipe_resource_hints_to_postgrest_introspection", async () => {
  const spec = await readFile(
    new URL("../../core/test/fixtures/teamflow.postgrest.json", import.meta.url),
    "utf8",
  );
  const projectKey = {
    columns: ["organization_id", "project_id"],
    resource: "projects",
    referencedColumns: ["organization_id", "id"],
  };
  const root = await temporaryProject({
    "spec.json": spec,
    "team-recipe.ts": `export default {
      name: "team",
      resourceHints() {
        return { tasks: { foreignKeys: [${JSON.stringify(projectKey)}] } };
      },
    };`,
  });

  const result = await loadSource(
    {
      kind: "postgrest",
      input: "spec.json",
      recipe: "./team-recipe.ts",
      baseUrl: "http://localhost:3000",
    },
    { root },
  );

  const tasks = result.generated.resources.find((resource) => resource.name === "tasks");
  expect(tasks?.fields.find((field) => field.name === "project_id")?.relation).toMatchObject({
    resource: "projects",
  });
});
