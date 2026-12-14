import { useState } from "react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { LocaleProvider } from "@/shared/i18n";
import type { FormatSetting, I18nConfig } from "@/shared/i18n";
import { DateField, DateRangeField } from "@/shared/ui/date";
import type { DateFacing, DateKind } from "@/shared/ui/date";
import "../../../src/app/styles/styles.css";
import { axeViolations } from "../../axe";
import { controlHeight, heightOf } from "../../control-scale";

const SCHEMES = ["light", "dark"] as const;
interface Setup {
  readonly config: I18nConfig;
  readonly format: FormatSetting;
}

const US: Setup = { config: {}, format: { timeZone: "UTC" } };
const BRITISH: Setup = {
  config: { defaultLocale: "en-GB" },
  format: { timeZone: "Europe/London" },
};
const BERLIN: Setup = { config: {}, format: { timeZone: "Europe/Berlin" } };
const FIELD_ID = "due";
const LABEL = "Due on";

function Harness({
  kind,
  initial,
  min,
  max,
  facing,
  onChange,
}: {
  readonly kind: DateKind;
  readonly initial: string | null;
  readonly min?: string;
  readonly max?: string;
  readonly facing?: DateFacing;
  readonly onChange: (value: string | null) => void;
}): ReactElement {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <div className="flex h-8 w-72 items-center gap-1.5 border px-2">
      <label htmlFor={FIELD_ID} className="sr-only">
        {LABEL}
      </label>
      <DateField
        id={FIELD_ID}
        kind={kind}
        value={value}
        min={min}
        max={max}
        facing={facing}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    </div>
  );
}

async function mount(
  setup: Setup,
  kind: DateKind,
  initial: string | null,
  bounds: { readonly min?: string; readonly max?: string; readonly facing?: DateFacing } = {},
) {
  const onChange = vi.fn();
  const screen = await render(
    <LocaleProvider {...setup}>
      <Harness kind={kind} initial={initial} {...bounds} onChange={onChange} />
    </LocaleProvider>,
  );
  return { screen, onChange, input: screen.getByLabelText(LABEL) };
}

afterEach(() => {
  document.documentElement.classList.remove("dark");
});

describe("date field", () => {
  it("should_show_the_value_in_the_locale_order", async () => {
    const { input } = await mount(BRITISH, "date", "2026-03-07");

    await expect.element(input).toHaveValue("07/03/2026");
    await expect.element(input).toHaveAttribute("placeholder", "DD/MM/YYYY");
  });

  it("should_store_a_typed_day_as_an_iso_date", async () => {
    const { input, onChange } = await mount(BRITISH, "date", null);

    await input.fill("7/3/2026");

    expect(onChange).toHaveBeenLastCalledWith("2026-03-07");
  });

  it("should_read_natural_language_and_preview_the_day", async () => {
    const { screen, input, onChange } = await mount(US, "date", null);

    await input.fill("tomorrow");

    await expect.poll(() => onChange.mock.lastCall?.[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await expect.element(screen.getByText(/^\d{2}\/\d{2}\/\d{4}$/)).toBeVisible();
  });

  it("should_keep_unreadable_text_so_validation_can_flag_it", async () => {
    const { input, onChange } = await mount(US, "date", null);

    await input.fill("someday");

    expect(onChange).toHaveBeenLastCalledWith("someday");
  });

  it("should_pick_a_day_from_the_calendar_with_the_keyboard", async () => {
    const { screen, onChange } = await mount(US, "date", "2026-03-07");

    await screen.getByRole("button", { name: "Open calendar" }).click();
    await expect.element(screen.getByRole("grid")).toBeVisible();
    await userEvent.keyboard("{ArrowRight}{ArrowDown}{Enter}");

    expect(onChange).toHaveBeenLastCalledWith("2026-03-15");
    await expect.element(screen.getByRole("grid")).not.toBeInTheDocument();
  });

  it("should_switch_month_and_year_from_the_caption_menus", async () => {
    const { screen } = await mount(US, "date", "2026-03-07");

    await screen.getByRole("button", { name: "Open calendar" }).click();
    await screen.getByRole("combobox", { name: "Month" }).click();
    await screen.getByRole("option", { name: "Jun" }).click();
    await expect.element(screen.getByRole("grid", { name: "June 2026" })).toBeVisible();
    await screen.getByRole("combobox", { name: "Year" }).click();
    await screen.getByRole("option", { name: "2028" }).click();

    await expect.element(screen.getByRole("grid", { name: "June 2028" })).toBeVisible();
    await expect.element(screen.getByRole("dialog", { name: "Choose a date" })).toBeVisible();
  });

  it("should_keep_day_cells_compact_and_hug_the_grid", async () => {
    const { screen } = await mount(US, "date", "2026-03-07");

    await screen.getByRole("button", { name: "Open calendar" }).click();
    const day = screen.getByRole("button", { name: "Saturday, March 7, 2026" });
    await expect.element(day).toBeVisible();

    const cell = day.element().getBoundingClientRect();
    const grid = screen.getByRole("grid").element().getBoundingClientRect();
    const panel = document.querySelector('[data-slot="date-panel"]')?.getBoundingClientRect();
    expect(Math.round(cell.height)).toBeLessThanOrEqual(32);
    expect(Math.round(grid.width)).toBeLessThanOrEqual(7 * 32 + 1);
    expect(
      Math.abs((panel?.left ?? 0) + (panel?.right ?? 0) - grid.left - grid.right),
    ).toBeLessThan(2);
  });

  it("should_mark_today_with_accent_text_instead_of_a_filled_box", async () => {
    const { screen } = await mount(US, "date", null);

    await screen.getByRole("button", { name: "Open calendar" }).click();
    await expect.element(screen.getByRole("grid")).toBeVisible();
    const today = document.querySelector<HTMLElement>('button[data-today="true"]');

    expect(today).not.toBeNull();
    expect(getComputedStyle(today ?? document.body).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(today ?? document.body, "::after").width).toBe("4px");
  });

  it("should_start_weeks_on_the_locale_first_day", async () => {
    const { screen } = await mount(BRITISH, "date", "2026-03-07");

    await screen.getByRole("button", { name: "Open calendar" }).click();

    await expect.element(screen.getByRole("grid")).toBeVisible();
    const first = document.querySelector('[role="grid"] th');
    expect(first?.getAttribute("aria-label")).toBe("Monday");
  });

  it("should_disable_days_outside_the_field_bounds", async () => {
    const { screen } = await mount(US, "date", "2026-03-10", {
      min: "2026-03-05",
      max: "2026-03-20",
    });

    await screen.getByRole("button", { name: "Open calendar" }).click();

    await expect
      .element(screen.getByRole("button", { name: "Wednesday, March 4, 2026" }))
      .toBeDisabled();
    await expect
      .element(screen.getByRole("button", { name: "Saturday, March 21, 2026" }))
      .toBeDisabled();
    await expect
      .element(screen.getByRole("button", { name: "Thursday, March 5, 2026" }))
      .toBeEnabled();
  });

  it("should_offer_past_presets_for_a_date_that_looks_back", async () => {
    const { screen } = await mount(US, "date", null, { facing: "past" });

    await screen.getByRole("button", { name: "Open calendar" }).click();

    const presets = document.querySelector('[data-slot="date-presets"]')?.textContent ?? "";
    expect(presets).toContain("Yesterday");
    expect(presets).toContain("A week ago");
    expect(presets).not.toContain("Tomorrow");
  });

  it("should_size_the_presets_to_the_control_height", async () => {
    const { screen } = await mount(US, "date", null, { facing: "past" });

    await screen.getByRole("button", { name: "Open calendar" }).click();

    const yesterday = screen.getByRole("button", { name: "Yesterday" });
    await expect.element(yesterday).toBeVisible();
    expect(heightOf(yesterday.element())).toBe(controlHeight());
  });

  it("should_clear_the_value_from_the_presets", async () => {
    const { screen, onChange } = await mount(US, "date", "2026-03-07");

    await screen.getByRole("button", { name: "Open calendar" }).click();
    await screen.getByRole("button", { name: "Clear" }).click();

    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("should_round_trip_a_date_time_in_the_display_time_zone", async () => {
    const { screen, input, onChange } = await mount(BERLIN, "datetime", "2026-11-14T14:30:00.000Z");

    await expect.element(input).toHaveValue("11/14/2026 3:30 PM");
    await expect.element(screen.getByText("GMT+1")).toBeVisible();

    await input.fill("11/20/2026 9:15 am");

    expect(onChange).toHaveBeenLastCalledWith("2026-11-20T08:15:00.000Z");
  });

  it("should_keep_the_time_when_a_new_day_is_picked", async () => {
    const { screen, onChange } = await mount(BERLIN, "datetime", "2026-11-14T14:30:00.000Z");

    await screen.getByRole("button", { name: "Open calendar" }).click();
    await screen.getByRole("button", { name: "Friday, November 20, 2026" }).click();

    expect(onChange).toHaveBeenLastCalledWith("2026-11-20T14:30:00.000Z");
  });

  it.each(SCHEMES)("should_pass_axe_with_the_calendar_open_in_%s", async (scheme) => {
    document.documentElement.classList.toggle("dark", scheme === "dark");
    const { screen } = await mount(BERLIN, "datetime", "2026-11-14T14:30:00.000Z");

    await screen.getByRole("button", { name: "Open calendar" }).click();
    await expect.element(screen.getByRole("grid")).toBeVisible();

    expect(await axeViolations()).toEqual([]);
  });
});

function RangeHarness({
  onChange,
}: {
  readonly onChange: (start: string | null, end: string | null) => void;
}): ReactElement {
  const [value, setValue] = useState<{ start: string | null; end: string | null }>({
    start: "2026-03-07",
    end: "2026-03-09",
  });
  return (
    <DateRangeField
      ids={["starts", "ends"]}
      labels={["Starts on", "Ends on"]}
      kind="date"
      value={value}
      onChange={(start, end) => {
        setValue({ start, end });
        onChange(start, end);
      }}
    />
  );
}

const FIELD_PX = 32;

describe("date range field", () => {
  it("should_bind_both_ends_from_one_calendar", async () => {
    const onChange = vi.fn();
    const screen = await render(
      <LocaleProvider {...US}>
        <RangeHarness onChange={onChange} />
      </LocaleProvider>,
    );

    await expect.element(screen.getByLabelText("Starts on")).toHaveValue("03/07/2026");
    await expect.element(screen.getByLabelText("Ends on")).toHaveValue("03/09/2026");
    await screen.getByRole("button", { name: "Open range calendar" }).click();
    await screen.getByRole("button", { name: "Saturday, March 14, 2026" }).click();

    expect(onChange).toHaveBeenLastCalledWith("2026-03-07", "2026-03-14");
  });

  it.each([
    { width: 342, stacked: true },
    { width: 480, stacked: false },
  ])("should_show_both_whole_date_times_in_a_field_$width", async ({ width, stacked }) => {
    const screen = await render(
      <LocaleProvider {...US}>
        <div style={{ width }}>
          <DateRangeField
            ids={["leaves", "arrives"]}
            labels={["Leaves", "Arrives"]}
            kind="datetime"
            value={{ start: "2026-12-30T00:00:00Z", end: "2026-12-31T23:30:00Z" }}
            className="h-8"
            onChange={vi.fn()}
          />
        </div>
      </LocaleProvider>,
    );
    const ends = ["Leaves", "Arrives"].map((label) => screen.getByLabelText(label).element());
    await expect.poll(() => (ends[1] as HTMLInputElement | undefined)?.value ?? "").toContain(":");

    for (const input of ends) expect(input.scrollWidth).toBeLessThanOrEqual(input.clientWidth);
    const [first, second] = ends.map((input) => input.getBoundingClientRect());
    expect((second?.top ?? 0) > (first?.bottom ?? 0)).toBe(stacked);
    const boxes = [...document.querySelectorAll('[data-slot="date-range-end"]')];
    expect(boxes.map((box) => box.getBoundingClientRect().height)).toEqual(
      boxes.map(() => FIELD_PX),
    );
  });

  it("should_type_each_end_separately", async () => {
    const onChange = vi.fn();
    const screen = await render(
      <LocaleProvider {...US}>
        <RangeHarness onChange={onChange} />
      </LocaleProvider>,
    );

    await screen.getByLabelText("Ends on").fill("3/20/2026");

    expect(onChange).toHaveBeenLastCalledWith("2026-03-07", "2026-03-20");
  });
});
