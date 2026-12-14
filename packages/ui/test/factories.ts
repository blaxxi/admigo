import { createAdmin, resolveConfig } from "@admigo/core";
import type {
  Admin,
  AdminResource,
  AggregateBucket,
  AggregateRequest,
  ConfigOverrides,
} from "@admigo/core";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import { createRestAdapter, introspectOpenApi } from "@admigo/core/openapi";
import type { RequestHandler } from "msw";
import lumenStoreSpec from "../../core/test/fixtures/lumen-store.openapi.json" with { type: "json" };
import { LUMEN_BASE_URL, lumenFetch } from "./msw/lumen";
import type { LumenRecord } from "./msw/lumen";

const LUMEN_SPEC_URL = "http://lumen.test/docs/api.json";
const PRODUCT_PRICE = 10;
const LUMEN_GENERATED = introspectOpenApi(lumenStoreSpec, {
  specUrl: LUMEN_SPEC_URL,
  baseUrl: LUMEN_BASE_URL,
  mapping: "laravel",
});

type Spec = typeof lumenStoreSpec;
type AdminOptions = Pick<Parameters<typeof createAdmin>[1], "permissions" | "formatIssue">;
export type PermissionSource = NonNullable<AdminOptions["permissions"]>;

export function lumenSpecWith(
  schemas: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, unknown>>>>>>,
): Spec {
  const spec: Spec = structuredClone(lumenStoreSpec);
  for (const [name, properties] of Object.entries(schemas)) {
    const schema: unknown = Reflect.get(spec.components.schemas, name);
    if (typeof schema !== "object" || schema === null) throw new Error(`No schema ${name}.`);
    const current: unknown = Reflect.get(schema, "properties");
    Reflect.set(schema, "properties", {
      ...(typeof current === "object" ? current : {}),
      ...properties,
    });
  }
  return spec;
}

export function createTestAdmin(
  handlers: readonly RequestHandler[] = [],
  overrides: ConfigOverrides = {},
  restOptions: RestAdapterOptions = {},
  spec?: Spec,
  adminOptions: AdminOptions = {},
): Admin {
  const mapping = restOptions.mapping ?? "laravel";
  const generated =
    mapping === "laravel" && spec === undefined
      ? LUMEN_GENERATED
      : introspectOpenApi(spec ?? lumenStoreSpec, {
          specUrl: LUMEN_SPEC_URL,
          baseUrl: LUMEN_BASE_URL,
          mapping,
        });
  const config = resolveConfig(generated, {
    ...overrides,
    dataSource: overrides.dataSource,
  });
  return createAdmin(config, {
    ...adminOptions,
    adapter: createRestAdapter(config, { ...restOptions, mapping, fetch: lumenFetch(handlers) }),
  });
}

export function withResources(
  admin: Admin,
  change: (resource: AdminResource) => AdminResource | undefined,
): Admin {
  const resources = admin.resources.flatMap((resource) => change(resource) ?? []);
  const byName = new Map(resources.map((resource) => [resource.def.name, resource]));
  const findResource = (name: string | undefined) =>
    name === undefined ? undefined : byName.get(name);
  const resource = (name: string): AdminResource => {
    const found = findResource(name);
    if (found === undefined) throw new Error(`No resource ${name}.`);
    return found;
  };
  return { ...admin, resources, resource, findResource };
}

export function hourlyAggregates(
  admin: Admin,
  hours: readonly AggregateBucket[] = [],
): { readonly admin: Admin; readonly buckets: () => readonly string[] } {
  const sent: AggregateRequest[] = [];
  const hourly = withResources(admin, (resource) => ({
    ...resource,
    capabilities: () => ({ ...resource.capabilities(), aggregate: "native", hourBuckets: true }),
    aggregate: (request, options) => {
      sent.push(request);
      return request.groupBy?.bucket === "hour"
        ? Promise.resolve(hours)
        : resource.aggregate(request, options);
    },
  }));
  const buckets = () => sent.flatMap((request) => request.groupBy?.bucket ?? []);
  return { admin: hourly, buckets };
}

export function product(id: number, overrides: LumenRecord = {}): LumenRecord {
  return {
    id,
    name: { en: `Product ${id}` },
    description: { en: `About product ${id}` },
    price: PRODUCT_PRICE,
    status: "active",
    category_id: 1,
    image_url: null,
    images: [],
    tags: [],
    ...overrides,
  };
}

export function customer(id: number, overrides: LumenRecord = {}): LumenRecord {
  return {
    id,
    name: `Customer ${id}`,
    email: `customer${id}@example.test`,
    phone: null,
    phones: [],
    socials: [],
    created_at: "2026-11-01T09:00:00Z",
    updated_at: "2026-11-01T09:00:00Z",
    ...overrides,
  };
}

export function order(id: number, overrides: LumenRecord = {}): LumenRecord {
  return {
    id,
    customer_id: 1,
    customer: customer(1),
    status: "paid",
    total: 184.5,
    refunded: 0,
    refunds: [],
    lines: [],
    placed_on: "2026-11-03",
    payment: { method: "card", brand: "visa", last4: "4242" },
    created_at: "2026-11-03T09:00:00Z",
    updated_at: "2026-11-03T09:00:00Z",
    ...overrides,
  };
}

export function products(count: number): LumenRecord[] {
  return Array.from({ length: count }, (_, index) => product(index + 1));
}

export function productName(row: LumenRecord | undefined): string {
  const name = row?.["name"];
  if (typeof name === "string") return name;
  return typeof name === "object" && name !== null && "en" in name ? String(name.en) : "";
}
