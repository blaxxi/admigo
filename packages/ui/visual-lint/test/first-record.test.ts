import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listRecords, recordLinks, richestRecord } from "../crawl.ts";
import { DEFAULT_SELECTORS } from "../shared.ts";
import type { RelatedShape } from "../site.ts";

let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

const ORIGIN = "http://admin.test";
function related(count: number): string {
  const rows = Array.from(
    { length: count },
    (_, index) => `<tr data-row-id="${String(index)}"><td>Row</td></tr>`,
  );
  return `<section data-slot="related-list"><table><tbody>${rows.join("")}</tbody></table></section>`;
}

function items(count: number): string {
  const rows = Array.from(
    { length: count },
    () => '<div role="row" data-slot="item-row">Item</div>',
  );
  return `<div data-slot="items-table" role="table">${rows.join("")}</div>`;
}

function catalog(on: number, off: number): string {
  const row = (state: string) =>
    `<div role="row" data-slot="catalog-row" data-state="${state}">Plan</div>`;
  return `<div data-slot="catalog-table" role="table">${[...Array.from({ length: on }, () => row("on")), ...Array.from({ length: off }, () => row("off"))].join("")}</div>`;
}

function tabs(record: string, names: readonly string[], selected: string): string {
  const tab = (name: string) =>
    `<button role="tab" aria-selected="${String(name === selected)}" onclick="location.href='${record}?tab=${name}'">${name}</button>`;
  return `<div data-slot="tabs-list" role="tablist">${names.map(tab).join("")}</div>`;
}

async function richest(
  pages: Readonly<Record<string, string>>,
  related?: RelatedShape[],
): Promise<string | undefined> {
  const tab = await browser.newPage();
  try {
    await tab.route(`${ORIGIN}/**`, (route) => {
      const url = new URL(route.request().url());
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html data-app-ready="true"><body>${pages[`${url.pathname}${url.search}`] ?? ""}</body></html>`,
      });
    });
    const records = [...new Set(Object.keys(pages).map((path) => path.split("?")[0] ?? path))];
    return await richestRecord(tab, new URL(ORIGIN), records, DEFAULT_SELECTORS, related);
  } finally {
    await tab.close();
  }
}

describe("recordLinks", () => {
  it("should_list_distinct_record_pages_of_the_list_in_order", async () => {
    const tab = await browser.newPage();
    try {
      await tab.route(`${ORIGIN}/**`, (route) =>
        route.fulfill({
          contentType: "text/html",
          body: '<a href="/products/4">Lamp</a><a href="/products/4/edit">Edit</a><a href="/products/new">New</a><a href="/products/6">Shade</a><a href="/products/4">Again</a>',
        }),
      );
      await tab.goto(`${ORIGIN}/products`);

      expect(await recordLinks(tab, "/products")).toEqual(["/products/4", "/products/6"]);
    } finally {
      await tab.close();
    }
  });
});

describe("richestRecord", () => {
  it("should_pick_the_record_with_the_most_related_rows", async () => {
    const found = await richest({
      "/clients/4": `<main><h1>Lamp</h1>${related(1)}</main>`,
      "/clients/6": `<main><h1>Shade</h1>${related(3)}</main>`,
      "/clients/8": `<main><h1>Base</h1>${related(2)}</main>`,
    });

    expect(found).toBe("/clients/6");
  });

  it("should_count_item_tables_and_only_the_catalog_rows_that_are_on", async () => {
    const found = await richest({
      "/clients/4": `<main>${catalog(0, 6)}${related(1)}</main>`,
      "/clients/6": `<main>${items(2)}</main>`,
    });

    expect(found).toBe("/clients/6");
  });

  it("should_count_rows_inside_record_tabs", async () => {
    const found = await richest({
      "/clients/4": `<main>${related(2)}</main>`,
      "/clients/6": `<main>${tabs("/clients/6", ["overview", "access"], "overview")}${related(1)}</main>`,
      "/clients/6?tab=access": `<main>${tabs("/clients/6", ["overview", "access"], "access")}${catalog(4, 2)}</main>`,
    });

    expect(found).toBe("/clients/6");
  });

  it("should_note_the_rows_each_related_list_shows_on_every_record", async () => {
    const list = (relation: string, kind: string, ids: readonly string[]) =>
      `<section data-slot="related-list" data-relation="${relation}" data-relation-kind="${kind}"><table><tbody>${ids.map((id) => `<tr data-row-id="${id}"><td>${id}</td></tr>`).join("")}</tbody></table></section>`;
    const noted: RelatedShape[] = [];

    await richest(
      {
        "/trips/1": `<main>${list("bookings", "hasMany", ["b1", "b2"])}${list("tags", "manyToMany", ["x"])}${list("parts", "hasMany", ["p"]).replace("data-relation-kind", "data-subtree data-relation-kind")}</main>`,
        "/trips/2": `<main>${list("bookings", "hasMany", ["b3"])}${related(2).replace("related-list", 'related-list" data-relation="people')}</main>`,
      },
      noted,
    );

    expect(noted).toEqual([
      { record: "/trips/1", relation: "bookings", rows: ["b1", "b2"] },
      { record: "/trips/2", relation: "bookings", rows: ["b3"] },
      { record: "/trips/2", relation: "people", rows: ["0", "1"] },
    ]);
  });

  it("should_open_a_folded_related_list_to_note_its_rows_without_counting_them", async () => {
    const folded = (ids: readonly string[]) =>
      `<section data-slot="related-list" data-relation="readings" data-relation-kind="hasMany" data-shape="audit"><button data-slot="collapsible-trigger" aria-expanded="false" onclick="const open=this.getAttribute('aria-expanded')==='true';this.setAttribute('aria-expanded',String(!open));this.nextElementSibling.innerHTML=open?'':'${ids.map((id) => `<div data-row-id=&quot;${id}&quot;>${id}</div>`).join("")}'">Readings</button><div></div></section>`;
    const noted: RelatedShape[] = [];

    const found = await richest(
      {
        "/chats/1": `<main>${related(2)}</main>`,
        "/chats/2": `<main>${related(1)}${folded(["r1", "r2", "r3"])}</main>`,
      },
      noted,
    );

    expect(noted).toEqual([{ record: "/chats/2", relation: "readings", rows: ["r1", "r2", "r3"] }]);
    expect(found).toBe("/chats/1");
  });

  it("should_find_nothing_when_no_record_shows_rows", async () => {
    const found = await richest({ "/clients/4": "<main><h1>Lamp</h1></main>" });

    expect(found).toBeUndefined();
  });
});

function row(id: string, target: string): string {
  return `<tr data-row-id='${id}' data-openable onclick="location.href='${target}'"><td>${id}</td></tr>`;
}

async function recordsOf(pages: Readonly<Record<string, string>>): Promise<string[]> {
  const tab = await browser.newPage();
  try {
    await tab.route(`${ORIGIN}/**`, (route) => {
      const url = new URL(route.request().url());
      const key = `${url.pathname}${url.search}`;
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html data-app-ready="true"><body>${pages[key] ?? ""}</body></html>`,
      });
    });
    return await listRecords(tab, new URL(ORIGIN), "/incidents", DEFAULT_SELECTORS);
  } finally {
    await tab.close();
  }
}

describe("listRecords", () => {
  it("should_take_record_links_of_the_list_when_the_page_has_them", async () => {
    const found = await recordsOf({ "/incidents": '<a href="/incidents/3">Outage</a>' });

    expect(found).toEqual(["/incidents/3"]);
  });

  it("should_open_rows_and_keep_the_records_of_the_list", async () => {
    const found = await recordsOf({
      "/incidents": `<table>${row("7", "/incidents/7")}${row("8", "/incidents/8")}</table>`,
    });

    expect(found).toEqual(["/incidents/7", "/incidents/8"]);
  });

  it("should_skip_rows_that_open_a_record_of_another_resource", async () => {
    const found = await recordsOf({
      "/incidents": `<table>${row('["a","2026-11-01"]', "/usage/a~2026-11-01")}</table>`,
    });

    expect(found).toEqual([]);
  });

  it("should_skip_rows_of_another_resource_in_a_side_panel", async () => {
    const found = await recordsOf({
      "/incidents": `<main><article><aside><table>${row("stop-1", "/incidents/stop-1")}</table></aside></article></main>`,
    });

    expect(found).toEqual([]);
  });

  it("should_open_rows_of_the_table_view_when_the_default_view_has_none", async () => {
    const found = await recordsOf({
      "/incidents": "<article><button>Open Outage</button></article>",
      "/incidents?view=table": `<table>${row("6", "/incidents/6")}</table>`,
    });

    expect(found).toEqual(["/incidents/6"]);
  });
});
