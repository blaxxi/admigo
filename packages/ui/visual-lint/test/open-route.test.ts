import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openRoute } from "../crawl.ts";
import { DEFAULT_SELECTORS } from "../shared.ts";

const BUSY_AFTER_TOGGLE_MS = 1500;

const SHELL = `<!doctype html><html lang="en" data-app-ready="true"><body>
<aside data-slot="sidebar" data-state="expanded"><button data-slot="sidebar-trigger" id="toggle">Toggle</button></aside>
<section id="map" role="region" aria-label="Map" aria-busy="false"></section>
<script>
document.getElementById("toggle").addEventListener("click", () => {
  document.querySelector("[data-slot=sidebar]").setAttribute("data-state", "collapsed");
  const map = document.getElementById("map");
  map.setAttribute("aria-busy", "true");
  setTimeout(() => map.setAttribute("aria-busy", "false"), ${String(BUSY_AFTER_TOGGLE_MS)});
});
</script></body></html>`;

let browser: Browser;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  browser = await chromium.launch();
  server = createServer((_request, response) => {
    response.setHeader("content-type", "text/html");
    response.end(SHELL);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`;
});

afterAll(async () => {
  await browser.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("openRoute", () => {
  it("should_wait_for_the_app_to_settle_after_collapsing_the_sidebar", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const combo = {
      viewport: { width: 1280, height: 800 },
      viewportLabel: "1280x800",
      scheme: "light",
      sidebar: "collapsed",
      label: "1280x800 · light · sidebar collapsed",
    } as const;

    await openRoute(page, baseUrl, combo, DEFAULT_SELECTORS);

    expect(await page.getAttribute("#map", "aria-busy")).toBe("false");
    await page.close();
  });
});
