import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { act } from "../act";
import { createTestAdmin, products } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { refreshWanted } from "../../src/features/auto-refresh";
import "../../src/app/styles/styles.css";

const PRODUCT_COUNT = 2;
const EVERY_SECONDS = 30;
const FAST_SECONDS = 2;
const queued = { field: "status", op: "eq" as const, value: "queued" };

describe("auto refresh", () => {
  it("should_refresh_only_while_a_row_matches_the_rule", () => {
    const admin = createTestAdmin([], {
      resources: { products: { refresh: { every: EVERY_SECONDS, while: queued } } },
    });
    const resource = admin.resource("products");

    expect(refreshWanted(resource, [{ status: "queued" }, { status: "done" }])).toBe(true);
    expect(refreshWanted(resource, [{ status: "done" }])).toBe(false);
    expect(refreshWanted(createTestAdmin().resource("products"), [{ status: "queued" }])).toBe(
      false,
    );
  });

  it("should_refresh_at_the_idle_cadence_once_no_row_matches", async () => {
    const admin = createTestAdmin([lumen.list("products", products(PRODUCT_COUNT))], {
      resources: {
        products: {
          refresh: { every: FAST_SECONDS, while: queued, otherwise: EVERY_SECONDS },
        },
      },
    });
    const { screen } = await renderShell("/products", { admin });
    const button = screen.getByRole("button", { name: "Refresh" });

    await expect.element(button).toHaveAttribute("data-auto", "");
    await expect
      .element(button)
      .toHaveAccessibleDescription(expect.stringContaining(`${EVERY_SECONDS}`));
  });

  it("should_reload_the_list_from_the_refresh_button", async () => {
    let reads = 0;
    const list = http.get(`${LUMEN_BASE_URL}/products`, () => {
      reads += 1;
      return HttpResponse.json({ data: products(PRODUCT_COUNT), meta: { total: PRODUCT_COUNT } });
    });
    const admin = createTestAdmin([list, lumen.list("categories", [])], {
      resources: { products: { refresh: { every: EVERY_SECONDS } } },
    });
    const { screen } = await renderShell("/products", { admin });
    await expect.element(screen.getByText("Product 1")).toBeVisible();
    const before = reads;

    await act(() => screen.getByRole("button", { name: "Refresh" }).click());

    await expect.poll(() => reads).toBeGreaterThan(before);
  });
});
