import { describe, expectTypeOf, it } from "vitest";
import type { ReadonlyDeep } from "type-fest";
import type { z } from "zod";
import type { RestAdapterOptions } from "../../src/openapi/index.js";
import type { mappingSchema } from "../../src/openapi/mapping.js";
import type { RestQueryMapping } from "../../src/openapi/mapping-types.js";
import type { RestQueryMapping as PublicRestQueryMapping } from "../../src/openapi/index.js";

type SchemaMapping = ReadonlyDeep<z.infer<typeof mappingSchema>>;
type ConfigMapping = NonNullable<RestAdapterOptions["mapping"]>;

describe("RestQueryMapping type", () => {
  it("should_equal_schema_output_when_comparing_hand_written_type", () => {
    expectTypeOf<RestQueryMapping>().toEqualTypeOf<SchemaMapping>();
  });

  it("should_export_hand_written_type_when_reading_openapi_entry", () => {
    expectTypeOf<PublicRestQueryMapping>().toEqualTypeOf<RestQueryMapping>();
  });

  it("should_fit_adapter_mapping_when_typed_with_rest_query_mapping", () => {
    expectTypeOf<RestQueryMapping>().toExtend<ConfigMapping>();
  });
});
