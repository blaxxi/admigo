import { describe, expect, expectTypeOf, it } from "vitest";
import { createAdmin, defineConfig, resolveConfig } from "../../src/index.js";
import type { ConfigOverrides, GeneratedConfig, ResolvedConfig } from "../../src/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeGenerated } from "../factories.js";

const CRUD = { list: true, get: true, create: true, update: true, delete: true } as const;

const generated = {
  version: 1,
  dataSource: {
    kind: "openapi",
    specUrl: "https://api.test/openapi.json",
    baseUrl: "https://api.test",
  },
  resources: [
    {
      name: "products",
      label: "Products",
      path: "/products",
      idField: "id",
      fields: [],
      operations: CRUD,
    },
    {
      name: "orders",
      label: "Orders",
      path: "/orders",
      idField: "id",
      fields: [],
      operations: CRUD,
    },
  ],
  operations: [
    {
      id: "orders.refund",
      method: "post",
      path: "/orders/{order}/refund",
      label: "Refund",
      tags: [],
      params: [],
      resource: "orders",
      scope: "member",
    },
    {
      id: "products.bulkArchive",
      method: "post",
      path: "/products/bulk-archive",
      label: "Bulk archive",
      tags: [],
      params: [],
      resource: "products",
      scope: "collection",
    },
    { id: "me", method: "get", path: "/me", label: "Me", tags: [], params: [], scope: "other" },
  ],
} as const satisfies GeneratedConfig;

type GeneratedResource = "products" | "orders";
type GeneratedOperation = "orders.refund" | "products.bulkArchive" | "me";

function adminOf<N extends string, O extends string>(config: ResolvedConfig<N, O>) {
  return createAdmin(config, { adapter: fakeAdapter().adapter });
}

const typedAdmin = adminOf(resolveConfig(generated));

type AcceptsOrder<O> = O extends Parameters<typeof resolveConfig<typeof generated, O>>[1]
  ? true
  : false;

describe("typed resource and operation names", () => {
  it("should_accept_only_resolved_names_when_order_is_typed", () => {
    expectTypeOf<
      AcceptsOrder<{ readonly order: readonly ["orders", "products"] }>
    >().toEqualTypeOf<true>();
    expectTypeOf<AcceptsOrder<{ readonly order: readonly ["prodcts"] }>>().toEqualTypeOf<false>();
    expectTypeOf<
      AcceptsOrder<{ readonly order: readonly ["orders"]; readonly exclude: readonly ["orders"] }>
    >().toEqualTypeOf<false>();
  });

  it("should_accept_known_names_when_generated_config_is_const", () => {
    expectTypeOf(typedAdmin.resource).parameter(0).toEqualTypeOf<GeneratedResource>();
    expectTypeOf(typedAdmin.operationForm).parameter(0).toEqualTypeOf<GeneratedOperation>();
    expectTypeOf(typedAdmin.invoke).parameter(0).toEqualTypeOf<GeneratedOperation>();
    expect(typedAdmin.resource("products").def.name).toBe("products");
  });

  it("should_reject_unknown_names_when_generated_config_is_const", () => {
    expectTypeOf<"prodcts">().not.toExtend<Parameters<typeof typedAdmin.resource>[0]>();
    expectTypeOf<"orders.refnd">().not.toExtend<Parameters<typeof typedAdmin.operationForm>[0]>();
    expectTypeOf<"orders.refnd">().not.toExtend<Parameters<typeof typedAdmin.invoke>[0]>();
  });

  it("should_read_typed_operation_ids_when_admin_config_is_typed", () => {
    expectTypeOf(typedAdmin.config.operations[0]?.id).toEqualTypeOf<
      GeneratedOperation | undefined
    >();
    expect(typedAdmin.config.operations.map((operation) => operation.id)).toContain("me");
  });

  it("should_type_config_names_when_resolving_const_config", () => {
    const config = resolveConfig(generated);

    expectTypeOf(config).toEqualTypeOf<ResolvedConfig<GeneratedResource, GeneratedOperation>>();
    expectTypeOf(config.resources[0]?.name).toEqualTypeOf<GeneratedResource | undefined>();
    expectTypeOf(config.operations[0]?.id).toEqualTypeOf<GeneratedOperation | undefined>();
  });

  it("should_add_manual_and_drop_excluded_names_when_overrides_are_const", () => {
    const overrides = defineConfig({
      resources: {
        reports: {
          label: "Reports",
          path: "/reports",
          idField: "id",
          fields: [],
          operations: CRUD,
        },
        products: { label: "Catalog" },
      },
      exclude: ["orders"],
      operations: { me: { hidden: true } },
    });
    const admin = adminOf(resolveConfig(generated, overrides));

    expectTypeOf(admin.resource).parameter(0).toEqualTypeOf<"products" | "reports">();
    expectTypeOf(admin.invoke).parameter(0).toEqualTypeOf<"products.bulkArchive">();
    expect(admin.resources.map((handle) => handle.def.name)).toEqual(["products", "reports"]);
  });

  it("should_keep_manual_name_when_it_is_also_excluded", () => {
    const overrides = defineConfig({
      resources: {
        reports: {
          label: "Reports",
          path: "/reports",
          idField: "id",
          fields: [],
          operations: CRUD,
        },
      },
      exclude: ["reports"],
    });
    const admin = adminOf(resolveConfig(generated, overrides));

    expectTypeOf(admin.resource).parameter(0).toEqualTypeOf<GeneratedResource | "reports">();
    expect(admin.resources.map((handle) => handle.def.name)).toContain("reports");
  });

  it("should_keep_generated_names_when_overrides_are_widened", () => {
    const overrides: ConfigOverrides = {
      exclude: ["orders"],
      operations: { me: { hidden: true } },
    };
    const admin = adminOf(resolveConfig(generated, overrides));

    expectTypeOf(admin.resource).parameter(0).toEqualTypeOf<GeneratedResource>();
    expectTypeOf(admin.invoke).parameter(0).toEqualTypeOf<GeneratedOperation>();
  });

  it("should_accept_any_string_when_config_is_not_const", () => {
    const fromTyped = createAdmin(resolveConfig(makeGenerated()), {
      adapter: fakeAdapter().adapter,
    });
    const parsed: unknown = JSON.parse(JSON.stringify(makeGenerated()));
    const fromJson = createAdmin(resolveConfig(parsed), { adapter: fakeAdapter().adapter });

    expectTypeOf(fromTyped.resource).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(fromTyped.operationForm).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(fromJson.resource).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(fromJson.invoke).parameter(0).toEqualTypeOf<string>();
  });

  it("should_keep_default_names_when_resolved_config_has_no_type_arguments", () => {
    expectTypeOf<ResolvedConfig>().toEqualTypeOf<ResolvedConfig<string, string>>();
  });
});
