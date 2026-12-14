import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const BASE = { nullable: true, readOnly: false, required: false, type: "string" } as const;
const ISO_DAY = "2026-11-03";

async function text(
  field: FieldDef,
  record: Readonly<Record<string, unknown>>,
  extra: readonly FieldDef[] = [],
) {
  const admin = createTestAdmin();
  const def = admin.resource("orders").def;
  const screen = await renderWithProviders(
    <span data-testid="value">
      <Cell
        def={{ ...def, fields: [...def.fields, ...extra] }}
        field={field}
        record={{ ...order(1), ...record }}
      />
    </span>,
    { admin },
  );
  await expect.poll(() => screen.getByTestId("value").element().textContent).not.toBe("");
  return screen.getByTestId("value").element().textContent;
}

describe("templates in cells", () => {
  it("should_show_the_enum_label_for_a_secondary_line_of_one_enum_field", async () => {
    const field: FieldDef = { ...BASE, name: "title", label: "Title", secondary: "{status}" };

    expect(await text(field, { title: "Order" })).toBe("OrderPaid");
  });

  it("should_show_the_declared_label_for_a_secondary_line_of_a_labeled_string", async () => {
    const store: FieldDef = {
      ...BASE,
      name: "store",
      label: "Store",
      enumLabels: { app_store: "App Store" },
    };
    const field: FieldDef = { ...BASE, name: "title", label: "Title", secondary: "{store}" };

    expect(await text(field, { title: "Pro", store: "app_store" }, [store])).toBe("ProApp Store");
  });

  it("should_write_only_the_code_part_of_a_secondary_line_in_monospace", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{status} · {code|upper|code}",
    };

    expect(await text(field, { title: "Order", code: "en" })).toBe("OrderPaid · EN");
    const code = document.querySelector('[data-slot="cell-subline"] [data-slot="cell-code"]');
    expect(code?.textContent).toBe("EN");
    expect(getComputedStyle(code ?? document.body).fontFamily).toMatch(/mono/i);
  });

  it("should_name_a_language_code_in_the_interface_language", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{code|language} · {country|country}",
    };

    expect(await text(field, { title: "Audio", code: "fr", country: "BE" })).toBe(
      "AudioFrench · Belgium",
    );
  });

  it("should_write_a_date_placeholder_in_the_app_date_format", async () => {
    const field: FieldDef = { ...BASE, name: "title", label: "Title", secondary: "{placed_on}" };

    const shown = await text(field, { title: "Order" });

    expect(shown).not.toContain(ISO_DAY);
    expect(shown).toContain("Nov");
  });

  it("should_round_a_number_placeholder_to_the_field_fraction_digits", async () => {
    const time: FieldDef = {
      ...BASE,
      type: "number",
      name: "time",
      label: "Time",
      fractionDigits: 1,
    };
    const field: FieldDef = { ...BASE, name: "title", label: "Title", secondary: "{time} s" };

    expect(await text(field, { title: "Part", time: "42.25" }, [time])).toBe("Part42.3 s");
  });

  it("should_leave_the_time_off_a_timestamp_placeholder_with_a_date_format", async () => {
    const granted: FieldDef = {
      ...BASE,
      type: "datetime",
      name: "granted_at",
      label: "Granted at",
      format: "date",
    };
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{granted_at}",
    };

    const shown = await text(field, { title: "Pro", granted_at: "2026-10-31T06:32:00Z" }, [
      granted,
    ]);

    expect(shown).toContain("Oct 31");
    expect(shown).not.toMatch(/\d:\d\d/);
  });

  it("should_apply_filters_in_a_secondary_line", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{status|upper}{? · {missing}}",
    };

    expect(await text(field, { title: "Order" })).toBe("OrderPAID");
  });

  it("should_fill_an_empty_text_template_from_another_field", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "buyer",
      label: "Buyer",
      emptyText: "Recorded as {buyer_name}",
    };

    expect(await text(field, { buyer: null, buyer_name: "Ann" })).toBe("Recorded as Ann");
  });

  it("should_fall_back_to_quoted_text_when_the_empty_text_finds_no_name", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "buyer",
      label: "Buyer",
      emptyText: '{buyer_name ?? "Account unavailable"}',
    };

    expect(await text(field, { buyer: null, buyer_name: null })).toBe("Account unavailable");
  });

  it("should_show_a_derived_template_in_the_app_format", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "placed",
      label: "Placed",
      readOnly: true,
      derive: { template: "Placed {placed_on|date} · {status|label}" },
    };

    const shown = await text(field, { placed: `Placed ${ISO_DAY} · Paid` });

    expect(shown).not.toContain(ISO_DAY);
    expect(shown).toMatch(/^Placed Nov.* · Paid$/);
  });

  it("should_write_clock_times_without_seconds_for_the_time_filter", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{started_time|time} · {created_at|time}",
    };

    const shown = await text(field, {
      title: "Sale",
      started_time: "19:15:00",
      created_at: "2026-11-03T09:00:00Z",
    });

    expect(shown).toMatch(/^Sale19:15 · \d{1,2}:\d{2}(\s?[AP]M)?$/u);
  });

  it("should_write_seconds_for_the_time_filter_with_seconds", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{created_at|time|seconds}",
    };

    const shown = await text(field, { title: "Call", created_at: "2026-11-03T09:00:05Z" });

    expect(shown).toMatch(/^Call\d{1,2}:\d{2}:05(\s?[AP]M)?$/u);
  });

  it("should_write_seconds_in_a_date_time_cell_with_the_seconds_time_style", async () => {
    const field: FieldDef = {
      ...BASE,
      type: "datetime",
      name: "logged_at",
      label: "Logged",
      dateStyle: "medium",
      timeStyle: "seconds",
    };

    const shown = await text(field, { logged_at: "2026-11-03T09:00:05Z" });

    expect(shown).toMatch(/\d{1,2}:\d{2}:05/u);
  });

  it("should_fill_a_link_label_template", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      link: { href: "https://example.com/{id}", label: "Open {status|label}" },
    };

    expect(await text(field, { title: "Order" })).toBe("Open Paid");
  });
});
