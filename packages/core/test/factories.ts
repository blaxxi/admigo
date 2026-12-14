import type { ActionDef, FieldDef, ResourceDef, OperationDef } from "../src/model/index.js";
import type { GeneratedConfig, ResolvedConfig } from "../src/config/types.js";

export function makeField(overrides: Partial<FieldDef> = {}): FieldDef {
  return {
    name: "title",
    type: "string",
    label: "Title",
    nullable: false,
    readOnly: false,
    required: false,
    ...overrides,
  };
}

export function makeResource(overrides: Partial<ResourceDef> = {}): ResourceDef {
  return {
    name: "products",
    label: "Products",
    path: "/products",
    idField: "id",
    fields: [makeField({ name: "id", type: "integer", label: "ID", readOnly: true })],
    operations: { list: true, get: true, create: true, update: true, delete: true },
    ...overrides,
  };
}

export function makeOperation(overrides: Partial<OperationDef> = {}): OperationDef {
  return {
    id: "products.bulkArchive",
    method: "post",
    path: "/products/bulk-archive",
    label: "Bulk archive",
    tags: [],
    params: [],
    resource: "products",
    scope: "collection",
    ...overrides,
  };
}

export function makeGenerated(overrides: Partial<GeneratedConfig> = {}): GeneratedConfig {
  return {
    version: 1,
    dataSource: {
      kind: "openapi",
      specUrl: "https://api.example.com/openapi.json",
      baseUrl: "https://api.example.com",
    },
    resources: [makeResource()],
    operations: [],
    ...overrides,
  };
}

const REST_BASE_URL = "https://api.test";

interface RestConfigOverrides {
  readonly baseUrl?: string;
  readonly operations?: readonly OperationDef[];
  readonly resources?: readonly ResourceDef[];
}

export function restConfig(
  overrides: RestConfigOverrides = {},
): Pick<ResolvedConfig, "dataSource" | "operations" | "resources"> {
  return {
    dataSource: {
      kind: "rest",
      baseUrl: overrides.baseUrl ?? REST_BASE_URL,
    },
    operations: overrides.operations ?? [],
    resources: overrides.resources ?? [makeResource()],
  };
}

export function makeCatalog(
  resources: readonly ResourceDef[],
  operations: readonly OperationDef[] = [],
  actions: readonly ActionDef[] = [],
): Pick<ResolvedConfig, "resources" | "operations" | "actions"> {
  return { resources, operations, actions };
}
