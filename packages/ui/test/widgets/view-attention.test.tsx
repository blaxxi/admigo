import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import type { SavedView } from "@admigo/core";
import { createTestAdmin, products } from "../factories";
import { LUMEN_BASE_URL } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCTS = "products";
const PAGE = { kind: "offset", page: 1, perPage: 25 } as const;
const ARCHIVED: SavedView = {
  id: "archived",
  resource: PRODUCTS,
  name: "Archived",
  scope: "global",
  query: { filters: [{ field: "status", op: "eq", value: "archived" }], sort: [], page: PAGE },
  attention: true,
};
const ACTIVE: SavedView = {
  ...ARCHIVED,
  id: "active",
  name: "Active",
  query: { ...ARCHIVED.query, filters: [{ field: "status", op: "eq", value: "active" }] },
};

afterEach(() => cleanup());

function byStatus() {
  return http.get(`${LUMEN_BASE_URL}/${PRODUCTS}`, ({ request }) => {
    const data = request.url.includes("archived") ? [] : products(3);
    return HttpResponse.json({ data, meta: { total: data.length } });
  });
}

describe("attention view tabs", () => {
  it("should_mark_an_attention_view_tab_only_when_its_count_is_above_zero", async () => {
    const admin = createTestAdmin([byStatus()], {
      resources: {
        products: { views: [{ ...ACTIVE, attention: true }, ARCHIVED] },
      },
    });

    await renderShell(`/${PRODUCTS}?f.status.eq=active`, { admin });

    const count = (name: string) =>
      [...document.querySelectorAll('[data-slot="view-tab"]')]
        .find((tab) => tab.textContent?.startsWith(name))
        ?.querySelector('[data-slot="tab-count"]');
    await expect.poll(() => count("Active")?.getAttribute("data-attention")).toBe("true");
    await expect.poll(() => count("Archived")?.textContent).toContain("0");
    expect(count("Archived")?.hasAttribute("data-attention")).toBe(false);
  });
});
