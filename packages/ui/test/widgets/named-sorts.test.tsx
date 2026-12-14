import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { createTestAdmin, products } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const OPTIONS = [
  { value: "demand", label: "Most requested", default: true },
  { value: "recent", label: "Most recent" },
];

describe("named sort options", () => {
  it("should_offer_the_named_options_and_send_the_one_picked", async () => {
    const sorts: (string | null)[] = [];
    const admin = createTestAdmin(
      [
        http.get(`${LUMEN_BASE_URL}/products`, ({ request }) => {
          sorts.push(new URL(request.url).searchParams.get("sort"));
          return HttpResponse.json({ data: products(2), meta: { total: 2 } });
        }),
      ],
      { resources: { products: { listing: { sort: { param: "sort" }, sortOptions: OPTIONS } } } },
    );
    const { screen } = await renderShell("/products", { admin });

    await expect.poll(() => sorts.at(-1)).toBe("demand");
    await screen.getByRole("button", { name: "Sort" }).click();
    await expect.element(page.getByRole("menuitemradio", { name: "Most requested" })).toBeChecked();
    expect(page.getByRole("menuitemradio", { name: "Ascending" }).query()).toBeNull();
    await page.getByRole("menuitemradio", { name: "Most recent" }).click();

    await expect.poll(() => sorts.at(-1)).toBe("recent");
    await expect.element(screen.getByRole("button", { name: "Sort: Most recent" })).toBeVisible();
  });
});
