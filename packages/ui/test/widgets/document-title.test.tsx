import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { keys } from "../../src/shared/api";
import { createTestAdmin, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import { DocumentTitle } from "../../src/widgets/app-shell/ui/document-title";
import "../../src/app/styles/styles.css";

const PRODUCT_ID = 7;
const PRODUCT_NAME = "Café & Co espresso blend";
const VIEWS = {
  resources: {
    orders: {
      views: [
        {
          id: "all",
          resource: "orders",
          name: "All",
          scope: "global" as const,
          isDefault: true,
          query: { filters: [], sort: [], page: { kind: "offset" as const, page: 1, perPage: 50 } },
        },
        {
          id: "pending",
          resource: "orders",
          name: "Pending",
          scope: "global" as const,
          query: {
            filters: [{ field: "status", op: "eq" as const, value: "pending" }],
            sort: [],
            page: { kind: "offset" as const, page: 1, perPage: 50 },
          },
        },
      ],
    },
  },
};

describe("document title", () => {
  it.each([
    { path: "/", title: "Home · Lumen Store" },
    { path: "/orders", title: "Orders · Lumen Store" },
    { path: "/products/new", title: "New · Products · Lumen Store" },
    { path: "/orders/489", title: "#489 · Orders · Lumen Store" },
    { path: "/nowhere", title: "Lumen Store" },
  ])("should_name_the_page_most_specific_first ($path)", async ({ path, title }) => {
    await renderShell(path);

    await expect.poll(() => document.title).toBe(title);
  });

  it.each([
    { path: "/orders", title: "Orders · Admin — Lumen" },
    { path: "/orders/489", title: "#489 · Orders · Admin — Lumen" },
    { path: "/nowhere", title: "Lumen Store" },
  ])("should_fill_the_title_template_with_the_page ($path)", async ({ path, title }) => {
    await renderShell(path, { title: { template: "{page} · Admin — Lumen" } });

    await expect.poll(() => document.title).toBe(title);
  });

  it("should_ask_search_engines_not_to_index_the_admin", async () => {
    document.querySelector('meta[name="robots"]')?.remove();

    await renderShell("/orders", { handlers: [lumen.list("orders", [])] });

    await expect
      .poll(() => document.querySelector('meta[name="robots"]')?.getAttribute("content"))
      .toBe("noindex, nofollow");
  });

  it("should_name_the_open_view_before_its_resource", async () => {
    const admin = createTestAdmin([lumen.list("orders", [])], VIEWS);

    await renderShell("/orders?f.status.eq=pending", { admin });

    await expect.poll(() => document.title).toBe("Pending · Orders · Lumen Store");
  });

  it("should_use_the_record_title_once_it_is_loaded_when_editing", async () => {
    const client = new QueryClient();
    client.setQueryData(
      keys.record("products", String(PRODUCT_ID)),
      product(PRODUCT_ID, { name: PRODUCT_NAME }),
    );

    await renderWithProviders(<DocumentTitle />, {
      client,
      path: `/products/${PRODUCT_ID}/edit`,
      settings: { brand: { name: "Lumen Store" } },
    });

    await expect.poll(() => document.title).toBe(`Edit ${PRODUCT_NAME} · Products · Lumen Store`);
  });

  it("should_point_the_favicon_at_the_admigo_tile_when_the_page_has_none", async () => {
    document.querySelectorAll('link[rel="icon"]').forEach((link) => link.remove());

    await renderShell("/orders");

    await expect
      .poll(
        () => document.querySelector<HTMLLinkElement>('link[rel="icon"][data-admigo]')?.href ?? "",
      )
      .toMatch(/^data:image\/svg\+xml/);
  });
});
