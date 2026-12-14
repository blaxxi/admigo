import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";

const BASE = { nullable: true, readOnly: true, required: false } as const;

function numberField(overrides: Partial<FieldDef>): FieldDef {
  return { ...BASE, name: "value", label: "Value", type: "integer", ...overrides };
}

async function shown(field: FieldDef, value: unknown, resource = "orders"): Promise<string> {
  const admin = createTestAdmin();
  const def = admin.resource(resource).def;
  const screen = await renderWithProviders(
    <span data-testid="cell">
      <Cell def={def} field={field} record={{ ...order(1), [field.name]: value }} />
    </span>,
    { admin },
  );
  await expect.element(screen.getByTestId("cell")).toBeInTheDocument();
  return screen.getByTestId("cell").element().textContent;
}

describe("number formats", () => {
  it("should_write_a_year_without_grouping_when_the_format_is_year", async () => {
    expect(await shown(numberField({ name: "released", format: "year" }), 2025)).toBe("2025");
  });

  it("should_write_an_identifier_without_grouping_when_the_format_is_identifier", async () => {
    expect(await shown(numberField({ name: "catalog", format: "identifier" }), 291457)).toBe(
      "291457",
    );
  });

  it("should_write_a_record_id_after_its_prefix", async () => {
    const field = numberField({ name: "id", format: "identifier", prefix: "#" });

    expect(await shown(field, 5, "products")).toBe("#5");
  });

  it("should_write_an_identifier_after_its_prefix", async () => {
    expect(
      await shown(numberField({ name: "catalog", format: "identifier", prefix: "#" }), 7),
    ).toBe("#7");
  });

  it("should_write_a_ratio_as_a_percent_when_the_format_is_percent", async () => {
    const field = numberField({ type: "number", format: "percent" });

    expect(await shown(field, 0.425)).toBe("42.5%");
  });

  it("should_write_a_percent_value_as_is_when_the_unit_is_percent", async () => {
    expect(await shown(numberField({ unit: "%" }), 42)).toBe("42%");
  });

  it.each([
    [80, "80%"],
    [0.5, "0.5"],
    [250, "250"],
  ] as const)(
    "should_write_a_share_of_%s_as_%s_when_the_schema_gives_no_scale",
    async (value, text) => {
      expect(await shown(numberField({ name: "share", type: "number" }), value)).toBe(text);
    },
  );

  it("should_write_a_duration_in_words_when_the_format_is_duration", async () => {
    const field = numberField({ format: "duration", unit: "min" });

    expect(await shown(field, 90)).toBe("1h 30m");
  });

  it.each([
    [248, "248 bytes"],
    [1_540_000, "1.5 MB"],
  ])("should_write_%s_bytes_as_%s_when_the_format_is_bytes", async (value, text) => {
    expect(await shown(numberField({ name: "size", format: "bytes" }), value)).toBe(text);
  });

  it("should_write_milliseconds_as_a_short_duration_when_the_unit_is_ms", async () => {
    expect(await shown(numberField({ format: "duration", unit: "ms" }), 420)).toBe("420ms");
  });

  it("should_add_a_free_unit_after_the_grouped_number", async () => {
    expect(await shown(numberField({ unit: "chars" }), 1200)).toBe("1,200 chars");
  });

  it("should_show_only_the_date_when_a_datetime_has_the_date_format", async () => {
    const field = numberField({ type: "datetime", format: "date" });

    expect(await shown(field, "2025-03-04T18:30:00Z")).toBe("Mar 4, 2025");
  });
});

describe("per-row units", () => {
  const spent = numberField({ name: "spent", type: "number", unitField: "unit" });

  async function shownWith(field: FieldDef, record: Readonly<Record<string, unknown>>) {
    const admin = createTestAdmin();
    const screen = await renderWithProviders(
      <span data-testid="cell">
        <Cell
          def={admin.resource("orders").def}
          field={field}
          record={{ ...order(1), ...record }}
        />
      </span>,
      { admin },
    );
    await expect.element(screen.getByTestId("cell")).toBeInTheDocument();
    return screen.getByTestId("cell").element().textContent;
  }

  it("should_format_a_currency_when_the_row_unit_is_a_currency_code", async () => {
    expect(await shownWith(spent, { spent: 12.5, unit: "usd" })).toBe("$12.50");
  });

  it("should_write_the_row_unit_after_the_number_when_it_is_not_a_currency", async () => {
    expect(await shownWith(spent, { spent: 1200, unit: "chars" })).toBe("1,200 chars");
  });

  it("should_write_a_money_amount_with_its_unit_when_the_currency_field_holds_one", async () => {
    const balance = numberField({
      name: "balance",
      type: "money",
      money: { scale: "decimal", currencyField: "unit" },
    });

    expect(await shownWith(balance, { balance: 5000, unit: "chars" })).toBe("5,000 chars");
  });
});

describe("relative time", () => {
  const MINUTES = 20;
  const MINUTE_MS = 60_000;

  it("should_keep_the_declared_fraction_digits_when_money_rounds_to_whole_units", async () => {
    const field = numberField({
      name: "final_price",
      type: "money",
      money: { scale: "decimal", currency: "USD", fractionDigits: 0 },
    });

    expect(await shown(field, 4800)).toBe("$4,800");
  });

  it("should_lead_with_the_relative_time_when_the_format_is_relative", async () => {
    const field = numberField({ type: "datetime", format: "relative" });
    const at = new Date(Date.now() - MINUTES * MINUTE_MS).toISOString();

    expect(await shown(field, at)).toMatch(/^\d+ minutes ago$/u);
  });
});

describe("share bars", () => {
  it("should_draw_a_meter_with_the_rule_tone_when_the_format_is_share", async () => {
    const field = numberField({
      name: "share",
      type: "number",
      format: "share",
      tones: [{ when: { field: "share", op: "gte", value: 0.9 }, tone: "negative" }],
    });

    expect(await shown(field, 0.95)).toBe("95%");
    const meter = document.querySelector('[role="meter"]');
    expect(meter?.getAttribute("aria-valuenow")).toBe("0.95");
    expect(meter?.closest("[data-tone]")?.getAttribute("data-tone")).toBe("negative");
  });
});

describe("fixed fraction digits", () => {
  const TWO = 2;

  it("should_pad_a_plain_number_to_the_fraction_digits_of_its_field", async () => {
    const field = numberField({ name: "weight", type: "number", fractionDigits: TWO });

    expect(await shown(field, 2.3)).toBe("2.30");
  });

  it("should_round_a_plain_number_to_the_fraction_digits_of_its_field", async () => {
    const field = numberField({ name: "rating", type: "number", fractionDigits: TWO });

    expect(await shown(field, 7.1234)).toBe("7.12");
  });

  it("should_keep_the_fraction_digits_when_the_number_has_a_unit", async () => {
    const field = numberField({ type: "number", unit: "kg", fractionDigits: 1 });

    expect(await shown(field, 4)).toBe("4.0 kg");
  });
});

describe("precise durations", () => {
  const precise = numberField({ format: "duration", unit: "ms", durationStyle: "precise" });

  it("should_write_milliseconds_when_a_precise_duration_is_under_a_second", async () => {
    expect(await shown(precise, 868)).toBe("868ms");
  });

  it("should_write_seconds_with_one_decimal_when_a_precise_duration_is_under_a_minute", async () => {
    expect(await shown(precise, 7634)).toBe("7.6s");
  });

  it("should_write_whole_units_when_a_precise_duration_is_a_minute_or_longer", async () => {
    expect(await shown(precise, 90_000)).toBe("1m 30s");
  });
});

describe("spaced durations", () => {
  const spaced = numberField({
    format: "duration",
    unit: "ms",
    durationStyle: "precise",
    durationSpaced: true,
  });

  it("should_put_a_space_before_milliseconds_when_a_duration_is_spaced", async () => {
    expect(await shown(spaced, 868)).toBe("868 ms");
  });

  it("should_put_a_space_before_seconds_when_a_duration_is_spaced", async () => {
    expect(await shown(spaced, 7634)).toBe("7.6 s");
  });

  it("should_space_every_unit_when_a_spaced_duration_has_several", async () => {
    expect(await shown(spaced, 90_000)).toBe("1 m 30 s");
  });
});

describe("date style", () => {
  const thisYear = new Date().getFullYear();
  const day = `${thisYear}-03-04`;

  it("should_leave_out_the_current_year_when_the_field_has_no_date_style", async () => {
    expect(await shown(numberField({ type: "date" }), day)).toBe("Mar 4");
  });

  it("should_keep_the_current_year_when_the_date_style_is_medium", async () => {
    const field = numberField({ type: "date", dateStyle: "medium" });

    expect(await shown(field, day)).toBe(`Mar 4, ${thisYear}`);
  });

  it("should_keep_the_current_year_of_a_moment_when_the_date_style_is_medium", async () => {
    const field = numberField({ type: "datetime", format: "date", dateStyle: "medium" });

    expect(await shown(field, `${day}T12:00:00Z`)).toBe(`Mar 4, ${thisYear}`);
  });
});
