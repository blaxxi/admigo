import { describe, expect, it } from "vitest";
import { LifecycleTimeline } from "../../src";
import type { FieldSettings } from "../../src";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import type { LumenRecord } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import { axeViolations } from "../axe";
import "../../src/app/styles/styles.css";

const HISTORY = [
  { to: "paid", at: "2026-11-05T10:00:00Z" },
  { to: "shipped", at: "2026-11-07T10:00:00Z" },
  { to: "paid", at: "2026-11-06T10:00:00Z" },
];
const TIMELINE: FieldSettings = {
  orders: {
    status: {
      timeline: {
        steps: ["pending", "paid", "shipped"],
        historyField: "status_history",
        toField: "to",
        atField: "at",
        fallbacks: { pending: "placed_on" },
      },
    },
  },
};
const PLAIN: FieldSettings = { orders: { status: { timeline: true } } };

function admin(record: LumenRecord) {
  return createTestAdmin([
    lumen.record("orders", () => record),
    lumen.list("orders", [record]),
    lumen.list("customers", [customer(4)]),
  ]);
}

function shipped(overrides: LumenRecord = {}): LumenRecord {
  return order(22, {
    customer: customer(4),
    customer_id: 4,
    status: "shipped",
    placed_on: "2026-11-03",
    status_history: HISTORY,
    ...overrides,
  });
}

function steps(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="lifecycle-step"]')];
}

describe("lifecycle timeline", () => {
  it("should_date_each_step_by_its_first_move_and_fall_back_to_a_record_date", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: admin(shipped()),
      fields: TIMELINE,
    });

    const bar = screen.getByRole("list", { name: "Status progress" });
    await expect.element(bar).toBeVisible();
    expect(steps().map((step) => step.dataset["state"])).toEqual(["done", "done", "current"]);
    const [pending, paid, current] = steps();
    expect(current?.getAttribute("aria-current")).toBe("step");
    expect(paid?.textContent).toMatch(/Paid.*Nov 5/);
    expect(current?.textContent).toMatch(/Shipped.*Nov 7/);
    expect(pending?.textContent).toMatch(/Pending.*Nov 3/);
    expect(pending?.textContent).toContain("Date from Placed on");
    const facts = document.querySelector('[data-slot="facts"]');
    const timeline = bar.element();
    expect(
      facts !== null &&
        timeline.compareDocumentPosition(facts) === Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(true);
  });

  it("should_dim_the_whole_bar_when_the_record_left_the_path", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: admin(shipped({ status: "cancelled" })),
      fields: TIMELINE,
    });

    const bar = screen.getByRole("list", { name: "Status progress" });
    await expect.element(bar).toBeVisible();
    expect(
      bar.element().closest('[data-slot="lifecycle-timeline"]')?.hasAttribute("data-off-path"),
    ).toBe(true);
    expect(steps().some((step) => step.hasAttribute("aria-current"))).toBe(false);
    const dot = steps()[0]?.querySelector('[aria-hidden="true"]');
    expect(dot === null || dot === undefined ? "" : getComputedStyle(dot).opacity).toBe("0.6");
  });

  it("should_keep_text_readable_when_the_record_left_the_path", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: admin(shipped({ status: "cancelled" })),
      fields: TIMELINE,
    });

    const bar = screen.getByRole("list", { name: "Status progress" });
    await expect.element(bar).toBeVisible();

    const contrast = (await axeViolations()).filter((violation) =>
      violation.startsWith("color-contrast"),
    );
    expect(contrast).toEqual([]);
  });

  it("should_step_through_every_enum_value_when_turned_on_without_a_history", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: admin(shipped({ status: "paid", status_history: [] })),
      fields: PLAIN,
    });

    await expect.element(screen.getByRole("list", { name: "Status progress" })).toBeVisible();
    expect(steps().map((step) => step.dataset["state"])).toEqual([
      "done",
      "current",
      "next",
      "next",
      "next",
    ]);
  });

  it("should_place_the_timeline_in_a_user_page", async () => {
    const screen = await renderWithProviders(<LifecycleTimeline resource="orders" id={22} />, {
      admin: admin(shipped()),
      settings: { fields: TIMELINE },
    });

    await expect.element(screen.getByRole("list", { name: "Status progress" })).toBeVisible();
    expect(steps()).toHaveLength(3);
  });
});
