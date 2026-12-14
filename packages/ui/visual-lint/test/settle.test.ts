import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditPage, NO_PROBES } from "../audit.ts";
import { createContext } from "../shared.ts";
import { checkerScript } from "../bundle.ts";

const RELAYOUT_MS = 350;

let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

function relayingOutList(delay: number): string {
  const toolbar =
    '<div data-slot="toolbar" style="display:flex;padding:0 16px;height:40px;align-items:center"><button>Filter</button></div>';
  const table =
    '<table style="border-collapse:collapse"><thead><tr><th id="first" style="padding:8px 8px 8px 22px;text-align:start">Name</th><th style="padding:8px">Email</th></tr></thead><tbody><tr><td style="padding:8px 8px 8px 22px">Ada</td><td style="padding:8px">ada@example.com</td></tr></tbody></table>';
  const script = `<script>setTimeout(() => { document.getElementById("first").style.paddingInlineStart = "16px"; document.querySelector("td").style.paddingInlineStart = "16px"; }, ${delay});</script>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>List</title></head><body style="margin:0"><main style="display:block;width:900px">${toolbar}<section style="padding:0">${table}</section></main>${script}</body></html>`;
}

describe("settling before an audit", () => {
  it("should_audit_the_settled_layout_when_the_app_lays_out_again_after_a_pause", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.setContent(relayingOutList(RELAYOUT_MS));

    const result = await auditPage(page, {
      context: createContext({ pageKind: "list", sidebar: "expanded", only: ["inset.align"] }),
      probes: NO_PROBES,
      script: await checkerScript(),
      maxCrops: 0,
    });

    expect(result.findings.map((finding) => finding.message)).toEqual([]);
    await page.close();
  });
});
