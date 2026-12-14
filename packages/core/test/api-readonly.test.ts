import { describe, expectTypeOf, it } from "vitest";
import type { AdminError, ConfigIssue, ConfigOverrides, ResolvedConfig } from "../src/index.js";
import type { validateConfig } from "../src/index.js";
import type { InvokeInput } from "../src/adapter/index.js";
import type { RestAdapterOptions, introspectOpenApi } from "../src/openapi/index.js";

type ErrorFields = Pick<AdminError, "kind" | "status" | "fieldErrors" | "formError" | "delivery">;
type ErrorOptions = NonNullable<ConstructorParameters<typeof AdminError>[2]>;
type ResourceEntry = NonNullable<ConfigOverrides["resources"]>[string];
type ResourceOverride = Exclude<ResourceEntry, { readonly path: string }>;
type OperationOverride = NonNullable<ConfigOverrides["operations"]>[string];
type RelationOverride = NonNullable<ResourceOverride["relations"]>[string];
type DataSourceOverride = NonNullable<ConfigOverrides["dataSource"]>;
type ResolvedConfigRest = Omit<ResolvedConfig, "dataSource">;
type ResolvedDataSource = Pick<ResolvedConfig["dataSource"], "kind" | "baseUrl">;
type IntrospectOptions = Parameters<typeof introspectOpenApi>[1];
type RequestValues = Readonly<Record<string, string>>;
type HeadersResult = Awaited<ReturnType<NonNullable<RestAdapterOptions["headers"]>>>;
type QueryResult = Awaited<ReturnType<NonNullable<RestAdapterOptions["query"]>>>;

describe("public types are readonly", () => {
  it("should_be_readonly_when_reading_admin_error_fields", () => {
    expectTypeOf<ErrorFields>().toEqualTypeOf<Readonly<ErrorFields>>();
    expectTypeOf<ErrorOptions>().toEqualTypeOf<Readonly<ErrorOptions>>();
    expectTypeOf<NonNullable<AdminError["fieldErrors"]>>().toEqualTypeOf<
      Readonly<Record<string, readonly string[]>>
    >();
  });

  it("should_be_readonly_when_reading_config_overrides", () => {
    expectTypeOf<ConfigOverrides>().toEqualTypeOf<Readonly<ConfigOverrides>>();
    expectTypeOf<ResourceOverride>().toEqualTypeOf<Readonly<ResourceOverride>>();
    expectTypeOf<OperationOverride>().toEqualTypeOf<Readonly<OperationOverride>>();
    expectTypeOf<RelationOverride>().toEqualTypeOf<Readonly<RelationOverride>>();
    expectTypeOf<DataSourceOverride>().toEqualTypeOf<Readonly<DataSourceOverride>>();
    expectTypeOf<NonNullable<ConfigOverrides["exclude"]>>().toEqualTypeOf<readonly string[]>();
    expectTypeOf<NonNullable<ResourceOverride["hiddenFields"]>>().toEqualTypeOf<
      readonly string[]
    >();
    expectTypeOf<NonNullable<OperationOverride["placement"]>>().toExtend<readonly unknown[]>();
    expectTypeOf<NonNullable<OperationOverride["placement"]>>().not.toExtend<unknown[]>();
  });

  it("should_be_readonly_when_reading_resolved_config_and_issues", () => {
    expectTypeOf<ResolvedConfigRest>().toEqualTypeOf<Readonly<ResolvedConfigRest>>();
    expectTypeOf<ResolvedDataSource>().toEqualTypeOf<Readonly<ResolvedDataSource>>();
    expectTypeOf<ConfigIssue>().toEqualTypeOf<Readonly<ConfigIssue>>();
    expectTypeOf<ReturnType<typeof validateConfig>>().toEqualTypeOf<readonly ConfigIssue[]>();
  });

  it("should_be_readonly_when_reading_invoke_input", () => {
    expectTypeOf<InvokeInput>().toEqualTypeOf<Readonly<InvokeInput>>();
    expectTypeOf<NonNullable<InvokeInput["path"]>>().toEqualTypeOf<
      Readonly<Record<string, string | number>>
    >();
    expectTypeOf<NonNullable<InvokeInput["query"]>>().toEqualTypeOf<
      Readonly<Record<string, unknown>>
    >();
    expectTypeOf<NonNullable<InvokeInput["headers"]>>().toEqualTypeOf<RequestValues>();
  });

  it("should_be_readonly_when_reading_openapi_options", () => {
    expectTypeOf<IntrospectOptions>().toEqualTypeOf<Readonly<IntrospectOptions>>();
    expectTypeOf<RestAdapterOptions>().toEqualTypeOf<Readonly<RestAdapterOptions>>();
    expectTypeOf<HeadersResult>().toEqualTypeOf<RequestValues>();
    expectTypeOf<QueryResult>().toEqualTypeOf<RequestValues>();
  });
});
