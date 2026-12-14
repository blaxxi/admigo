import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { TableView } from "../../src";
import { createTestAdmin, customer, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const COUNT = 30;
const NEUTRAL_CHROMA = 0.05;
const PER_PAGE = 10;
const ORDERS = Array.from({ length: COUNT }, (_, index) =>
  order(index + 1, { status: index % 2 === 0 ? "paid" : "pending", total: index + 1 }),
);

function admin() {
  return createTestAdmin([lumen.list("orders", ORDERS), lumen.list("customers", [customer(1)])]);
}

function rowCount(): number {
  return document.querySelectorAll('[data-slot="table-view"] tr[data-slot="row"]').length;
}

describe("TableView on a custom page", () => {
  it("should_render_a_resource_table_with_server_pages_and_open_rows", async () => {
    const opened: string[] = [];
    await renderShell("/runs", {
      admin: admin(),
      pages: [
        {
          path: "/runs",
          label: "Runs",
          element: (
            <TableView
              resource="orders"
              query={{
                filters: [],
                sort: [],
                page: { kind: "offset", page: 1, perPage: PER_PAGE },
              }}
              onOpen={(id) => opened.push(id)}
            />
          ),
        },
      ],
    });

    await expect.poll(rowCount).toBeGreaterThan(0);
    await expect.element(page.getByText(/of 30/)).toBeVisible();
    await page.getByRole("button", { name: "Next page" }).click();
    await expect.element(page.getByText("11–20 of 30")).toBeVisible();
    document.querySelector<HTMLElement>('tr[data-slot="row"]')?.click();
    await expect.poll(() => opened.length).toBe(1);
    expect(document.querySelector('[data-slot="table-view"]')).not.toBeNull();
  });

  it("should_show_its_own_empty_content_when_nothing_matches", async () => {
    await renderShell("/runs", {
      admin: createTestAdmin([lumen.list("orders", []), lumen.list("customers", [])]),
      pages: [
        {
          path: "/runs",
          label: "Runs",
          element: <TableView resource="orders" empty={<p>No runs yet</p>} />,
        },
      ],
    });

    await expect.element(page.getByText("No runs yet")).toBeVisible();
  });
});

describe("a section before a generated list", () => {
  it("should_place_a_section_above_the_list_with_the_list_query", async () => {
    await renderShell("/orders", {
      admin: admin(),
      lists: {
        orders: {
          before: ({ query }) => <p>Pending queue sorted by {query.sort[0]?.field ?? "nothing"}</p>,
        },
      },
    });

    const before = page.getByText(/Pending queue sorted by/);
    await expect.element(before).toBeVisible();
    expect(before.element().closest('[data-slot="list-before"]')).not.toBeNull();
  });
});

describe("row tones on resource lists", () => {
  it("should_dim_every_cell_of_a_muted_row_including_the_title", async () => {
    await renderShell("/orders", {
      admin: admin(),
      lists: {
        orders: {
          rowTones: [{ when: { field: "status", op: "eq", value: "pending" }, tone: "muted" }],
        },
      },
    });

    await expect
      .poll(() => document.querySelectorAll('tr[data-slot="row"]').length)
      .toBeGreaterThan(1);
    const rows = document.querySelectorAll<HTMLElement>('tr[data-slot="row"]');
    const texts = (row: HTMLElement | undefined) =>
      [...(row?.querySelectorAll<HTMLElement>("td span, td a") ?? [])]
        .filter((node) => (node.textContent ?? "").trim() !== "" && node.children.length === 0)
        .map((node) => getComputedStyle(node).color)
        .filter(
          (color) => Number(/oklch\([\d.]+ ([\d.]+)/u.exec(color)?.[1] ?? 0) < NEUTRAL_CHROMA,
        );
    const secondary = getComputedStyle(rows[1]?.querySelector("td") ?? document.body).color;
    const muted = texts(rows[1]);
    expect(muted.length).toBeGreaterThan(1);
    const lightness = (color: string) => Number(/oklch\(([\d.]+)/u.exec(color)?.[1] ?? Number.NaN);
    expect(muted.every((color) => lightness(color) >= lightness(secondary))).toBe(true);
    expect(texts(rows[0]).some((color) => lightness(color) < lightness(secondary))).toBe(true);
  });

  it("should_tone_the_rows_a_rule_matches", async () => {
    await renderShell("/orders", {
      admin: admin(),
      lists: {
        orders: {
          rowTones: [{ when: { field: "status", op: "eq", value: "pending" }, tone: "warning" }],
        },
      },
    });

    await expect
      .poll(() => document.querySelectorAll('tr[data-slot="row"]').length)
      .toBeGreaterThan(1);
    const tones = [...document.querySelectorAll<HTMLElement>('tr[data-slot="row"]')].map(
      (row) => row.dataset["tone"],
    );
    expect(tones.slice(0, 2)).toEqual([undefined, "warning"]);
  });

  it("should_tint_the_background_of_rows_a_fill_tone_matches", async () => {
    await renderShell("/orders", {
      admin: admin(),
      lists: {
        orders: {
          rowTones: [
            { when: { field: "status", op: "eq", value: "pending" }, tone: "danger", fill: true },
          ],
        },
      },
    });

    await expect
      .poll(() => document.querySelectorAll('tr[data-slot="row"]').length)
      .toBeGreaterThan(1);
    const rows = document.querySelectorAll<HTMLElement>('tr[data-slot="row"]');
    const tint = (index: number) =>
      getComputedStyle(rows[index]?.querySelector("td") ?? document.body).getPropertyValue(
        "--row-tint",
      );
    const color = (index: number) =>
      getComputedStyle(rows[index]?.querySelector("td") ?? document.body).color;
    expect(tint(1)).not.toBe(tint(0));
    expect(color(1)).toBe(color(0));
  });

  it("should_draw_an_accent_bar_on_the_rows_an_accent_tone_matches", async () => {
    await renderShell("/orders", {
      admin: admin(),
      lists: {
        orders: {
          rowTones: [{ when: { field: "status", op: "eq", value: "pending" }, tone: "accent" }],
        },
      },
    });

    await expect
      .poll(() => document.querySelectorAll('tr[data-slot="row"]').length)
      .toBeGreaterThan(1);
    const bar = (index: number) =>
      getComputedStyle(
        document.querySelectorAll('tr[data-slot="row"]')[index]?.querySelector("td") ??
          document.body,
      ).getPropertyValue("--row-accent");
    expect([bar(0), bar(1)]).toEqual(["0px", "2px"]);
  });
});
