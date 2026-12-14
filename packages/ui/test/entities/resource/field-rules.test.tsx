import type { FieldDef } from "@admigo/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { Cell } from "../../../src/entities/resource";
import type { FieldSettings } from "../../../src/shared/config";
import { FIXED_NOW, fixClock, freeClock } from "../../clock";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";
import { lintRendered } from "../../visual-lint";
import "../../../src/app/styles/styles.css";

const ICON_PX = 14;
const BASE = { nullable: true, readOnly: false, required: false, type: "string" } as const;

async function shown(field: FieldDef, record: Readonly<Record<string, unknown>>) {
  const admin = createTestAdmin();
  return renderWithProviders(
    <span data-testid="value">
      <Cell def={admin.resource("orders").def} field={field} record={{ ...order(1), ...record }} />
    </span>,
    { admin },
  );
}

describe("field display rules", () => {
  const card: FieldDef = {
    ...BASE,
    name: "card_brand",
    label: "Card brand",
    tones: [{ when: { field: "card_brand", op: "neq", valueField: "expected" }, tone: "strong" }],
  };

  it("should_tone_a_value_when_its_rule_matches_the_row", async () => {
    await shown(card, { card_brand: "Visa", expected: "Amex" });

    expect(document.querySelector('[data-tone="strong"]')?.textContent).toBe("Visa");
  });

  it("should_tone_a_code_value_like_any_other_value", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "pages",
      label: "Pages",
      format: "code",
      tones: [{ when: { field: "pages", op: "eq", value: "0" }, tone: "muted" }],
    };
    await shown(field, { pages: "0" });

    const code = document.querySelector('[data-tone="muted"] .font-mono');
    const toned = document.querySelector('[data-tone="muted"]');
    expect(code).not.toBeNull();
    expect(getComputedStyle(code ?? document.body).color).toBe(
      getComputedStyle(toned ?? document.body).color,
    );
  });

  it("should_leave_the_value_plain_when_no_rule_matches", async () => {
    await shown(card, { card_brand: "Visa", expected: "Visa" });

    expect(document.querySelector("[data-tone]")).toBeNull();
  });

  it("should_add_a_secondary_line_from_its_template", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{kind} · {locale}",
    };
    const screen = await shown(field, { title: "Handbook", kind: "Manual", locale: "DE" });

    await expect
      .poll(() => screen.getByTestId("value").element().textContent)
      .toBe("HandbookManual · DE");
  });

  it("should_keep_the_filled_parts_of_a_secondary_line_when_some_values_are_missing", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{kind} · {locale} · {pages} pages",
    };
    const screen = await shown(field, {
      title: "Handbook",
      kind: "Manual",
      locale: null,
      pages: 12,
    });

    await expect
      .poll(() => screen.getByTestId("value").element().textContent)
      .toBe("HandbookManual · 12 pages");
  });

  it("should_show_the_secondary_line_of_a_derived_field", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "vehicle",
      label: "Vehicle",
      readOnly: true,
      derive: { template: "{kind} {title}" },
      secondary: "{locale}",
    };
    const screen = await shown(field, {
      vehicle: "Manual Handbook",
      kind: "Manual",
      title: "Handbook",
      locale: "DE",
    });

    await expect
      .poll(() => screen.getByTestId("value").element().textContent)
      .toBe("Manual HandbookDE");
  });

  it("should_keep_the_filled_parts_of_a_secondary_line_when_some_values_are_missing", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{kind} · {locale} · {pages} pages",
    };
    const screen = await shown(field, {
      title: "Handbook",
      kind: "Manual",
      locale: null,
      pages: 12,
    });

    await expect
      .poll(() => screen.getByTestId("value").element().textContent)
      .toBe("HandbookManual · 12 pages");
  });

  it("should_show_the_secondary_line_of_a_derived_field", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "vehicle",
      label: "Vehicle",
      readOnly: true,
      derive: { template: "{kind} {title}" },
      secondary: "{locale}",
    };
    const screen = await shown(field, {
      vehicle: "Manual Handbook",
      kind: "Manual",
      title: "Handbook",
      locale: "DE",
    });

    await expect
      .poll(() => screen.getByTestId("value").element().textContent)
      .toBe("Manual HandbookDE");
  });

  it("should_tone_a_secondary_line_by_the_tones_of_the_field_it_shows", async () => {
    const admin = createTestAdmin([], {
      resources: {
        orders: {
          fields: {
            placed_on: {
              tones: [{ when: { field: "placed_on", op: "notEmpty" }, tone: "negative" }],
            },
          },
        },
      },
    });
    const field: FieldDef = { ...BASE, name: "status", label: "Status", secondary: "{placed_on}" };
    await renderWithProviders(
      <span data-testid="value">
        <Cell def={admin.resource("orders").def} field={field} record={order(1)} />
      </span>,
      { admin },
    );

    await expect
      .poll(() => document.querySelector('[data-slot="cell-secondary"] [data-tone]'))
      .not.toBeNull();
    expect(
      document.querySelector('[data-slot="cell-secondary"] [data-tone]')?.getAttribute("data-tone"),
    ).toBe("negative");
  });

  it("should_show_one_badge_per_item_when_a_secondary_shows_a_list", async () => {
    const admin = createTestAdmin([], {
      resources: {
        orders: {
          fields: {
            samples: {
              type: "list",
              label: "Samples",
              items: {
                name: "brand",
                type: "string",
                label: "Brand",
                nullable: false,
                readOnly: true,
                required: true,
                enumLabels: { north: "Sample: North" },
              },
            },
          },
        },
      },
    });
    const field: FieldDef = { ...BASE, name: "status", label: "Status", secondary: "{samples}" };
    await renderWithProviders(
      <span data-testid="value">
        <Cell
          def={admin.resource("orders").def}
          field={field}
          record={{ ...order(1), samples: ["north", "south"] }}
        />
      </span>,
      { admin },
    );

    await expect
      .poll(() =>
        [...document.querySelectorAll('[data-slot="cell-secondary"] [data-slot="badge"]')].map(
          (badge) => badge.textContent,
        ),
      )
      .toEqual(["Sample: North", "south"]);
  });

  it("should_draw_the_link_mark_of_a_web_address_at_icon_size", async () => {
    const field: FieldDef = { ...BASE, name: "site", label: "Site", type: "url" };
    await shown(field, { site: "https://example.test/report" });

    await expect.poll(() => document.querySelector('[data-testid="value"] a svg')).not.toBeNull();
    const mark = document.querySelector('[data-testid="value"] a svg')?.getBoundingClientRect();
    expect(Math.round(mark?.width ?? 0)).toBe(ICON_PX);
  });

  it("should_hint_an_empty_input_with_the_field_placeholder", async () => {
    const screen = await renderWithProviders(
      <FieldInput
        id="badge"
        field={{ ...BASE, name: "badge", label: "Badge", placeholder: "−50%" }}
        value=""
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={vi.fn()}
        onBlur={vi.fn()}
      />,
    );

    await expect.element(screen.getByRole("textbox")).toHaveAttribute("placeholder", "−50%");
  });

  it("should_uppercase_the_input_when_the_field_transforms_it", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(
      <FieldInput
        id="sku"
        field={{ ...BASE, name: "sku", label: "SKU", transform: "uppercase" }}
        value=""
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={onChange}
        onBlur={vi.fn()}
      />,
    );

    await screen.getByRole("textbox").click();
    await userEvent.keyboard("w");

    expect(onChange).toHaveBeenLastCalledWith("W");
  });
});

describe("secondary layout", () => {
  function box(selector: string): DOMRect {
    const element = document.querySelector(selector);
    if (element === null) throw new Error(`no ${selector}`);
    return element.getBoundingClientRect();
  }

  it("should_stack_the_secondary_under_the_value_when_the_layout_is_below", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{kind}",
      secondaryLayout: "below",
    };
    await shown(field, { title: "Handbook", kind: "Manual" });

    await expect.poll(() => document.querySelector('[data-slot="cell-subline"]')).not.toBeNull();
    expect(box('[data-slot="cell-subline"]').top).toBeGreaterThanOrEqual(
      box('[data-slot="cell-main"]').bottom - 1,
    );
  });

  it("should_stack_each_secondary_line_under_the_value_when_given_several", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: ["{kind}", "{pages} pages", "{missing}"],
      secondaryLayout: "below",
    };
    await shown(field, { title: "Handbook", kind: "Manual", pages: 12 });

    await expect.poll(() => document.querySelectorAll('[data-slot="cell-subline"]').length).toBe(2);
    const [first, second] = [...document.querySelectorAll('[data-slot="cell-subline"]')];
    expect(first?.textContent).toBe("Manual");
    expect(second?.textContent).toBe("12 pages");
    expect(second?.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      (first?.getBoundingClientRect().bottom ?? 0) - 1,
    );
  });

  it("should_write_the_secondary_between_the_status_icon_and_label_when_before", async () => {
    const admin = createTestAdmin();
    const field: FieldDef = {
      ...BASE,
      type: "enum",
      name: "outcome",
      label: "Status",
      enumValues: ["ok", "client_error"],
      enumLabels: { ok: "OK", client_error: "Client error" },
      secondary: "{code}",
      secondaryLayout: "before",
      secondaryFormat: "code",
    };
    await renderWithProviders(
      <span data-testid="value" className="block w-80">
        <Cell
          def={admin.resource("orders").def}
          field={field}
          record={{ ...order(1), outcome: "client_error", code: 404 }}
        />
      </span>,
      {
        admin,
        settings: {
          statuses: { "orders.outcome": { client_error: { glyph: "alert", hue: "amber" } } },
        },
      },
    );

    const status = () => document.querySelector('[data-slot="status-text"]');
    await expect.poll(() => status()?.textContent).toBe("404Client error");
    const lead = status()?.querySelector('[data-slot="cell-lead"]');
    const label = status()?.lastElementChild;
    expect(lead?.previousElementSibling).toBe(status()?.firstElementChild);
    expect(lead?.nextElementSibling).toBe(label);
    expect(lead?.className).toMatch(/font-mono/u);
    expect(getComputedStyle(lead ?? document.body).fontSize).toBe(
      getComputedStyle(label ?? document.body).fontSize,
    );
  });

  it("should_write_the_secondary_before_a_status_value_without_a_style", async () => {
    const admin = createTestAdmin();
    const field: FieldDef = {
      ...BASE,
      type: "enum",
      name: "outcome",
      label: "Status",
      enumValues: ["ok", "client_error"],
      enumLabels: { ok: "OK", client_error: "Client error" },
      secondary: "{code}",
      secondaryLayout: "before",
    };
    await renderWithProviders(
      <Cell
        def={admin.resource("orders").def}
        field={field}
        record={{ ...order(1), outcome: "ok", code: 200 }}
      />,
      {
        admin,
        settings: {
          statuses: { "orders.outcome": { client_error: { glyph: "alert", hue: "amber" } } },
        },
      },
    );

    const led = () => document.querySelector('[data-slot="cell-led"]');
    await expect.poll(() => led()?.textContent).toBe("200OK");
    expect(led()?.firstElementChild?.getAttribute("data-slot")).toBe("cell-lead");
  });

  it("should_center_the_status_icon_on_a_code_written_before_the_label", async () => {
    const admin = createTestAdmin();
    const field: FieldDef = {
      ...BASE,
      type: "enum",
      name: "outcome",
      label: "Status",
      enumValues: ["ok", "client_error"],
      enumLabels: { ok: "OK", client_error: "Client error" },
      secondary: "{code}",
      secondaryLayout: "before",
      secondaryFormat: "code",
    };
    await renderWithProviders(
      <span className="block w-80 text-sm">
        <Cell
          def={admin.resource("orders").def}
          field={field}
          record={{ ...order(1), outcome: "ok", code: 200 }}
        />
      </span>,
      {
        admin,
        settings: { statuses: { "orders.outcome": { ok: { glyph: "check", hue: "blue" } } } },
      },
    );
    await expect
      .poll(() => document.querySelector('[data-slot="status-text"]')?.textContent)
      .toBe("200OK");
    await document.fonts.ready;

    const found = await lintRendered("list", ["align.optical-center"]);

    expect(found.map((violation) => violation.message)).toEqual([]);
  });

  it("should_write_the_secondary_in_monospace_when_its_format_is_code", async () => {
    const field: FieldDef = {
      ...BASE,
      name: "title",
      label: "Title",
      secondary: "{model}",
      secondaryLayout: "below",
      secondaryFormat: "code",
    };
    await shown(field, { title: "Answer", model: "gpt-5-mini" });

    await expect.poll(() => document.querySelector('[data-slot="cell-subline"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="cell-subline"]')?.className).toMatch(/font-mono/u);
  });

  it("should_stack_the_secondary_under_the_title_beside_the_mark_in_a_title_cell", async () => {
    const admin = createTestAdmin([], {
      resources: {
        customers: { fields: { name: { secondary: "{email}", secondaryLayout: "below" } } },
      },
    });
    const def = admin.resource("customers").def;
    const field = def.fields.find((candidate) => candidate.name === "name");
    if (field === undefined) throw new Error("customers has no name field");
    const screen = await renderWithProviders(
      <span data-testid="value" className="block w-80">
        <Cell
          def={def}
          field={field}
          record={{ id: 3, name: "Ada Park", email: "ada@example.test" }}
        />
      </span>,
      { admin },
    );

    await expect.element(screen.getByText("ada@example.test")).toBeVisible();
    const title = screen.getByText("Ada Park").element().getBoundingClientRect();
    const subline = screen.getByText("ada@example.test").element().getBoundingClientRect();
    expect(subline.top).toBeGreaterThanOrEqual(title.bottom - 1);
    expect(Math.abs(subline.left - title.left)).toBeLessThanOrEqual(1);
  });
});

describe("cell presentation", () => {
  const kind: FieldDef = { ...BASE, name: "type", label: "Type" };

  async function shownAs(as: "text" | "chip" | undefined, field: FieldDef = kind) {
    const admin = createTestAdmin();
    const fields: FieldSettings = as === undefined ? {} : { orders: { [field.name]: { as } } };
    return renderWithProviders(
      <span data-testid="value">
        <Cell
          def={admin.resource("orders").def}
          field={field}
          record={{ ...order(1), type: "Base product", note: "Gift" }}
        />
      </span>,
      { admin, settings: { fields } },
    );
  }

  it("should_show_a_kind_value_as_a_chip_by_default", async () => {
    const screen = await shownAs(undefined);

    await expect.element(screen.getByText("Base product")).toBeVisible();
    expect(document.querySelector('[data-testid="value"] [data-slot="tag"]')).not.toBeNull();
  });

  it("should_show_a_kind_value_as_muted_text_when_the_display_says_text", async () => {
    const screen = await shownAs("text");

    await expect.element(screen.getByText("Base product")).toBeVisible();
    expect(document.querySelector('[data-testid="value"] [data-slot="tag"]')).toBeNull();
    expect(screen.getByText("Base product").element().className).toMatch(/text-text-secondary/u);
  });

  it("should_show_a_plain_value_as_a_chip_when_the_display_says_chip", async () => {
    const screen = await shownAs("chip", { ...BASE, name: "note", label: "Note" });

    await expect.element(screen.getByText("Gift")).toBeVisible();
    expect(document.querySelector('[data-testid="value"] [data-slot="tag"]')).not.toBeNull();
  });
});

describe("clamped cells", () => {
  const LONG = "How many samples does each customer get at the start of the season?";
  const TWO_LINES = 2;

  async function clamped(name: string, record: Readonly<Record<string, unknown>>) {
    const admin = createTestAdmin();
    const def = admin.resource("customers").def;
    const field = def.fields.find((candidate) => candidate.name === name) ?? {
      ...BASE,
      name,
      label: "Note",
    };
    return renderWithProviders(
      <span className="block w-48 text-sm whitespace-nowrap">
        <Cell def={def} field={field} record={{ id: 1, name: "Ada", ...record }} />
      </span>,
      { admin, settings: { fields: { customers: { [name]: { clamp: { lines: TWO_LINES } } } } } },
    );
  }

  function lineCount(element: Element): number {
    const style = getComputedStyle(element);
    return Math.round(element.getBoundingClientRect().height / Number.parseFloat(style.lineHeight));
  }

  it("should_wrap_a_title_to_two_lines_and_keep_the_whole_text_in_its_title", async () => {
    const screen = await clamped("name", { name: LONG });

    const title = screen.getByText(LONG).element();
    await expect.element(screen.getByText(LONG)).toBeVisible();
    expect(lineCount(title)).toBe(TWO_LINES);
    expect(title.getAttribute("title")).toBe(LONG);
  });

  it("should_wrap_a_text_value_to_two_lines", async () => {
    const screen = await clamped("note", { note: LONG });

    await expect.element(screen.getByText(LONG)).toBeVisible();
    expect(lineCount(screen.getByText(LONG).element())).toBe(TWO_LINES);
  });
});

describe("toned numbers", () => {
  it("should_mute_a_zero_count_when_its_tone_rule_matches", async () => {
    const count: FieldDef = {
      ...BASE,
      type: "integer",
      name: "candidates_count",
      label: "Candidates",
      tones: [{ when: { field: "candidates_count", op: "eq", value: 0 }, tone: "muted" }],
    };
    await shown(count, { candidates_count: 0 });
    await expect.poll(() => document.querySelector('[data-tone="muted"]')?.textContent).toBe("0");
    const tone = document.querySelector<HTMLElement>('[data-tone="muted"]');
    const figure = tone?.querySelector<HTMLElement>("span") ?? tone;

    expect(getComputedStyle(figure ?? document.body).color).toBe(
      getComputedStyle(tone ?? document.body).color,
    );
  });
});

describe("statuses on a flag", () => {
  const sandbox: FieldDef = {
    ...BASE,
    type: "boolean",
    name: "is_sandbox",
    label: "Environment",
    enumLabels: { true: "Sandbox", false: "Production" },
  };
  const settings = {
    statuses: { "orders.is_sandbox": { true: { glyph: "filled", hue: "amber" } } },
  } as const;

  async function flag(value: boolean) {
    const admin = createTestAdmin();
    await renderWithProviders(
      <span data-testid="value">
        <Cell
          def={admin.resource("orders").def}
          field={sandbox}
          record={{ ...order(1), is_sandbox: value }}
        />
      </span>,
      { admin, settings },
    );
    await expect
      .poll(() => document.querySelector('[data-testid="value"]')?.textContent)
      .not.toBe("");
    return document.querySelector('[data-testid="value"]');
  }

  it("should_badge_a_flag_value_that_has_a_status_style", async () => {
    const cell = await flag(true);

    expect(cell?.textContent).toBe("Sandbox");
    expect(cell?.querySelector('[data-slot="status-text"]')).not.toBeNull();
  });

  it("should_write_a_flag_value_without_a_status_style_as_plain_text", async () => {
    const cell = await flag(false);

    expect(cell?.textContent).toBe("Production");
    expect(cell?.querySelector('[data-slot="status-text"]')).toBeNull();
  });
});

describe("relative secondary", () => {
  const HOUR_MS = 3_600_000;
  const DAY_MS = 24 * HOUR_MS;
  const LATER_HOURS = 3;
  const MID_HOUR_MS = HOUR_MS / 2;
  const EARLIER_DAYS = 2;
  const dispatch: FieldDef = {
    ...BASE,
    type: "datetime",
    name: "dispatch_at",
    label: "Dispatch",
    secondary: "{dispatch_at|relative}",
  };

  beforeEach(() => fixClock());
  afterEach(() => freeClock());

  it("should_show_a_coming_moment_relative_with_a_future_glyph", async () => {
    const at = new Date(FIXED_NOW.getTime() + LATER_HOURS * HOUR_MS + MID_HOUR_MS).toISOString();
    await shown(dispatch, { dispatch_at: at });

    const subline = document.querySelector('[data-slot="cell-subline"]');
    await expect.poll(() => subline?.textContent).toBe("in 3 hours");
    expect(subline?.querySelector('[data-slot="cell-relative"]')?.getAttribute("data-tense")).toBe(
      "future",
    );
    expect(subline?.querySelector("svg")).not.toBeNull();
  });

  it("should_show_a_passed_moment_relative_with_a_past_glyph", async () => {
    const at = new Date(FIXED_NOW.getTime() - EARLIER_DAYS * DAY_MS).toISOString();
    await shown(dispatch, { dispatch_at: at });

    const subline = document.querySelector('[data-slot="cell-subline"]');
    await expect.poll(() => subline?.textContent).toBe("2 days ago");
    expect(subline?.querySelector('[data-slot="cell-relative"]')?.getAttribute("data-tense")).toBe(
      "past",
    );
  });
});

describe("replaced display values", () => {
  const REPLACE = { shopsync: "AutoSync" };
  const process: FieldDef = { ...BASE, name: "process", label: "Process", replace: REPLACE };

  it("should_show_a_text_value_with_its_replacements_ignoring_case", async () => {
    const screen = await shown(process, { process: "ShopSync importer" });

    await expect
      .poll(() => screen.getByTestId("value").element().textContent)
      .toBe("AutoSync importer");
  });

  it("should_label_a_choice_by_its_replacement", async () => {
    const field: FieldDef = {
      ...process,
      type: "enum",
      enumValues: ["shopsync", "canopy"],
    };
    const screen = await shown(field, { process: "shopsync" });

    await expect.poll(() => screen.getByTestId("value").element().textContent).toBe("AutoSync");
  });

  it("should_fill_a_template_with_the_replaced_value", async () => {
    const field: FieldDef = { ...BASE, name: "title", label: "Title", secondary: "{process}" };
    const admin = createTestAdmin();
    const def = admin.resource("orders").def;
    const screen = await renderWithProviders(
      <span data-testid="value">
        <Cell
          def={{ ...def, fields: [...def.fields, process] }}
          field={field}
          record={{ ...order(1), title: "Run", process: "shopsync" }}
        />
      </span>,
      { admin },
    );

    await expect.poll(() => screen.getByTestId("value").element().textContent).toBe("RunAutoSync");
  });
});
