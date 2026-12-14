import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkerScript } from "../bundle.ts";
import { runVisualLint } from "../run.ts";

const SIGN_IN_SCREEN =
  '<!doctype html><html lang="en" data-app-ready="true"><body><main><h1>Sign in</h1><form><input aria-label="Email"><button>Sign in</button></form></main></body></html>';

const NAV =
  '<div data-slot="sidebar" data-state="expanded"><nav><ul><li><a href="/items">Items</a></li><li><a href="/notes">Notes</a></li></ul></nav></div>';
const LIST = `<!doctype html><html lang="en" data-app-ready="true"><head><title>Items</title></head><body>${NAV}<main><nav aria-label="Breadcrumb">Items</nav><h1>Items</h1><script>fetch("/api/items?status=open&status=done")</script></main></body></html>`;

const FACTS = `<!doctype html><html lang="en" data-app-ready="true"><head><title>Facts</title></head><body>${NAV}<main><nav aria-label="Breadcrumb">Facts</nav><h1>Facts</h1><table><thead><tr><th>Label</th><th>Value</th></tr></thead><tbody><tr><td>Cars</td><td>12</td></tr></tbody></table><ul><li data-slot="stacked-row">Cars</li></ul></main></body></html>`;

let browser: Browser;
let server: Server;
let baseUrl: string;
let site: Server;
let siteUrl: string;

async function listen(created: Server): Promise<string> {
  await new Promise<void>((resolve) => created.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${String((created.address() as AddressInfo).port)}`;
}

beforeAll(async () => {
  browser = await chromium.launch();
  server = createServer((_request, response) => {
    response.setHeader("content-type", "text/html");
    response.end(SIGN_IN_SCREEN);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  site = createServer((request, response) => {
    if (request.url?.startsWith("/api/") === true) {
      response.statusCode = 400;
      response.setHeader("content-type", "application/json");
      response.end("{}");
      return;
    }
    response.setHeader("content-type", "text/html");
    response.end(request.url === "/facts" || request.url === "/admin/report" ? FACTS : LIST);
  });
  siteUrl = await listen(site);
});

afterAll(async () => {
  await browser.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await new Promise<void>((resolve) => site.close(() => resolve()));
});

describe("runVisualLint", () => {
  it("should_fail_when_it_finds_no_pages_to_check", async () => {
    const run = runVisualLint({
      browser,
      baseUrl,
      script: await checkerScript(),
      viewports: "1280x800",
      schemes: "light",
      sidebars: "expanded",
      concurrency: 1,
      crops: 0,
      axe: "off",
    });

    await expect(run).rejects.toThrow(/no pages to check/i);
  });

  it("should_report_api_errors_and_child_menu_entries_when_the_crawl_meets_them", async () => {
    const { report } = await runVisualLint({
      browser,
      baseUrl: siteUrl,
      script: await checkerScript(),
      viewports: "1280x800",
      schemes: "light",
      sidebars: "expanded",
      concurrency: 1,
      crops: 0,
      axe: "off",
      only: ["http.client-error", "nav.child-in-menu"],
      resources: [
        { name: "items", role: "entity", list: true },
        { name: "notes", role: "child", list: true, parent: "items" },
      ],
    });

    expect(report.violations.map((item) => `${item.rule}: ${item.message}`)).toEqual(
      expect.arrayContaining([
        "http.client-error: GET /api/items?status=open&status=done answered 400",
        'nav.child-in-menu: "notes" belongs inside "items" but is a menu entry',
      ]),
    );
  }, 120_000);

  it("should_report_a_dropped_value_column_when_the_run_checks_given_routes", async () => {
    const { report } = await runVisualLint({
      browser,
      baseUrl: siteUrl,
      script: await checkerScript(),
      routes: ["/facts"],
      viewports: "1280x800,390x844",
      schemes: "light",
      sidebars: "expanded",
      concurrency: 1,
      crops: 0,
      axe: "off",
      only: ["table.value-dropped"],
    });

    expect(report.violations.map((item) => item.rule)).toEqual(["table.value-dropped"]);
  }, 120_000);

  it("should_check_a_given_route_under_the_base_path_of_the_admin", async () => {
    const { report } = await runVisualLint({
      browser,
      baseUrl: `${siteUrl}/admin`,
      script: await checkerScript(),
      routes: ["/report"],
      viewports: "1280x800,390x844",
      schemes: "light",
      sidebars: "expanded",
      concurrency: 1,
      crops: 0,
      axe: "off",
      only: ["table.value-dropped"],
    });

    expect(report.violations.map((item) => item.rule)).toEqual(["table.value-dropped"]);
  }, 120_000);
});
