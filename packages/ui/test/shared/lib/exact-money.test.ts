import { compareExact as compareAmounts } from "@admigo/core/primitives";
import { describe, expect, it } from "vitest";
import {
  addAmounts,
  amountText,
  changeRatio,
  currencyDigits,
  exactAmount,
  exactDigits,
  listDigits,
  majorAmount,
  majorUnits,
  moneyFormatter,
  moneyParts,
  summaryDigits,
  typedAmount,
} from "../../../src/shared/lib/format/money";

const LANGUAGE = "en-US";
const MICROS = { scale: "minor", exponent: 6 } as const;

function major(value: unknown): string | undefined {
  const amount = majorAmount(value, MICROS, "USD");
  return amount === undefined ? undefined : amountText(amount);
}

function amount(value: string) {
  const parsed = exactAmount(value);
  if (parsed === undefined) throw new Error(`not an amount: ${value}`);
  return parsed;
}

describe("exact amounts", () => {
  it.each([
    ["125437500", "125.4375"],
    ["-5000000", "-5"],
    ["1", "0.000001"],
    ["0", "0"],
    ["123456789012345678", "123456789012.345678"],
    [42, "0.000042"],
  ])("should_shift_micro_units_to_the_major_amount_exactly_%#", (value, expected) => {
    expect(major(value)).toBe(expected);
  });

  it.each(["1.5", "abc", "", null, 1.5, Number.NaN])(
    "should_refuse_a_minor_amount_when_it_is_not_an_integer_%#",
    (value) => {
      expect(major(value)).toBeUndefined();
    },
  );

  it("should_use_the_currency_digits_when_minor_money_has_no_exponent", () => {
    const shown = majorAmount(1999, { scale: "minor" }, "EUR");

    expect(shown === undefined ? undefined : amountText(shown)).toBe("19.99");
  });

  it("should_keep_decimal_money_as_it_is", () => {
    const shown = majorAmount("19.990", { scale: "decimal" }, "USD");

    expect(shown === undefined ? undefined : amountText(shown)).toBe("19.99");
  });

  it("should_compare_and_add_beyond_safe_integers", () => {
    const big = amount("9007199254740993");

    expect(compareAmounts(big, amount("9007199254740992"))).toBe(1);
    expect(amountText(addAmounts(big, amount("0.000001")))).toBe("9007199254740993.000001");
  });

  it("should_measure_change_against_the_previous_amount_without_a_float", () => {
    expect(changeRatio(amount("120"), amount("100"))).toBe(0.2);
    expect(changeRatio(amount("85"), amount("100"))).toBe(-0.15);
    expect(changeRatio(amount("5"), amount("0"))).toBeUndefined();
  });
});

describe("money digits", () => {
  it("should_show_cents_when_the_amount_is_a_cent_or_more", () => {
    expect(listDigits(amount("9.4555"), 2)).toBe(2);
    expect(listDigits(amount("-12.345"), 2)).toBe(2);
  });

  it("should_show_every_digit_when_the_amount_is_under_a_cent", () => {
    expect(listDigits(amount("0.0042"), 2)).toBe(4);
    expect(listDigits(amount("-0.000001"), 2)).toBe(6);
    expect(listDigits(amount("0"), 2)).toBe(2);
  });

  it("should_trim_trailing_zeros_to_at_least_the_currency_digits_when_exact", () => {
    expect(exactDigits(amount("125.4375"), 2)).toBe(4);
    expect(exactDigits(amount("5"), 2)).toBe(2);
  });
});

describe("summary money digits", () => {
  it("should_show_two_significant_digits_when_an_amount_under_one_has_no_configured_digits", () => {
    expect(summaryDigits(amount("0.004549517"), 2)).toBe(4);
    expect(summaryDigits(amount("0.0068554072"), 2)).toBe(4);
    expect(summaryDigits(amount("0.054"), 2)).toBe(3);
    expect(summaryDigits(amount("0.5"), 2)).toBe(2);
  });

  it("should_not_pad_past_the_digits_an_amount_has", () => {
    expect(summaryDigits(amount("0.004"), 2)).toBe(3);
  });

  it("should_keep_the_currency_digits_from_one_up_and_for_zero", () => {
    expect(summaryDigits(amount("12.3456"), 2)).toBe(2);
    expect(summaryDigits(amount("0"), 2)).toBe(2);
  });

  it("should_keep_configured_digits_unless_they_would_round_the_amount_to_zero", () => {
    expect(summaryDigits(amount("0.054"), 4, true)).toBe(4);
    expect(summaryDigits(amount("0.004549517"), 4, true)).toBe(4);
    expect(summaryDigits(amount("0.00001234"), 4, true)).toBe(6);
  });
});

describe("exact money text", () => {
  it("should_round_half_away_from_zero_without_a_float", () => {
    const money = moneyFormatter(LANGUAGE, "USD", { digits: 2 });

    expect(money("9.455500")).toBe("$9.46");
    expect(money("-12.345")).toBe("−$12.35");
    expect(money("123456789012.345678")).toBe("$123,456,789,012.35");
  });

  it("should_sign_credits_and_debits_when_the_sign_is_always", () => {
    const money = moneyFormatter(LANGUAGE, "USD", { digits: 3, sign: "always" });

    expect(money("1")).toBe("+$1.000");
    expect(money("-0.002")).toBe("−$0.002");
    expect(money("0")).toBe("$0.000");
  });

  it("should_return_a_decimal_string_when_major_units_are_asked_for_micros", () => {
    expect(majorUnits("125437500", "minor", "USD", 6)).toBe("125.4375");
    expect(majorUnits(1999, "minor", "USD")).toBe("19.99");
    expect(majorUnits(12.5, undefined, "USD")).toBe(12.5);
  });
});

describe("typed amounts", () => {
  const places = 6;

  it.each([
    ["125.4375", 125437500n],
    ["+5", 5000000n],
    ["-0.000001", -1n],
    [".5", 500000n],
    ["5.", 5000000n],
    ["1,234.5", 1234500000n],
  ])("should_read_the_typed_major_amount_as_exact_units_%#", (text, units) => {
    expect(typedAmount(text, LANGUAGE, places)).toEqual({ units, scale: places });
  });

  it("should_read_the_locale_decimal_separator", () => {
    expect(typedAmount("1.234,5", "de-DE", places)).toEqual({ units: 1234500000n, scale: places });
  });

  it.each([
    ["", { empty: true }],
    ["1.2345678", { text: "1.2345678" }],
    ["abc", { text: "abc" }],
    ["1.2.3", { text: "1.2.3" }],
  ])("should_hand_back_the_text_when_it_does_not_convert_%#", (text, expected) => {
    expect(typedAmount(text, LANGUAGE, places)).toEqual(expected);
  });
});

describe("money with a malformed currency code", () => {
  const CODE = "BWSKUEMSZHZ";

  it("should_write_the_number_and_the_code_when_the_code_is_not_a_currency", () => {
    expect(moneyFormatter("en", CODE)(1234.5)).toBe("1,234.50 BWSKUEMSZHZ");
    expect(moneyParts("en", CODE, 1234.5)).toEqual({
      whole: "1,234",
      fraction: ".50",
      suffix: " BWSKUEMSZHZ",
    });
    expect(currencyDigits(CODE)).toBe(2);
  });
});
