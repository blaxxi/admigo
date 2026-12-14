import { describe, expect, it } from "vitest";
import { loadedVariants } from "../../../src/features/edit-record/model/union-variants";

describe("union variants from an endpoint", () => {
  it("should_turn_served_types_into_variants_with_fields", () => {
    const variants = loadedVariants(
      { discriminator: "type", variants: [], variantsFrom: { operationId: "promocodes.types" } },
      {
        data: [
          {
            name: "percent",
            label: "Percent off",
            fields: [{ name: "percent", type: "integer", required: true }],
          },
          {
            name: "free_report",
            fields: [{ name: "report", type: "select", options: ["cedar", "acorn"] }],
          },
        ],
      },
    );

    expect(variants).toEqual([
      {
        value: "percent",
        label: "Percent off",
        fields: [expect.objectContaining({ name: "percent", type: "integer", required: true })],
      },
      {
        value: "free_report",
        label: "Free report",
        fields: [
          expect.objectContaining({
            name: "report",
            type: "enum",
            enumValues: ["cedar", "acorn"],
          }),
        ],
      },
    ]);
  });
});
