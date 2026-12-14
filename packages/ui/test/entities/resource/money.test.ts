import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { moneyOf, storedMoney } from "../../../src/entities/resource/model/money";

const APP_CURRENCY = "USD";

function money(meta: FieldDef["money"]): FieldDef {
  return {
    name: "price",
    label: "Price",
    type: "money",
    nullable: false,
    readOnly: false,
    required: true,
    ...(meta === undefined ? {} : { money: meta }),
  };
}

describe("moneyOf", () => {
  it.each([
    [0.0000899532, 4],
    [0.00004, 5],
  ])("should_keep_declared_fraction_digits_in_lists_for_%s", (price, digits) => {
    const field = money({ scale: "decimal", currency: "USD", fractionDigits: 4 });

    expect(moneyOf(field, { price }, APP_CURRENCY)?.digits).toBe(digits);
  });

  it("should_keep_a_decimal_amount_in_the_app_currency_by_default", () => {
    expect(moneyOf(money(undefined), { price: 12.5 }, APP_CURRENCY)).toEqual({
      amount: "12.5",
      currency: APP_CURRENCY,
      digits: 2,
      exact: 2,
      summary: 2,
    });
  });

  it("should_divide_minor_units_by_the_currency_fraction_digits", () => {
    expect(
      moneyOf(money({ scale: "minor", currency: "EUR" }), { price: 1999 }, APP_CURRENCY),
    ).toEqual({
      amount: "19.99",
      currency: "EUR",
      digits: 2,
      exact: 2,
      summary: 2,
    });
  });

  it("should_treat_a_zero_digit_currency_minor_amount_as_whole_units", () => {
    expect(
      moneyOf(money({ scale: "minor", currency: "JPY" }), { price: 1200 }, APP_CURRENCY),
    ).toMatchObject({
      amount: "1200",
      digits: 0,
    });
  });

  it("should_honour_declared_fraction_digits_and_a_currency_field", () => {
    const field = money({ scale: "minor", currencyField: "currency", fractionDigits: 3 });

    expect(moneyOf(field, { price: 12345, currency: "KWD" }, APP_CURRENCY)).toEqual({
      amount: "12.345",
      currency: "KWD",
      digits: 3,
      exact: 3,
      summary: 3,
    });
  });

  it.each([null, undefined, "abc", Number.NaN])("should_return_nothing_for_%s", (value) => {
    expect(moneyOf(money(undefined), { price: value }, APP_CURRENCY)).toBeUndefined();
  });

  it("should_read_numeric_strings", () => {
    expect(moneyOf(money({ scale: "minor" }), { price: "250" }, APP_CURRENCY)?.amount).toBe("2.5");
  });
});

describe("storedMoney", () => {
  it("should_store_minor_units_as_an_exact_integer", () => {
    expect(storedMoney(money({ scale: "minor" }), { units: 1999n, scale: 2 })).toBe(1999);
    expect(
      storedMoney(money({ scale: "minor", exponent: 6, encoding: "string" }), {
        units: -9007199254740993n,
        scale: 6,
      }),
    ).toBe("-9007199254740993");
  });

  it("should_store_decimal_amounts_as_typed", () => {
    expect(storedMoney(money({ scale: "decimal" }), { units: 1999n, scale: 2 })).toBe(19.99);
    expect(
      storedMoney(money({ scale: "decimal", encoding: "string" }), { units: 1990n, scale: 3 }),
    ).toBe("1.99");
  });

  it("should_hand_back_text_that_did_not_convert_and_clear_an_empty_one", () => {
    expect(storedMoney(money({ scale: "minor" }), { text: "1.234" })).toBe("1.234");
    expect(storedMoney(money({ scale: "minor" }), { empty: true })).toBeNull();
  });
});
