import type { Page } from "playwright";
import type { Box, InspectContext, Proposal, Violation } from "./shared.ts";

export interface Probes {
  readonly transitions: boolean;
  readonly presses?: boolean;
  readonly tooltips: boolean;
  readonly menus: boolean;
  readonly axe: boolean;
  readonly rows?: boolean;
  readonly refetch?: boolean;
}

export const NO_PROBES: Probes = { transitions: false, tooltips: false, menus: false, axe: false };
export const ALL_PROBES: Probes = {
  transitions: true,
  presses: true,
  tooltips: true,
  menus: true,
  axe: true,
  rows: true,
  refetch: true,
};

export interface Finding extends Violation {
  readonly image?: Buffer;
}

export interface AuditOptions {
  readonly context: InspectContext;
  readonly probes: Probes;
  readonly script: string;
  readonly maxCrops: number;
  readonly hoverLimit?: number;
  readonly quietMs?: number;
}

export interface AuditResult {
  readonly findings: readonly Finding[];
  readonly proposals: readonly Proposal[];
}

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SERIOUS = new Set(["serious", "critical"]);
const FOCUS_GUARDS =
  "[data-base-ui-focus-guard], [data-floating-ui-focus-guard], [data-radix-focus-guard], [data-focus-guard]";
const MENU_RULES = [
  "content.config-setting",
  "content.dev-text",
  "popup.width",
  "popup.clip",
  "popup.option-count",
  "popup.header",
];
const PRESS_LIMIT = 12;
const ROW_LIMIT = 6;
const CROP_MARGIN = 8;
const QUIET_MS = 600;

function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("The visual lint script is not installed in the page.");
  return value;
}

async function install(page: Page, script: string): Promise<void> {
  const installed = await page.evaluate(() => window.__admigoVisualLint !== undefined);
  if (!installed) await page.addScriptTag({ content: script });
}

function wants(context: InspectContext, rule: string): boolean {
  return context.only === undefined || context.only.includes(rule);
}

function nextFrames(page: Page): Promise<void> {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

async function cropOf(page: Page, finding: Violation): Promise<Buffer | undefined> {
  const viewport = page.viewportSize();
  if (viewport === null) return undefined;
  let rect: Box | undefined = finding.rect;
  if (finding.mark !== undefined) {
    const mark = finding.mark;
    await page
      .locator(`[data-visual-lint-mark="${mark}"]`)
      .scrollIntoViewIfNeeded({ timeout: 1000 })
      .catch(() => undefined);
    rect = await page.evaluate((target) => window.__admigoVisualLint?.locate(target), mark);
  }
  if (rect === undefined) return undefined;
  const x = Math.max(0, rect.x - CROP_MARGIN);
  const y = Math.max(0, rect.y - CROP_MARGIN);
  const width = Math.min(viewport.width, rect.x + rect.width + CROP_MARGIN) - x;
  const height = Math.min(viewport.height, rect.y + rect.height + CROP_MARGIN) - y;
  if (width < 2 || height < 2) return undefined;
  return page
    .screenshot({ clip: { x, y, width, height }, animations: "disabled" })
    .catch(() => undefined);
}

interface Findings {
  readonly items: Finding[];
  readonly add: (violations: readonly Violation[]) => Promise<void>;
}

function findingsOf(page: Page, maxCrops: number): Findings {
  const items: Finding[] = [];
  let crops = 0;
  return {
    items,
    async add(violations) {
      for (const violation of violations) {
        const image = crops < maxCrops ? await cropOf(page, violation) : undefined;
        if (image !== undefined) crops += 1;
        items.push(image === undefined ? violation : { ...violation, image });
      }
    },
  };
}

async function probeMenus(page: Page, context: InspectContext, findings: Findings): Promise<void> {
  const only = MENU_RULES.filter((rule) => wants(context, rule));
  if (only.length === 0) return;
  const triggers = present(
    await page.evaluate((ctx) => window.__admigoVisualLint?.menuTriggers(ctx, 10), context),
  );
  const triggerSelector = `${context.selectors.menuTrigger}, ${context.selectors.popupTrigger}`;
  for (const trigger of triggers) {
    const hit = await page.evaluate(
      ([x, y, selector]) => document.elementFromPoint(x, y)?.closest(selector) !== null,
      [trigger.x, trigger.y, triggerSelector] as const,
    );
    if (!hit) continue;
    await page.mouse.click(trigger.x, trigger.y);
    await page.waitForTimeout(250);
    await page.evaluate(() => window.__admigoVisualLint?.settle());
    const result = present(
      await page.evaluate((ctx) => window.__admigoVisualLint?.inspect(ctx), {
        ...context,
        only,
        scope: `${context.selectors.menu}, ${context.selectors.popup}`,
      }),
    );
    await findings.add(
      result.violations.map((violation) => ({
        ...violation,
        detail: { ...violation.detail, menu: trigger.selector },
      })),
    );
    await page.keyboard.press("Escape");
    await layersClosed(page, `${context.selectors.menu}, ${context.selectors.popup}`);
  }
}

const LAYER_CLOSE_MS = 1500;
const TOOLTIP_WAIT_MS = 4000;
const TOOLTIPS = "[role=tooltip], [data-slot=tooltip-content]";

async function layersClosed(page: Page, selector: string): Promise<void> {
  await page
    .waitForFunction(
      (layers) =>
        [...document.querySelectorAll(layers)].every((layer) => {
          const box = layer.getBoundingClientRect();
          return box.width === 0 || box.height === 0;
        }),
      selector,
      { timeout: LAYER_CLOSE_MS },
    )
    .catch(() => undefined);
  await nextFrames(page);
}

async function probeTransitions(
  page: Page,
  context: InspectContext,
  findings: Findings,
  limit: number,
): Promise<void> {
  if (!wants(context, "transition.missing")) return;
  const viewport = page.viewportSize() ?? { width: 1, height: 1 };
  const targets = present(
    await page.evaluate(
      ([selector, max]) => window.__admigoVisualLint?.hoverTargets(selector, max),
      [context.selectors.hoverTarget, limit] as const,
    ),
  );
  const violations: Violation[] = [];
  for (const target of targets) {
    await page.mouse.move(viewport.width - 1, viewport.height - 1);
    await nextFrames(page);
    await page.evaluate((index) => window.__admigoVisualLint?.captureState(index), target.index);
    await page.mouse.move(target.x, target.y);
    await nextFrames(page);
    const violation = await page.evaluate(
      (index) => window.__admigoVisualLint?.hoverViolation(index),
      target.index,
    );
    if (violation !== undefined) violations.push(violation);
  }
  await page.mouse.move(viewport.width - 1, viewport.height - 1);
  await findings.add(violations);
}

async function probePresses(
  page: Page,
  context: InspectContext,
  findings: Findings,
): Promise<void> {
  if (!wants(context, "transition.press")) return;
  const viewport = page.viewportSize() ?? { width: 1, height: 1 };
  const targets = present(
    await page.evaluate(
      ([selector, max]) => window.__admigoVisualLint?.pressTargets(selector, max),
      [context.selectors.pressTarget, PRESS_LIMIT] as const,
    ),
  );
  const states: Record<number, string> = {};
  for (const target of targets) {
    await page.mouse.move(target.x, target.y);
    await page.mouse.down();
    await page.waitForTimeout(120);
    states[target.index] = present(
      await page.evaluate((index) => window.__admigoVisualLint?.pressState(index), target.index),
    );
    await page.mouse.move(viewport.width - 1, viewport.height - 1);
    await page.mouse.up();
    await page.keyboard.press("Escape");
    await nextFrames(page);
  }
  await findings.add(
    present(
      await page.evaluate((pressed) => window.__admigoVisualLint?.pressViolations(pressed), states),
    ),
  );
}

async function probeRows(page: Page, context: InspectContext, findings: Findings): Promise<void> {
  if (!wants(context, "table.row-actions")) return;
  const viewport = page.viewportSize() ?? { width: 1, height: 1 };
  const targets = present(
    await page.evaluate(([ctx, max]) => window.__admigoVisualLint?.rowTargets(ctx, max), [
      context,
      ROW_LIMIT,
    ] as const),
  );
  const violations: Violation[] = [];
  for (const target of targets) {
    await page.mouse.move(target.x, target.y);
    await page.waitForTimeout(120);
    await page.evaluate(() => window.__admigoVisualLint?.settle());
    const violation = await page.evaluate(
      ([ctx, index]) => window.__admigoVisualLint?.rowActionsViolation(ctx, index),
      [context, target.index] as const,
    );
    if (violation !== undefined) violations.push(violation);
  }
  await page.mouse.move(viewport.width - 1, viewport.height - 1);
  await findings.add(violations);
}

const STALE_AFTER_MS = 600_000;
const REFETCH_SETTLE_MS = 1500;
const INPUT_QUIET_MS = 600;

async function probeRefetch(
  page: Page,
  context: InspectContext,
  findings: Findings,
): Promise<void> {
  if (!wants(context, "layout.refetch-shift")) return;
  await page.waitForTimeout(INPUT_QUIET_MS);
  await page.evaluate((ahead) => {
    const shifts: { value: number; selector: string }[] = [];
    Reflect.set(window, "__admigoShifts", shifts);
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const value: unknown = Reflect.get(entry, "value");
        const recent: unknown = Reflect.get(entry, "hadRecentInput");
        const sources: unknown = Reflect.get(entry, "sources");
        const node: unknown =
          Array.isArray(sources) && sources.length > 0 ? Reflect.get(sources[0], "node") : null;
        if (typeof value !== "number" || recent === true) continue;
        shifts.push({
          value,
          selector: node instanceof Element ? node.tagName.toLowerCase() : "document",
        });
      }
    }).observe({ type: "layout-shift", buffered: false });
    const now = Date.now.bind(Date);
    Date.now = () => now() + ahead;
    window.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  }, STALE_AFTER_MS);
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => undefined);
  await page.waitForTimeout(REFETCH_SETTLE_MS);
  const shifts = await page.evaluate(() => {
    const found: unknown = Reflect.get(window, "__admigoShifts");
    return Array.isArray(found) ? found.map((item) => JSON.stringify(item)) : [];
  });
  await findings.add(
    shifts.map((text): Violation => {
      const shift: unknown = JSON.parse(text);
      const value: unknown =
        typeof shift === "object" && shift !== null ? Reflect.get(shift, "value") : 0;
      const selector: unknown =
        typeof shift === "object" && shift !== null ? Reflect.get(shift, "selector") : "document";
      return {
        rule: "layout.refetch-shift",
        message: `A background refetch moved the layout (shift ${String(value)})`,
        selector: String(selector),
        rect: { x: 0, y: 0, width: 0, height: 0 },
      };
    }),
  );
}

async function probeTooltips(
  page: Page,
  context: InspectContext,
  findings: Findings,
): Promise<void> {
  if (context.sidebar !== "collapsed" || !wants(context, "sidebar.rail-tooltip")) return;
  const targets = present(
    await page.evaluate((ctx) => window.__admigoVisualLint?.railTargets(ctx), context),
  );
  const violations: Violation[] = [];
  for (const target of targets) {
    await page.mouse.move(target.x, target.y);
    const shown = await page
      .waitForFunction(
        (selector) => window.__admigoVisualLint?.tooltipShown(selector) === true,
        context.selectors.tooltip,
        { timeout: TOOLTIP_WAIT_MS },
      )
      .then(() => true)
      .catch(() => false);
    if (!shown)
      violations.push({
        rule: "sidebar.rail-tooltip",
        message: `No tooltip appears for ${target.selector}`,
        selector: target.selector,
        rect: { x: target.x - 16, y: target.y - 16, width: 32, height: 32 },
      });
  }
  await findings.add(violations);
}

const MODAL_BACKDROP = "[data-base-ui-inert]";
const TARGET_RULES = ["target-size"];

type AxeResults = Awaited<
  ReturnType<InstanceType<typeof import("@axe-core/playwright").AxeBuilder>["analyze"]>
>;

async function mergedResults(
  rest: InstanceType<typeof import("@axe-core/playwright").AxeBuilder>,
  page: Page,
  popup: string,
): Promise<AxeResults> {
  const { AxeBuilder } = await import("@axe-core/playwright");
  const others = await rest.analyze();
  const open = await page.evaluate((selector) => document.querySelector(selector) !== null, popup);
  if (!open) return others;
  const layer = await new AxeBuilder({ page })
    .include(popup)
    .exclude(FOCUS_GUARDS)
    .withRules(TARGET_RULES)
    .analyze();
  return { ...others, violations: [...others.violations, ...layer.violations] };
}

async function probeAxe(page: Page, context: InspectContext, findings: Findings): Promise<void> {
  if (!wants(context, "a11y.axe")) return;
  const viewport = page.viewportSize() ?? { width: 1, height: 1 };
  await page.mouse.move(viewport.width - 1, viewport.height - 1);
  await layersClosed(page, TOOLTIPS);
  await page.evaluate(() => window.__admigoVisualLint?.settle());
  const { AxeBuilder } = await import("@axe-core/playwright");
  const modal = await page.evaluate(
    (inert) => document.querySelector(inert) !== null,
    MODAL_BACKDROP,
  );
  const builder = new AxeBuilder({ page }).withTags(WCAG).exclude(FOCUS_GUARDS);
  const results = modal
    ? await mergedResults(builder.disableRules(TARGET_RULES), page, context.selectors.popup)
    : await builder.analyze();
  const violations: Violation[] = [];
  for (const result of results.violations) {
    if (!SERIOUS.has(result.impact ?? "")) continue;
    for (const node of result.nodes) {
      const selector = node.target.map(String).join(" ");
      const rect = await page
        .locator(selector)
        .first()
        .boundingBox({ timeout: 500 })
        .catch(() => null);
      violations.push({
        rule: "a11y.axe",
        message: `${result.id}: ${result.help}`,
        selector,
        rect: rect ?? { x: 0, y: 0, width: 0, height: 0 },
        detail: {
          impact: result.impact ?? "",
          help: result.helpUrl,
          ...(node.failureSummary === undefined ? {} : { summary: node.failureSummary }),
        },
      });
    }
  }
  await findings.add(violations);
}

export async function auditPage(page: Page, options: AuditOptions): Promise<AuditResult> {
  const { context, probes } = options;
  await install(page, options.script);
  await page.evaluate(
    (quiet) => window.__admigoVisualLint?.settle(quiet),
    options.quietMs ?? QUIET_MS,
  );
  const findings = findingsOf(page, options.maxCrops);
  const result = present(
    await page.evaluate((ctx) => window.__admigoVisualLint?.inspect(ctx), context),
  );
  await findings.add(result.violations);
  if (probes.menus) await probeMenus(page, context, findings);
  if (probes.transitions) await probeTransitions(page, context, findings, options.hoverLimit ?? 60);
  if (probes.presses === true) await probePresses(page, context, findings);
  if (probes.rows === true) await probeRows(page, context, findings);
  if (probes.tooltips) await probeTooltips(page, context, findings);
  if (probes.axe) await probeAxe(page, context, findings);
  if (probes.refetch === true) await probeRefetch(page, context, findings);
  return { findings: findings.items, proposals: result.proposals };
}
