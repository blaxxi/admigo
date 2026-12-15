import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const EUROPEAN = {
  locale: "fr-FR",
  date: "dd.MM.yyyy",
  dateTime: "dd.MM.yyyy HH:mm",
  hour12: false,
};

afterEach(() => cleanup());

describe("Lumen orders in a fixed European format", () => {
  it("should_show_european_days_and_money_in_the_orders_list", async () => {
    const { screen } = await renderShell("/orders", {
      admin: createTestAdmin([
        lumen.list("orders", [order(1, { total: 1234.56, placed_on: "2026-03-05" })]),
      ]),
      i18n: { currency: "EUR" },
      format: EUROPEAN,
      views: { orders: "table" },
    });

    await expect.element(screen.getByText("05.03.2026").first()).toBeVisible();
    await expect.element(screen.getByText(/^1\s234,56\s€$/u).first()).toBeVisible();
    await expect.element(screen.getByText("03.11.2026 09:00").first()).toBeVisible();
  });
});
