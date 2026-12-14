import { describe, expect, it } from "vitest";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const TOKYO = "Asia/Tokyo";
const BROWSER_ZONE = new Intl.DateTimeFormat().resolvedOptions().timeZone;
const LATE_UTC = "2026-11-03T20:30:00Z";

function orders() {
  return createTestAdmin(
    [
      lumen.list("orders", [order(1, { created_at: LATE_UTC, customer: customer(1) })]),
      lumen.list("customers", [customer(1)]),
    ],
    { resources: { orders: { fields: { total: { type: "money" as const } } } } },
  );
}

function header(name: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('[data-slot="header-label"]')].find(
    (label) => label.textContent === name,
  );
}

describe("business time zone", () => {
  it("should_show_datetimes_in_the_format_zone_and_name_it_on_the_column_header", async () => {
    const { screen } = await renderShell("/orders", {
      admin: orders(),
      format: { timeZone: TOKYO },
    });

    await expect.poll(() => header("Created at")).toBeDefined();
    expect(header("Created at")?.title).toMatch(/^Created at · .*Japan/u);
    expect(header("Status")?.title).toBe("Status");
    await expect.element(screen.getByText(/Nov 4/u).first()).toBeVisible();
  });

  it("should_keep_the_plain_header_when_the_zone_is_the_browsers_own", async () => {
    await renderShell("/orders", { admin: orders(), format: { timeZone: BROWSER_ZONE } });

    await expect.poll(() => header("Created at")?.title).toBe("Created at");
  });
});
