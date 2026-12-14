import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { composeKinds, defineKind, findKind } from "../../../src/shared/config";

const SCORE: FieldDef = {
  name: "score",
  type: "integer",
  format: "score",
  label: "Score",
  nullable: true,
  readOnly: false,
  required: false,
};
const NUMBER = (value: unknown) => (typeof value === "number" ? value : undefined);

describe("field kind registry", () => {
  it("should_pass_a_value_when_the_kind_rule_throws", () => {
    const [kind] = composeKinds(
      [
        defineKind({
          name: "score",
          parse: NUMBER,
          text: String,
          validate: () => {
            throw new Error("Broken rule");
          },
        }),
      ],
      [],
    );

    expect(kind?.validate?.(3, SCORE)).toBeUndefined();
  });

  it("should_skip_a_matcher_that_throws_and_try_the_next_kind", () => {
    const kinds = composeKinds(
      [
        defineKind({
          name: "broken",
          parse: NUMBER,
          text: String,
          match: () => {
            throw new Error("Broken matcher");
          },
        }),
        defineKind({
          name: "score",
          parse: NUMBER,
          text: String,
          match: (field) => field.format === "score",
        }),
      ],
      [],
    );

    expect(findKind({ kinds, statuses: {} }, SCORE, "products")?.name).toBe("score");
  });

  it("should_prefer_a_status_style_over_a_matcher_and_a_named_kind_over_both", () => {
    const kinds = composeKinds(
      [defineKind({ name: "score", parse: NUMBER, text: String, match: () => true })],
      [],
    );
    const styled = { "products.score": { 1: { glyph: "check", hue: "green" } } };

    expect(findKind({ kinds, statuses: styled }, SCORE, "products")).toBeUndefined();
    expect(
      findKind(
        { kinds, statuses: styled, fields: { products: { score: { kind: "score" } } } },
        SCORE,
        "products",
      )?.name,
    ).toBe("score");
  });

  it("should_reject_a_kind_without_a_name", () => {
    expect(() => defineKind({ name: " ", parse: NUMBER, text: String })).toThrow(
      "A field kind needs a name.",
    );
  });
});
