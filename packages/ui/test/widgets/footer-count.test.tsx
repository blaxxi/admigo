import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { createTestAdmin, product } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

afterEach(() => cleanup());

function footerText(): string {
  return document.querySelector('[data-slot="table-footer"]')?.textContent ?? "";
}

function products(count: number) {
  return Array.from({ length: count }, (_, index) =>
    product(index + 1, { status: index === 0 ? "archived" : "active" }),
  );
}

const NOUN = { resources: { products: { noun: { one: "product", other: "products" } } } };

function filtered(rows: ReturnType<typeof products>) {
  return http.get(`${LUMEN_BASE_URL}/products`, ({ request }) => {
    const status = new URL(request.url).searchParams.get("filter[status]");
    const data = status === null ? rows : rows.filter((row) => row["status"] === status);
    return HttpResponse.json({ data, meta: { total: data.length } });
  });
}

describe("list footer count", () => {
  it("should_name_the_records_in_the_plural_of_the_whole_count", async () => {
    await renderShell("/products?f.status.eq=archived", {
      admin: createTestAdmin([filtered(products(2)), lumen.list("categories", [])], NOUN),
    });

    await expect.poll(footerText).toContain("1 of 2 products");
  });

  it("should_name_a_single_record_in_the_singular", async () => {
    await renderShell("/products", {
      admin: createTestAdmin(
        [lumen.list("products", products(1)), lumen.list("categories", [])],
        NOUN,
      ),
    });

    await expect.poll(footerText).toContain("1 product");
    expect(footerText()).not.toContain("1 products");
  });
});
