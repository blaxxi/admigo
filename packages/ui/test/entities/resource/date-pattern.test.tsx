import type { ConfigOverrides, FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createTestAdmin, order } from "../../factories";
import { lumen } from "../../msw/lumen";
import { emptyLists, renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

const ORDER = order(7, { placed_on: "1993-05-15", created_at: "2026-11-28T23:36:20Z" });
const UTC = { timeZone: "UTC" } as const;
const PATTERNS: ConfigOverrides = {
  resources: {
    orders: {
      fields: {
        placed_on: { datePattern: "dd.MM.yyyy" },
        created_at: { datePattern: "MMM d, HH:mm:ss 'UTC'" },
      },
    },
  },
};

function admin(overrides: ConfigOverrides) {
  return createTestAdmin(
    [lumen.list("orders", [ORDER]), lumen.record("orders", () => ORDER), ...emptyLists()],
    overrides,
  );
}

function cell(name: string): string | undefined {
  return (
    document.querySelector(`tr[data-slot="row"] td[data-col="${name}"]`)?.textContent ?? undefined
  );
}

describe("per-field date pattern", () => {
  it("should_write_list_cells_with_the_field_pattern", async () => {
    await renderShell("/orders", {
      admin: admin(PATTERNS),
      format: UTC,
      views: { orders: "table" },
    });

    await expect.poll(() => cell("placed_on")).toBe("15.05.1993");
    expect(cell("created_at")).toBe("Nov 28, 23:36:20 UTC");
  });

  it("should_write_the_record_value_with_the_field_pattern", async () => {
    const { screen } = await renderShell("/orders/7", { admin: admin(PATTERNS), format: UTC });

    await expect.element(screen.getByText("15.05.1993").first()).toBeVisible();
  });

  it("should_fill_a_template_with_the_field_pattern", async () => {
    await renderShell("/orders", {
      admin: admin({
        resources: {
          orders: {
            fields: {
              placed_on: { datePattern: "dd.MM.yyyy" },
              status: { secondary: "since {placed_on}", secondaryLayout: "below" },
            },
          },
        },
      }),
      format: UTC,
      views: { orders: "table" },
    });

    await expect.poll(() => cell("status")).toContain("since 15.05.1993");
  });

  async function dueOn(datePattern: string) {
    const field = (name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}) => ({
      name,
      type,
      label: name,
      nullable: true,
      readOnly: false,
      required: false,
      ...extra,
    });
    const { screen } = await renderShell("/payments/new", {
      admin: createTestAdmin(emptyLists(), {
        resources: {
          payments: {
            label: "Payments",
            path: "/payments",
            idField: "id",
            operations: { list: true, get: true, create: true, update: false, delete: false },
            fields: [
              field("id", "integer", { readOnly: true }),
              field("due_on", "date", { label: "Due on", datePattern }),
            ],
          },
        },
      }),
      format: UTC,
    });
    return screen.getByRole("textbox", { name: /^Due on/ });
  }

  it("should_show_and_read_a_date_input_in_the_field_pattern", async () => {
    const input = await dueOn("dd.MM.yyyy");

    await input.fill("01.02.2024");
    await userEvent.tab();

    await expect.element(input).toHaveValue("01.02.2024");
    await expect.element(input).toHaveAttribute("placeholder", "DD.MM.YYYY");
  });

  it("should_hint_a_named_month_pattern_in_upper_case_tokens", async () => {
    const input = await dueOn("MMM d, yyyy");

    await expect.element(input).toHaveAttribute("placeholder", "MMM DD, YYYY");
  });
});
