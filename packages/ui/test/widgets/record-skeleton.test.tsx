import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const FACTS = ["price", "status", "sku"];
const SERVER_ERROR = 500;
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "media", label: "Media", items: ["images"] },
];

afterEach(() => cleanup());

function waiting() {
  return createTestAdmin([
    http.get(`${LUMEN_BASE_URL}/products/4`, () => new Promise<never>(() => undefined)),
    lumen.list("products", [product(4)]),
  ]);
}

function skeleton(): HTMLElement | null {
  return document.querySelector('[data-slot="record-skeleton"]');
}

describe("record page while it loads", () => {
  it("should_shape_the_placeholder_like_the_page_with_its_facts_tabs_and_rail", async () => {
    await renderShell("/products/4", {
      admin: waiting(),
      records: { products: { facts: FACTS, tabs: TABS } },
    });

    await expect.poll(() => skeleton()).not.toBeNull();
    expect(skeleton()?.getAttribute("aria-busy")).toBe("true");
    expect(skeleton()?.querySelectorAll('[data-slot="record-skeleton-fact"]')).toHaveLength(
      FACTS.length,
    );
    expect(skeleton()?.querySelectorAll('[data-slot="record-skeleton-tab"]')).toHaveLength(
      TABS.length,
    );
    expect(skeleton()?.querySelector('[data-slot="record-skeleton-rail"]')).not.toBeNull();
  });

  it("should_lay_the_placeholder_body_out_in_the_columns_the_record_names", async () => {
    await renderShell("/products/4", {
      admin: waiting(),
      records: { products: { loading: { columns: ["4.5rem", "1.15fr", "1fr"] } } },
    });

    await expect.poll(() => skeleton()).not.toBeNull();
    const columns = skeleton()?.querySelectorAll('[data-slot="record-skeleton-column"]');
    expect(columns).toHaveLength(3);
    expect(skeleton()?.querySelector('[data-slot="record-skeleton-rail"]')).toBeNull();
  });
});

describe("record page when its read fails", () => {
  it("should_word_the_failure_with_the_record_error_messages", async () => {
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/products/4`, () =>
        HttpResponse.json({ message: "Boom" }, { status: SERVER_ERROR }),
      ),
      lumen.list("products", [product(4)]),
    ]);
    await renderShell("/products/4", {
      admin,
      records: {
        products: {
          errorMessages: {
            server: { title: "Couldn't load this product", description: "Retry in a minute." },
          },
        },
      },
    });

    await expect.element(page.getByText("Couldn't load this product")).toBeVisible();
    expect(document.body.textContent).toContain("Retry in a minute.");
  });

  it("should_show_the_failure_as_an_inline_alert_when_the_record_asks", async () => {
    const admin = createTestAdmin([
      http.get(`${LUMEN_BASE_URL}/products/4`, () =>
        HttpResponse.json({ message: "Boom" }, { status: SERVER_ERROR }),
      ),
      lumen.list("products", [product(4)]),
    ]);
    await renderShell("/products/4", {
      admin,
      records: {
        products: {
          errorVariant: "alert",
          errorMessages: { server: { title: "Couldn't load this product" } },
        },
      },
    });

    const alert = page.getByRole("alert").filter({ hasText: "Couldn't load this product" });
    await expect.element(alert).toBeVisible();
    expect(alert.element().getAttribute("data-variant")).toBe("alert");
    const main = document.querySelector("main")?.getBoundingClientRect();
    const box = alert.element().getBoundingClientRect();
    expect(box.top - (main?.top ?? 0)).toBeLessThan(box.height + 48);
  });
});

describe("list page while it loads", () => {
  it("should_mark_the_table_busy_while_it_shows_placeholder_rows", async () => {
    await renderShell("/products", {
      admin: createTestAdmin([
        http.get(`${LUMEN_BASE_URL}/products`, () => new Promise<never>(() => undefined)),
        lumen.list("categories", []),
      ]),
    });

    await expect
      .poll(() => document.querySelector('[role="grid"] [data-slot="skeleton"]'))
      .not.toBeNull();
    expect(document.querySelector('[role="grid"]')?.getAttribute("aria-busy")).toBe("true");
  });
});
