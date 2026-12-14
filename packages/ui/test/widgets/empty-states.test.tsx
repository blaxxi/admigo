import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import type { SavedView } from "@admigo/core";
import { RecordList } from "../../src";
import { createTestAdmin, products } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const COPY = {
  title: "No lamps yet",
  description: "Lamps you add appear here and in the shop.",
  filtered: { title: "No matching lamps", description: "Try another status or clear the search." },
};
const PAGE = { kind: "offset", page: 1, perPage: 25 } as const;
const ARCHIVED: SavedView = {
  id: "archived",
  resource: PRODUCTS,
  name: "Archived",
  scope: "global",
  query: { filters: [{ field: "status", op: "eq", value: "archived" }], sort: [], page: PAGE },
  attention: true,
  empty: { title: "Nothing archived", description: "Archived lamps land here." },
};
const ACTIVE: SavedView = {
  ...ARCHIVED,
  id: "active",
  name: "Active",
  query: { ...ARCHIVED.query, filters: [{ field: "status", op: "eq", value: "active" }] },
};

afterEach(() => cleanup());

function shown(): string {
  return document.querySelector('[data-slot="empty-state"]')?.textContent ?? "";
}

function emptyList() {
  return lumen.list(PRODUCTS, []);
}

function byStatus() {
  return http.get(`${LUMEN_BASE_URL}/${PRODUCTS}`, ({ request }) => {
    const data = request.url.includes("archived") ? [] : products(3);
    return HttpResponse.json({ data, meta: { total: data.length } });
  });
}

describe("empty states with a description", () => {
  it("should_show_the_resource_title_and_description_when_the_list_has_no_records", async () => {
    const admin = createTestAdmin([emptyList()], { resources: { products: { empty: COPY } } });

    await renderShell(`/${PRODUCTS}`, { admin });

    await expect.poll(shown).toContain(COPY.title);
    expect(shown()).toContain(COPY.description);
  });

  it("should_show_the_filtered_copy_when_people_narrow_the_list", async () => {
    const admin = createTestAdmin([emptyList()], { resources: { products: { empty: COPY } } });

    await renderShell(`/${PRODUCTS}?q=brass`, { admin });

    await expect.poll(shown).toContain(COPY.filtered.title);
    expect(shown()).toContain(COPY.filtered.description);
  });

  it("should_keep_the_short_text_and_filtered_line_working", async () => {
    const admin = createTestAdmin([emptyList()], {
      resources: { products: { empty: { text: "Nothing on sale", filtered: "No such lamp" } } },
    });

    await renderShell(`/${PRODUCTS}?q=brass`, { admin });

    await expect.poll(shown).toContain("No such lamp");
  });

  it("should_show_the_view_copy_not_the_filtered_one_when_a_saved_view_has_no_records", async () => {
    const admin = createTestAdmin([byStatus()], {
      resources: { products: { empty: COPY, views: [ACTIVE, ARCHIVED] } },
    });

    await renderShell(`/${PRODUCTS}?f.status.eq=archived`, { admin });

    await expect.poll(shown).toContain("Nothing archived");
    expect(shown()).toContain("Archived lamps land here.");
    expect(shown()).not.toContain(COPY.filtered.title);
  });

  it("should_show_the_resource_copy_in_a_record_list_with_no_records", async () => {
    const admin = createTestAdmin([emptyList()], { resources: { products: { empty: COPY } } });

    await renderShell("/insights", {
      admin,
      pages: [{ path: "/insights", element: <RecordList resource={PRODUCTS} /> }],
    });

    await expect.poll(shown).toContain(COPY.title);
    expect(shown()).toContain(COPY.description);
  });
});
