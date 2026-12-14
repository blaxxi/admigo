import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup, render } from "vitest-browser-react";
import { useFormat } from "../../src";
import { LocaleProvider } from "../../src/shared/i18n";

const EUROPEAN = {
  locale: "fr-FR",
  date: "dd.MM.yyyy",
  dateTime: "dd.MM.yyyy HH:mm",
  hour12: false,
  currency: "EUR",
  timeZone: "UTC",
} as const;
const CHECKED_AT = "2026-11-19T13:45:00Z";
const CENTS = 1234;
const YEN = 1234;
const ENGLISH_EURO = { locale: "en-IE", currency: "EUR", timeZone: "UTC" } as const;
const AMERICAN = { locale: "en-US", currency: "USD", timeZone: "UTC" } as const;
const NARROW_SPACE = /[\u202f\u00a0]/gu;

afterEach(() => cleanup());

function Probe(): ReactElement {
  const format = useFormat();
  return (
    <dl>
      <dt>number</dt>
      <dd data-testid="number">{format.number(1234.5)}</dd>
      <dd data-testid="money">{format.money(1234.56)}</dd>
      <dd data-testid="money-usd">{format.money(4800, { currency: "USD", digits: 0 })}</dd>
      <dd data-testid="percent">{format.percent(0.817)}</dd>
      <dd data-testid="date">{format.date(CHECKED_AT)}</dd>
      <dd data-testid="date-time">{format.dateTime(CHECKED_AT)}</dd>
      <dd data-testid="relative">
        {format.relative(CHECKED_AT, new Date("2026-11-19T14:45:00Z"))}
      </dd>
      <dd data-testid="locale">{format.locale}</dd>
      <dd data-testid="day">{format.date(CHECKED_AT, { style: "day" })}</dd>
      <dd data-testid="strict">
        {format.relative(CHECKED_AT, { now: new Date("2026-11-26T13:45:00Z"), style: "strict" })}
      </dd>
    </dl>
  );
}

function MinorProbe(): ReactElement {
  const format = useFormat();
  return (
    <dl>
      <dd data-testid="cents">{format.money(CENTS, { scale: "minor" })}</dd>
      <dd data-testid="yen">{format.money(YEN, { currency: "JPY", scale: "minor" })}</dd>
      <dd data-testid="decimal">{format.money(CENTS, { scale: "decimal" })}</dd>
    </dl>
  );
}

const MICROS = { scale: "minor", exponent: 6 } as const;

function MicroProbe(): ReactElement {
  const format = useFormat();
  return (
    <dl>
      <dd data-testid="micros">{format.money("125437500", MICROS)}</dd>
      <dd data-testid="micros-exact">
        {format.money("125437500", { ...MICROS, digits: "exact" })}
      </dd>
      <dd data-testid="micros-sub-cent">{format.money("4200", MICROS)}</dd>
      <dd data-testid="micros-big">
        {format.money("123456789012345678", { ...MICROS, digits: "exact" })}
      </dd>
      <dd data-testid="micros-signed">{format.money("-2000", { ...MICROS, sign: "always" })}</dd>
      <dd data-testid="micros-credit">{format.money("1000000", { ...MICROS, sign: "always" })}</dd>
    </dl>
  );
}

function PercentProbe(): ReactElement {
  const format = useFormat();
  return (
    <dl>
      <dd data-testid="percent-zero">{format.percent(0)}</dd>
      <dd data-testid="percent-share">{format.percent(0.042)}</dd>
      <dd data-testid="percent-whole">{format.percent(0.5)}</dd>
      <dd data-testid="percent-digits">{format.percent(0.12345, { digits: 2 })}</dd>
      <dd data-testid="percent-none">{format.percent(0.126, { digits: 0 })}</dd>
      <dd data-testid="seconds">{format.dateTime("2026-11-19T10:00:05Z", { seconds: true })}</dd>
    </dl>
  );
}

function text(id: string): string {
  return (page.getByTestId(id).element().textContent ?? "").replace(NARROW_SPACE, " ");
}

describe("useFormat", () => {
  it("should_format_values_with_the_app_fixed_european_format", async () => {
    await render(
      <LocaleProvider format={EUROPEAN}>
        <Probe />
      </LocaleProvider>,
    );

    await expect.element(page.getByTestId("number")).toBeVisible();
    expect(text("number")).toBe("1 234,5");
    expect(text("money")).toBe("1 234,56 €");
    expect(text("money-usd")).toMatch(/^4 800 \$/u);
    expect(text("percent")).toBe("81,7 %");
    expect(text("date")).toBe("19.11.2026");
    expect(text("date-time")).toBe("19.11.2026 13:45");
    expect(text("relative")).toBe("1 hour ago");
    expect(text("locale")).toBe("en-FR");
  });

  it("should_write_a_day_without_its_year_and_a_strict_relative_time", async () => {
    await render(
      <LocaleProvider format={AMERICAN}>
        <Probe />
      </LocaleProvider>,
    );

    await expect.element(page.getByTestId("day")).toBeVisible();
    expect(text("day")).toBe("Nov 19");
    expect(text("strict")).toBe("7 days ago");
  });

  it("should_read_minor_units_when_money_takes_the_minor_scale", async () => {
    await render(
      <LocaleProvider format={ENGLISH_EURO}>
        <MinorProbe />
      </LocaleProvider>,
    );

    await expect.element(page.getByTestId("cents")).toBeVisible();
    expect(text("cents")).toBe("€12.34");
    expect(text("yen")).toBe("JP¥1,234");
    expect(text("decimal")).toBe("€1,234.00");
  });

  it("should_format_micro_unit_strings_exactly_when_money_takes_an_exponent", async () => {
    await render(
      <LocaleProvider format={AMERICAN}>
        <MicroProbe />
      </LocaleProvider>,
    );

    await expect.element(page.getByTestId("micros")).toBeVisible();
    expect(text("micros")).toBe("$125.44");
    expect(text("micros-exact")).toBe("$125.4375");
    expect(text("micros-sub-cent")).toBe("$0.0042");
    expect(text("micros-big")).toBe("$123,456,789,012.345678");
    expect(text("micros-signed")).toBe("\u2212$0.002");
    expect(text("micros-credit")).toBe("+$1.00");
  });

  it("should_drop_trailing_zeros_from_a_percent_and_honor_its_digits", async () => {
    await render(
      <LocaleProvider format={AMERICAN}>
        <PercentProbe />
      </LocaleProvider>,
    );

    await expect.element(page.getByTestId("percent-zero")).toBeVisible();
    expect(text("percent-zero")).toBe("0%");
    expect(text("percent-share")).toBe("4.2%");
    expect(text("percent-whole")).toBe("50%");
    expect(text("percent-digits")).toBe("12.35%");
    expect(text("percent-none")).toBe("13%");
  });

  it("should_write_seconds_in_a_date_time_when_asked", async () => {
    await render(
      <LocaleProvider format={{ ...AMERICAN, hour12: false }}>
        <PercentProbe />
      </LocaleProvider>,
    );

    await expect.element(page.getByTestId("seconds")).toBeVisible();
    expect(text("seconds")).toBe("Nov 19, 2026, 10:00:05");
  });
});
