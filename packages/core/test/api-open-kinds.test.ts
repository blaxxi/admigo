import { describe, expectTypeOf, it } from "vitest";
import type { ConfigOverrides, GeneratedConfig } from "../src/index.js";
import type { AdapterCapabilities } from "../src/adapter/index.js";

type DataSource = GeneratedConfig["dataSource"];
type DataSourceKind = DataSource["kind"];
type OverrideKind = NonNullable<ConfigOverrides["dataSource"]>["kind"];

const CUSTOM_SOURCE = { kind: "graphql", baseUrl: "https://api.test/graphql" } as const;

describe("open kinds", () => {
  it("should_accept_custom_kind_when_typing_data_source", () => {
    expectTypeOf(CUSTOM_SOURCE).toExtend<DataSource>();
    expectTypeOf<OverrideKind>().toEqualTypeOf<DataSourceKind | undefined>();
  });

  it("should_keep_known_literals_when_reading_data_source_kind", () => {
    expectTypeOf<"openapi">().toExtend<DataSourceKind>();
    expectTypeOf<"rest">().toExtend<DataSourceKind>();
    expectTypeOf<DataSourceKind>().not.toEqualTypeOf<string>();
  });

  it("should_accept_custom_strategies_when_typing_capabilities", () => {
    expectTypeOf<"batchEndpoint">().toExtend<AdapterCapabilities["getMany"]>();
    expectTypeOf<"transaction">().toExtend<AdapterCapabilities["bulk"]>();
    expectTypeOf<AdapterCapabilities["getMany"]>().not.toEqualTypeOf<string>();
    expectTypeOf<AdapterCapabilities["bulk"]>().not.toEqualTypeOf<string>();
  });
});
