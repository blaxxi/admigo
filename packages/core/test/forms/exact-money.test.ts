import { describe, expect, it } from "vitest";
import { createAdmin, defineConfig, resolveConfig } from "../../src/index.js";
import type { FieldDef } from "../../src/model/index.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";

interface CapturedIssue {
  readonly code: string;
  readonly field: string;
  readonly params: Readonly<Record<string, string | number>>;
}

const FIELD = "creditMicros";
const MICROS = { scale: "minor", exponent: 6, encoding: "string" } as const;
const UNSIGNED = "^(0|[1-9][0-9]{0,14})$";
const SIGNED = "^-?\\d+$";
const FIFTEEN_NINES = "999999999999999";
const SIXTEEN_DIGITS = "1000000000000000";
const BEYOND_SAFE = "9007199254740993";

async function issuesOf(field: Partial<FieldDef>, value: unknown): Promise<CapturedIssue[]> {
  const issues: CapturedIssue[] = [];
  const resource = makeResource({
    fields: [makeField({ name: FIELD, type: "money", money: MICROS, ...field })],
  });
  const config = resolveConfig(makeGenerated({ resources: [resource] }), defineConfig({}));
  const admin = createAdmin(config, {
    adapter: fakeAdapter().adapter,
    formatIssue: (issue) => {
      issues.push(issue);
      return issue.code;
    },
  });
  await admin
    .resource(resource.name)
    .form("create")
    .schema["~standard"].validate({
      [FIELD]: value,
    });
  return issues;
}

async function codesOf(field: Partial<FieldDef>, value: unknown): Promise<string[]> {
  return (await issuesOf(field, value)).map((issue) => issue.code);
}

describe("exact money values", () => {
  it.each(["0", "125437500", "-5000000", BEYOND_SAFE, 42])(
    "should_accept_an_integer_amount_when_the_scale_is_minor_%#",
    async (value) => {
      expect(await codesOf({}, value)).toEqual([]);
    },
  );

  it("should_ask_for_fewer_decimals_when_the_typed_amount_is_finer_than_the_exponent", async () => {
    expect(await issuesOf({}, "1.2345678")).toEqual([
      { code: "precision", field: FIELD, params: { digits: 6 } },
    ]);
  });

  it.each(["abc", "1.2.3", "--5", "", "."])(
    "should_report_the_amount_format_when_the_typed_text_is_not_a_number_%#",
    async (value) => {
      expect(await issuesOf({}, value)).toEqual([
        { code: "format", field: FIELD, params: { format: "money" } },
      ]);
    },
  );

  it("should_refuse_a_negative_amount_when_the_pattern_has_no_sign", async () => {
    expect(await codesOf({ constraints: { pattern: UNSIGNED } }, "-5000000")).toEqual(["negative"]);
    expect(await codesOf({ constraints: { pattern: SIGNED } }, "-5000000")).toEqual([]);
  });

  it("should_refuse_a_negative_amount_when_the_minimum_is_zero", async () => {
    expect(await codesOf({ constraints: { minimum: 0 } }, "-1")).toEqual(["negative"]);
  });

  it("should_refuse_an_amount_when_it_has_more_digits_than_the_pattern_allows", async () => {
    expect(await codesOf({ constraints: { pattern: UNSIGNED } }, FIFTEEN_NINES)).toEqual([]);
    expect(await codesOf({ constraints: { pattern: UNSIGNED } }, SIXTEEN_DIGITS)).toEqual([
      "tooLarge",
    ]);
  });

  it("should_compare_the_maximum_exactly_when_the_amount_is_beyond_safe_integers", async () => {
    const field = { constraints: { maximum: 9007199254740992 } };

    expect(await codesOf(field, "9007199254740992")).toEqual([]);
    expect(await codesOf(field, BEYOND_SAFE)).toEqual(["tooLarge"]);
  });

  it("should_keep_number_bounds_when_the_amount_is_a_number", async () => {
    expect(await codesOf({ constraints: { minimum: 10 } }, 5)).toEqual(["minimum"]);
  });

  it("should_reject_a_fraction_when_the_scale_is_minor_and_the_value_is_a_number", async () => {
    expect(new Set(await codesOf({}, 1.5))).toEqual(new Set(["type"]));
  });

  it("should_accept_a_decimal_string_when_the_scale_is_decimal", async () => {
    const decimal = { money: { scale: "decimal", encoding: "string" } } as const;

    expect(await codesOf(decimal, "19.99")).toEqual([]);
    expect(await codesOf(decimal, "19,99")).toEqual(["format"]);
  });
});
