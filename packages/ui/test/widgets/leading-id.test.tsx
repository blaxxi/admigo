import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import type { SavedView } from "@admigo/core";
import { createTestAdmin, customer } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const CUSTOMERS = "customers";
const ROWS = 3;
const ALL: SavedView = {
  id: "all",
  resource: CUSTOMERS,
  name: "All",
  scope: "global",
  query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 25 } },
  columns: ["id", "name", "email"],
  isDefault: true,
};

afterEach(() => cleanup());

function unselectableCustomers() {
  return createTestAdmin(
    [
      lumen.list(
        CUSTOMERS,
        Array.from({ length: ROWS }, (_, index) => customer(index + 1)),
      ),
    ],
    {
      resources: { [CUSTOMERS]: { operations: { delete: false }, views: [ALL] } },
    },
  );
}

function inset(cell: Element | null): number | undefined {
  if (cell === null) return undefined;
  const lefts = [
    ...cell.querySelectorAll("svg:not([data-slot=sort-arrow]), [data-slot=header-label]"),
  ].map((node) => node.getBoundingClientRect().left);
  return Math.round(Math.min(...lefts) - cell.getBoundingClientRect().left);
}

function cellInset(): number {
  return Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--cell-px"),
  );
}

describe("leading id column", () => {
  it("should_start_the_id_header_at_the_cell_inset_like_any_text_column", async () => {
    await renderShell(`/${CUSTOMERS}`, { admin: unselectableCustomers() });

    await expect.poll(() => inset(document.querySelector('th[data-col="id"]'))).toBeDefined();
    expect(document.querySelector("[role=grid] thead th [role=checkbox]")).toBeNull();
    expect(inset(document.querySelector('th[data-col="id"]'))).toBe(cellInset());
  });

  it("should_start_the_id_cells_at_the_cell_inset", async () => {
    await renderShell(`/${CUSTOMERS}`, { admin: unselectableCustomers() });

    const cell = () => document.querySelector("[role=grid] tbody tr td:nth-child(2)");
    await expect.poll(() => cell()?.textContent).toBe("1");
    const text = document.createTreeWalker(cell() as Element, NodeFilter.SHOW_TEXT).nextNode();
    const range = document.createRange();
    range.selectNodeContents(text as Node);
    const left =
      range.getBoundingClientRect().left - (cell() as Element).getBoundingClientRect().left;
    expect(Math.round(left)).toBe(cellInset());
  });
});
