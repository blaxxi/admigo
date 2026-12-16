import type { Browser } from "playwright";
import { auditPage, NO_PROBES } from "../audit.ts";
import { checkerScript } from "../bundle.ts";
import type { Probes } from "../audit.ts";
import { createContext } from "../shared.ts";
import type { RuleId } from "../shared.ts";
import type { FixtureView } from "./fixtures.ts";

const DEFAULT_VIEW = { width: 1280, height: 800, scheme: "light", pageKind: "other" } as const;

export async function lintRules(
  browser: Browser,
  html: string,
  rule: RuleId,
  view: FixtureView = {},
  probes: Probes = NO_PROBES,
): Promise<readonly string[]> {
  const result = await lintPage(browser, html, rule, view, probes);
  return result.findings.map((finding) => finding.rule);
}

export async function lintProposals(
  browser: Browser,
  html: string,
  rule: RuleId,
): Promise<readonly string[]> {
  const result = await lintPage(browser, html, rule, {}, NO_PROBES);
  return result.proposals.map((proposal) => proposal.selector);
}

async function lintPage(
  browser: Browser,
  html: string,
  rule: RuleId,
  view: FixtureView,
  probes: Probes,
) {
  const width = view.width ?? DEFAULT_VIEW.width;
  const height = view.height ?? DEFAULT_VIEW.height;
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: view.scheme ?? DEFAULT_VIEW.scheme,
    hasTouch: view.touch ?? false,
  });
  try {
    const page = await context.newPage();
    await page.setContent(html);
    const result = await auditPage(page, {
      context: createContext({
        pageKind: view.pageKind ?? DEFAULT_VIEW.pageKind,
        sidebar: view.sidebar ?? (width < 1024 ? "offcanvas" : "expanded"),
        only: [rule],
      }),
      probes,
      script: await checkerScript(),
      maxCrops: 0,
      quietMs: 0,
    });
    return result;
  } finally {
    await context.close();
  }
}
