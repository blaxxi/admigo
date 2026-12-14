import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXTRA_VIEWS, recordViews } from "../crawl.ts";
import { DEFAULT_SELECTORS } from "../shared.ts";

const ORIGIN = "http://admin.test";
const RECORD = "/accounts/7";
const UNSAFE = "/unsafe";

let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

function tab(label: string, search: string): string {
  return `<button role="tab" onclick="history.replaceState(null, '', '${RECORD}${search}')">${label}</button>`;
}

function row(id: string): string {
  return `<tr data-row-id="${id}" data-openable onclick="location.href='${RECORD}/notes/${id}'"><td>${id}</td></tr>`;
}

function opener(label: string): string {
  return `<button data-slot="button" aria-haspopup="dialog" onclick="document.body.insertAdjacentHTML('beforeend', '<div role=dialog>${label}?</div>')">${label}</button>`;
}

const RECORD_PAGE = [
  "<main>",
  `<div data-slot="tabs-list">${tab("Details", "")}${tab("Access", "?tab=access")}${tab("Keys", "?tab=keys")}</div>`,
  opener("Suspend"),
  opener("Rename"),
  `<button data-slot="button" onclick="location.href='${UNSAFE}'">Run now</button>`,
  `<section data-slot="related-list"><table>${row("n1")}${row("n2")}${row("n3")}</table></section>`,
  "</main>",
].join("");

const TWO_LISTS = [
  "<main>",
  `<section data-slot="related-list"><table>${row("r1")}${row("r2")}</table></section>`,
  `<section data-slot="related-list"><table>${row("m1")}${row("m2")}</table></section>`,
  "</main>",
].join("");

async function viewsOf(cap?: number, record = RECORD_PAGE) {
  const page = await browser.newPage();
  const visited: string[] = [];
  try {
    await page.route(`${ORIGIN}/**`, (route) => {
      const { pathname } = new URL(route.request().url());
      visited.push(pathname);
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html data-app-ready="true"><body>${pathname === RECORD ? record : "<main>Note</main>"}</body></html>`,
      });
    });
    const views = await recordViews(page, new URL(ORIGIN), RECORD, DEFAULT_SELECTORS, cap);
    return { views, visited };
  } finally {
    await page.close();
  }
}

describe("recordViews", () => {
  it("should_open_every_tab_a_sample_of_related_rows_and_the_dialogs_of_a_record", async () => {
    const { views, visited } = await viewsOf();

    expect(views).toEqual([
      { path: `${RECORD}?tab=access` },
      { path: `${RECORD}?tab=keys` },
      { path: `${RECORD}/notes/n1` },
      { path: `${RECORD}/notes/n2` },
      { path: RECORD, state: "dialog", trigger: 0 },
      { path: RECORD, state: "dialog", trigger: 1 },
    ]);
    expect(visited).not.toContain(UNSAFE);
  }, 60_000);

  it("should_open_a_row_of_every_related_list_when_a_record_has_several", async () => {
    const { views } = await viewsOf(undefined, TWO_LISTS);

    expect(views).toEqual([{ path: `${RECORD}/notes/r1` }, { path: `${RECORD}/notes/m1` }]);
  }, 60_000);

  it("should_stop_at_the_cap_of_extra_views_per_record", async () => {
    const cap = 3;
    const { views } = await viewsOf(cap);

    expect(views).toHaveLength(cap);
    expect(EXTRA_VIEWS).toBeGreaterThan(cap);
  }, 60_000);
});
