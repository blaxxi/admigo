import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { waitForApp } from "../crawl.ts";

const LATE_MS = 400;
const SHORT_TIMEOUT_MS = 300;

let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

function page(script: string): string {
  return `<!doctype html><html><body><div id="root"></div><script>${script}</script></body></html>`;
}

describe("waitForApp", () => {
  it("should_wait_until_the_app_marks_itself_ready", async () => {
    const tab = await browser.newPage();
    await tab.setContent(
      page(
        `setTimeout(() => { document.getElementById("root").textContent = "Orders"; document.documentElement.setAttribute("data-app-ready", "true"); }, ${LATE_MS});`,
      ),
    );

    await expect(waitForApp(tab)).resolves.toBe(true);

    expect(await tab.textContent("#root")).toBe("Orders");
    await tab.close();
  });

  it("should_wait_for_busy_regions_to_settle_after_the_app_is_ready", async () => {
    const tab = await browser.newPage();
    await tab.setContent(
      page(
        `document.documentElement.setAttribute("data-app-ready", "true"); document.getElementById("root").setAttribute("aria-busy", "true"); setTimeout(() => document.getElementById("root").removeAttribute("aria-busy"), ${LATE_MS});`,
      ),
    );

    await expect(waitForApp(tab)).resolves.toBe(true);

    expect(await tab.getAttribute("#root", "aria-busy")).toBeNull();
    await tab.close();
  });

  it("should_report_a_page_that_never_marks_itself_ready", async () => {
    const tab = await browser.newPage();
    await tab.setContent(page(""));

    await expect(waitForApp(tab, SHORT_TIMEOUT_MS)).resolves.toBe(false);
    await tab.close();
  });

  it("should_report_a_page_that_stays_busy_after_the_app_is_ready", async () => {
    const tab = await browser.newPage();
    await tab.setContent(
      page(
        `document.documentElement.setAttribute("data-app-ready", "true"); document.getElementById("root").setAttribute("aria-busy", "true");`,
      ),
    );

    await expect(waitForApp(tab, SHORT_TIMEOUT_MS)).resolves.toBe(false);
    await tab.close();
  });
});
