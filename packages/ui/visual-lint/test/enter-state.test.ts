import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { enterState } from "../crawl.ts";
import type { RouteTarget } from "../crawl.ts";
import { DEFAULT_SELECTORS } from "../shared.ts";

const SUBMITTED: RouteTarget = { path: "/orders/new", kind: "other", state: "submitted" };

let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

function form(submit: string): string {
  return `<!doctype html><html data-app-ready="true"><body><form onsubmit="event.preventDefault(); document.body.dataset.sent = 'true'"><input name="title" />${submit}</form></body></html>`;
}

describe("enterState", () => {
  it("should_skip_the_submitted_state_when_the_submit_button_is_disabled", async () => {
    const tab = await browser.newPage();
    await tab.setContent(form(`<button type="submit" disabled>Create</button>`));

    await expect(enterState(tab, SUBMITTED, DEFAULT_SELECTORS)).resolves.toBe(false);

    await tab.close();
  });

  it("should_skip_the_submitted_state_when_the_submit_button_is_aria_disabled", async () => {
    const tab = await browser.newPage();
    await tab.setContent(form(`<button type="submit" aria-disabled="true">Create</button>`));

    await expect(enterState(tab, SUBMITTED, DEFAULT_SELECTORS)).resolves.toBe(false);

    await tab.close();
  });

  it("should_submit_the_form_when_the_submit_button_is_enabled", async () => {
    const tab = await browser.newPage();
    await tab.setContent(form(`<button type="submit">Create</button>`));

    await expect(enterState(tab, SUBMITTED, DEFAULT_SELECTORS)).resolves.toBe(true);

    expect(await tab.getAttribute("body", "data-sent")).toBe("true");
    await tab.close();
  });

  it("should_open_the_chosen_dialog_trigger_when_the_route_names_a_dialog", async () => {
    const tab = await browser.newPage();
    await tab.setContent(
      `<!doctype html><html data-app-ready="true"><body><main><button aria-haspopup="dialog" onclick="document.body.dataset.opened = 'first'">First</button><button aria-haspopup="dialog" onclick="document.body.insertAdjacentHTML('beforeend', '<div role=dialog>Second</div>')">Second</button></main></body></html>`,
    );

    const route: RouteTarget = { path: "/accounts/7", kind: "record", state: "dialog", trigger: 1 };
    await expect(enterState(tab, route, DEFAULT_SELECTORS)).resolves.toBe(true);

    expect(await tab.getAttribute("body", "data-opened")).toBeNull();
    await tab.close();
  });
});
