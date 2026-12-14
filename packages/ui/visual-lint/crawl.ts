import type { Page } from "playwright";
import type { PageKind, Scheme, Selectors, SidebarState } from "./shared.ts";
import type { RelatedShape } from "./site.ts";

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

export interface Combo {
  readonly viewport: Viewport;
  readonly viewportLabel: string;
  readonly scheme: Scheme;
  readonly sidebar: SidebarState;
  readonly label: string;
}

export const ROUTE_STATES = ["facet", "submitted", "editing", "expired", "dialog"] as const;

export type RouteState = (typeof ROUTE_STATES)[number];

export interface RouteTarget {
  readonly path: string;
  readonly kind: PageKind;
  readonly state?: RouteState;
  readonly trigger?: number;
}

const REAUTH_DIALOG = "[data-slot=reauth-dialog]";
const EDIT_TIMEOUT_MS = 15_000;
const DIALOG = "[role=dialog], [role=alertdialog]";
const STATE_SCOPES: Partial<Record<RouteState, string>> = {
  expired: REAUTH_DIALOG,
  dialog: DIALOG,
};
const TRIGGER = /^dialog:(\d+)$/u;

export function stateScope(state: RouteState | undefined): string | undefined {
  return state === undefined ? undefined : STATE_SCOPES[state];
}

export function routeLabel(route: RouteTarget): string {
  if (route.state === undefined) return route.path;
  const trigger = route.trigger === undefined ? "" : ` ${String(route.trigger)}`;
  return `${route.path} (${route.state}${trigger})`;
}

export function parseRoute(text: string, lists: readonly string[]): RouteTarget {
  const [path = text, state] = text.split("@");
  const dialog = state === undefined ? null : TRIGGER.exec(state);
  if (dialog !== null)
    return { path, kind: kindOf(path, lists), state: "dialog", trigger: Number(dialog[1]) };
  const known = ROUTE_STATES.find((candidate) => candidate === state && candidate !== "dialog");
  if (state !== undefined && known === undefined)
    throw new Error(`Route state "${state}" is unknown, expected ${ROUTE_STATES.join(", ")}.`);
  return { path, kind: kindOf(path, lists), ...(known === undefined ? {} : { state: known }) };
}

export const DEFAULT_VIEWPORTS = "1920x1080,1440x900,1366x768,1280x800,1190x800,1100x800,390x844";

const OFFCANVAS_BELOW = 1024;
const BOARD_SEARCH = "board=";
const MENU_TRIGGER = [
  '[data-slot="top-bar"] [aria-haspopup]',
  '[data-slot="top-bar"] [aria-expanded]',
  '[data-slot="rail-section"][aria-pressed="false"]',
].join(", ");
const MENU_CONTENT = '[data-slot="navigation-menu-content"]';
const SETTLE_MS = 400;
const RELATED_CANDIDATES = 4;
const RECORD_TABS = 6;
export const EXTRA_VIEWS = 8;
const DIALOG_TIMEOUT_MS = 10_000;
const RELATED_ROWS = 2;
const RELATED_LISTS = 4;
const FOLDED = '[data-shape="audit"]';
const FOLD_TRIGGER = '[data-slot="collapsible-trigger"]';
const DIALOGS = 3;
const VIEW_PARAM = "view";
const TABLE_VIEW = "table";

export function parseViewports(text: string): Viewport[] {
  return text
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => {
      const match = /^(\d+)x(\d+)$/u.exec(part);
      if (match === null) throw new Error(`Viewport "${part}" is not WIDTHxHEIGHT.`);
      return { width: Number(match[1]), height: Number(match[2]) };
    });
}

export function combosOf(
  viewports: readonly Viewport[],
  schemes: readonly Scheme[],
  sidebars: readonly SidebarState[],
): Combo[] {
  return viewports.flatMap((viewport) => {
    const viewportLabel = `${viewport.width}x${viewport.height}`;
    const states: readonly SidebarState[] =
      viewport.width < OFFCANVAS_BELOW
        ? ["offcanvas"]
        : sidebars.filter((state) => state !== "offcanvas");
    return schemes.flatMap((scheme) =>
      states.map((sidebar) => ({
        viewport,
        viewportLabel,
        scheme,
        sidebar,
        label: `${viewportLabel} ${scheme} ${sidebar}`,
      })),
    );
  });
}

const SIGN_IN = "/sign-in";

export function kindOf(path: string, lists: readonly string[]): PageKind {
  const pathname = path.split("?")[0] ?? path;
  if (pathname === "/") return "dashboard";
  if (pathname === SIGN_IN || pathname.startsWith(`${SIGN_IN}/`)) return "auth";
  if (lists.includes(pathname)) return "list";
  if (lists.some((list) => pathname.startsWith(`${list}/`))) return "record";
  return "other";
}

const PENDING = '[data-slot="session-checking"], [aria-busy="true"]';
const APP_READY = "data-app-ready";
const READY_TIMEOUT_MS = 15_000;
const IDLE_TIMEOUT_MS = 5000;

export async function waitForApp(page: Page, timeout = READY_TIMEOUT_MS): Promise<boolean> {
  return page
    .waitForFunction(
      ([pending, marker]) =>
        document.documentElement.getAttribute(marker) === "true" &&
        document.querySelector(pending) === null,
      [PENDING, APP_READY] as const,
      { timeout },
    )
    .then(
      () => true,
      () => false,
    );
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: IDLE_TIMEOUT_MS }).catch(() => undefined);
  if (!(await waitForApp(page)))
    throw new Error(`The page was still loading after ${READY_TIMEOUT_MS / 1000} s.`);
  for (let round = 0, url = page.url(); round < 10; round += 1) {
    await page.waitForTimeout(SETTLE_MS);
    if (page.url() === url) return;
    url = page.url();
    await page.waitForLoadState("networkidle", { timeout: IDLE_TIMEOUT_MS }).catch(() => undefined);
  }
}

function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

async function pageLinks(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("a[href]")]
      .map((anchor) => new URL(anchor.getAttribute("href") ?? "", location.href))
      .filter((url) => url.origin === location.origin)
      .map((url) => `${url.pathname}${url.search}`),
  );
}

export async function recordLinks(page: Page, list: string): Promise<string[]> {
  return page.evaluate((path) => {
    const links = [...document.querySelectorAll("a[href]")]
      .map((anchor) => new URL(anchor.getAttribute("href") ?? "", location.href))
      .filter(
        (url) =>
          url.origin === location.origin &&
          url.pathname.startsWith(`${path}/`) &&
          !url.pathname.slice(path.length + 1).includes("/") &&
          !url.pathname.endsWith("/new"),
      )
      .map((url) => url.pathname);
    return [...new Set(links)];
  }, list);
}

async function openedRecords(
  page: Page,
  url: URL,
  list: string,
  selectors: Selectors,
): Promise<string[]> {
  const opened: string[] = [];
  for (let index = 0; index < RELATED_CANDIDATES; index += 1) {
    await page.goto(url.href);
    await settle(page);
    const own = page.locator(`${selectors.recordLink}:not(aside *)`);
    if (index >= (await own.count())) break;
    await own.nth(index).click();
    await settle(page);
    const { pathname } = new URL(page.url());
    if (pathname.startsWith(`${list}/`) && !opened.includes(pathname)) opened.push(pathname);
  }
  return opened;
}

export async function listRecords(
  page: Page,
  base: URL,
  list: string,
  selectors: Selectors,
): Promise<string[]> {
  const url = new URL(list, base);
  await page.goto(url.href);
  await settle(page);
  const linked = await recordLinks(page, list);
  if (linked.length > 0) return linked.slice(0, RELATED_CANDIDATES);
  const rows = await openedRecords(page, url, list, selectors);
  if (rows.length > 0) return rows;
  const table = new URL(url);
  table.searchParams.set(VIEW_PARAM, TABLE_VIEW);
  return openedRecords(page, table, list, selectors);
}

async function shownRows(page: Page, selectors: Selectors): Promise<number> {
  return page.locator(selectors.collectionRow).filter({ visible: true }).count();
}

async function relatedShapes(
  page: Page,
  record: string,
  selectors: Selectors,
): Promise<RelatedShape[]> {
  return page.evaluate(
    ({ list, path }) =>
      [...document.querySelectorAll(list)].flatMap((section) => {
        const relation = section.getAttribute("data-relation");
        if (
          relation === null ||
          section.getAttribute("data-relation-kind") === "manyToMany" ||
          section.hasAttribute("data-subtree")
        )
          return [];
        const rows = [...section.querySelectorAll("[data-row-id]")].map(
          (row) => row.getAttribute("data-row-id") ?? "",
        );
        return rows.length === 0 ? [] : [{ record: path, relation, rows }];
      }),
    { list: selectors.relatedList, path: record },
  );
}

async function toggleFolds(page: Page, selectors: Selectors, expanded: boolean): Promise<number> {
  const folds = page.locator(
    `${selectors.relatedList}${FOLDED} ${FOLD_TRIGGER}[aria-expanded="${String(expanded)}"]`,
  );
  const count = Math.min(await folds.count(), RELATED_LISTS);
  for (let index = 0; index < count; index += 1) await folds.first().click();
  if (count > 0) await settle(page);
  return count;
}

async function noteRelated(
  page: Page,
  record: string,
  selectors: Selectors,
  related: RelatedShape[] | undefined,
): Promise<void> {
  if (related === undefined) return;
  const opened = await toggleFolds(page, selectors, false);
  for (const shape of await relatedShapes(page, record, selectors))
    if (!related.some((seen) => seen.record === record && seen.relation === shape.relation))
      related.push(shape);
  if (opened > 0) await toggleFolds(page, selectors, true);
}

async function recordRows(
  page: Page,
  url: URL,
  selectors: Selectors,
  related?: RelatedShape[],
): Promise<number> {
  await page.goto(url.href);
  await settle(page);
  let rows = await shownRows(page, selectors);
  await noteRelated(page, url.pathname, selectors, related);
  const tabs = page.locator(selectors.recordTab).filter({ visible: true });
  const count = Math.min(await tabs.count(), RECORD_TABS);
  for (let index = 0; index < count; index += 1) {
    const tab = tabs.nth(index);
    if ((await tab.getAttribute("aria-selected")) === "true") continue;
    await tab.click();
    await settle(page);
    rows += await shownRows(page, selectors);
    await noteRelated(page, url.pathname, selectors, related);
  }
  return rows;
}

export async function richestRecord(
  page: Page,
  base: URL,
  records: readonly string[],
  selectors: Selectors,
  related?: RelatedShape[],
): Promise<string | undefined> {
  let richest: { readonly record: string; readonly rows: number } | undefined;
  for (const record of records) {
    const rows = await recordRows(page, new URL(record, base), selectors, related);
    if (rows > (richest?.rows ?? 0)) richest = { record, rows };
  }
  return richest?.record;
}

type RecordView = Omit<RouteTarget, "kind">;

function here(page: Page): string {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
}

async function tabViews(page: Page, record: string, selectors: Selectors): Promise<RecordView[]> {
  const tabs = page.locator(selectors.recordTab).filter({ visible: true });
  const views: RecordView[] = [];
  for (let index = 0; index < (await tabs.count()); index += 1) {
    await tabs.nth(index).click();
    await settle(page);
    const path = here(page);
    if (path !== record && !views.some((view) => view.path === path)) views.push({ path });
  }
  return views;
}

async function relatedTargets(page: Page, selectors: Selectors): Promise<[number, number][]> {
  const lists = page.locator(selectors.relatedList);
  const count = Math.min(await lists.count(), RELATED_LISTS);
  const targets: [number, number][] = [];
  for (let list = 0; list < count; list += 1) {
    const rows = await lists.nth(list).locator(selectors.recordLink).count();
    const sampled = count === 1 ? Math.min(rows, RELATED_ROWS) : Math.min(rows, 1);
    for (let row = 0; row < sampled; row += 1) targets.push([list, row]);
  }
  return targets;
}

async function relatedViews(
  page: Page,
  url: URL,
  record: string,
  selectors: Selectors,
): Promise<RecordView[]> {
  const views: RecordView[] = [];
  await page.goto(url.href);
  await settle(page);
  for (const [list, row] of await relatedTargets(page, selectors)) {
    await page.goto(url.href);
    await settle(page);
    const rows = page.locator(selectors.relatedList).nth(list).locator(selectors.recordLink);
    if (row >= (await rows.count())) continue;
    await rows.nth(row).click();
    await settle(page);
    const path = here(page);
    if (path !== record && !views.some((view) => view.path === path)) views.push({ path });
  }
  return views;
}

async function dialogViews(
  page: Page,
  url: URL,
  record: string,
  selectors: Selectors,
): Promise<RecordView[]> {
  const views: RecordView[] = [];
  for (let trigger = 0; trigger < DIALOGS; trigger += 1) {
    await page.goto(url.href);
    await settle(page);
    const triggers = page.locator(selectors.dialogTrigger).filter({ visible: true });
    if (trigger >= (await triggers.count())) break;
    await triggers.nth(trigger).click();
    const opened = await page
      .locator(selectors.dialog)
      .first()
      .waitFor({ state: "visible", timeout: DIALOG_TIMEOUT_MS })
      .then(
        () => true,
        () => false,
      );
    if (opened) views.push({ path: record, state: "dialog", trigger });
    await page.keyboard.press("Escape");
  }
  return views;
}

export async function recordViews(
  page: Page,
  base: URL,
  record: string,
  selectors: Selectors,
  cap = EXTRA_VIEWS,
  seen?: Set<string>,
): Promise<RecordView[]> {
  const url = new URL(record, base);
  await page.goto(url.href);
  await settle(page);
  if (seen !== undefined) for (const link of await pageLinks(page)) seen.add(link);
  const views = await tabViews(page, record, selectors);
  if (views.length < cap) views.push(...(await relatedViews(page, url, record, selectors)));
  if (views.length < cap) views.push(...(await dialogViews(page, url, record, selectors)));
  return views.slice(0, cap);
}

async function formLinks(page: Page, list: string): Promise<string[]> {
  return page.evaluate((path) => {
    const forms = [...document.querySelectorAll("a[href]")]
      .map((anchor) => new URL(anchor.getAttribute("href") ?? "", location.href))
      .filter(
        (url) =>
          url.origin === location.origin &&
          url.pathname.startsWith(`${path}/`) &&
          (url.pathname.endsWith("/new") || url.pathname.endsWith("/edit")),
      )
      .map((url) => url.pathname);
    const create = forms.find((form) => form.endsWith("/new"));
    const edit = forms.find((form) => form.endsWith("/edit"));
    return [create, edit].filter((form): form is string => form !== undefined);
  }, list);
}

export interface Discovery {
  readonly routes: RouteTarget[];
  readonly menu: readonly string[];
  readonly links: readonly string[];
  readonly related: readonly RelatedShape[];
}

export async function discoverRoutes(
  page: Page,
  baseUrl: string,
  selectors: Selectors,
  extraViews = EXTRA_VIEWS,
): Promise<RouteTarget[]> {
  return (await discoverSite(page, baseUrl, selectors, extraViews)).routes;
}

export async function discoverSite(
  page: Page,
  baseUrl: string,
  selectors: Selectors,
  extraViews = EXTRA_VIEWS,
): Promise<Discovery> {
  const base = new URL(baseUrl);
  await page.goto(base.href);
  await settle(page);
  const landing = new URL(page.url()).pathname;
  const links = () =>
    page.evaluate(
      (selector) =>
        [...document.querySelectorAll(selector)].map((anchor) => anchor.getAttribute("href") ?? ""),
      `${selectors.sidebar} a[href], nav a[href], ${MENU_CONTENT} a[href]`,
    );
  const hrefs = await links();
  for (const trigger of await page.locator(MENU_TRIGGER).all()) {
    await trigger.click();
    await settle(page);
    hrefs.push(...(await links()));
    await page.keyboard.press("Escape");
  }
  const paths = unique(
    hrefs
      .map((href) => new URL(href, base))
      .filter((url) => url.origin === base.origin)
      .map((url) => `${url.pathname}${url.search}`),
  );
  if (paths.length === 0)
    throw new Error(
      `Found no pages to check at ${base.href}: the admin showed no navigation links. Sign it in first (storage state or its automatic sign-in) or name the routes.`,
    );
  const lists = unique(paths.filter((path) => !path.includes("?") && path !== "/"));
  const records: string[] = [];
  const faceted: string[] = [];
  const editable: string[] = [];
  const boards: string[] = [];
  const views: RecordView[] = [];
  const seen = new Set<string>();
  const related: RelatedShape[] = [];
  for (const list of lists) {
    await page.goto(new URL(list, base).href);
    await settle(page);
    for (const link of await pageLinks(page)) seen.add(link);
    records.push(...(await formLinks(page, list)));
    if ((await page.locator(selectors.facetItem).count()) > 0) faceted.push(list);
    if ((await page.locator(selectors.editableCell).count()) > 0) editable.push(list);
    const board = `${list}?${BOARD_SEARCH}`;
    await page.goto(new URL(board, base).href);
    await settle(page);
    if ((await page.locator(selectors.board).count()) > 0) boards.push(board);
    const candidates = await listRecords(page, base, list, selectors);
    const richest = await richestRecord(page, base, candidates, selectors, related);
    for (const record of unique([candidates[0], richest].filter((path) => path !== undefined))) {
      records.push(record);
      views.push(...(await recordViews(page, base, record, selectors, extraViews, seen)));
    }
  }
  const all = unique([
    ...(landing === "/" ? ["/"] : []),
    ...paths.filter((path) => path !== "/"),
    ...boards,
    ...records,
  ]);
  const states: RouteTarget[] = [
    ...faceted.map((path) => ({ path, kind: kindOf(path, lists), state: "facet" as const })),
    ...editable.map((path) => ({ path, kind: kindOf(path, lists), state: "editing" as const })),
    ...all
      .filter((path) => path.endsWith("/new"))
      .map((path) => ({ path, kind: kindOf(path, lists), state: "submitted" as const })),
  ];
  const extra = views
    .filter((view) => view.state !== undefined || !all.includes(view.path))
    .map((view) => ({ ...view, kind: kindOf(view.path, lists) }));
  return {
    routes: [...all.map((path) => ({ path, kind: kindOf(path, lists) })), ...extra, ...states],
    menu: paths,
    links: [...seen],
    related,
  };
}

async function otherNavLink(page: Page, selectors: Selectors) {
  const here = new URL(page.url());
  const width = page.viewportSize()?.width ?? 0;
  const links = page.locator(`${selectors.sidebar} a[href]`).filter({ visible: true });
  for (let index = 0; index < (await links.count()); index += 1) {
    const link = links.nth(index);
    const box = await link.boundingBox();
    const href = new URL((await link.getAttribute("href")) ?? "", here);
    const onScreen = box !== null && box.x >= 0 && box.x + box.width <= width;
    const elsewhere = href.pathname !== here.pathname && href.pathname !== "/";
    if (onScreen && elsewhere && href.origin === here.origin) return link;
  }
  return undefined;
}

async function forgetSession(page: Page): Promise<void> {
  await page.context().clearCookies();
  await page.evaluate(() => {
    sessionStorage.clear();
    localStorage.clear();
  });
}

async function expireSession(page: Page, selectors: Selectors): Promise<boolean> {
  let link = await otherNavLink(page, selectors);
  if (link === undefined) {
    const toggle = page.locator(selectors.sidebarToggle).filter({ visible: true }).first();
    if ((await toggle.count()) === 0) return false;
    await toggle.click({ timeout: 5000 });
    await page.waitForTimeout(SETTLE_MS);
    link = await otherNavLink(page, selectors);
  }
  if (link === undefined) return false;
  await forgetSession(page);
  await link.click({ timeout: 5000 });
  await page.locator(REAUTH_DIALOG).waitFor({ state: "visible", timeout: DIALOG_TIMEOUT_MS });
  await page.waitForTimeout(SETTLE_MS);
  return true;
}

async function openDialog(page: Page, trigger: number, selectors: Selectors): Promise<boolean> {
  const triggers = page.locator(selectors.dialogTrigger).filter({ visible: true });
  if (trigger >= (await triggers.count())) return false;
  await triggers.nth(trigger).click({ timeout: 5000 });
  return page
    .locator(selectors.dialog)
    .first()
    .waitFor({ state: "visible", timeout: DIALOG_TIMEOUT_MS })
    .then(
      async () => {
        await page.waitForTimeout(SETTLE_MS);
        return true;
      },
      () => false,
    );
}

export async function enterState(
  page: Page,
  route: RouteTarget,
  selectors: Selectors,
): Promise<boolean> {
  if (route.state === undefined) return true;
  if (route.state === "expired") return expireSession(page, selectors);
  if (route.state === "dialog") return openDialog(page, route.trigger ?? 0, selectors);
  if (route.state === "editing") {
    const cells = page.locator(selectors.editableCell).filter({ visible: true });
    const cell = (await cells.count()) > 1 ? cells.nth(1) : cells.first();
    if ((await cell.count()) === 0) return false;
    const viewport = page.viewportSize() ?? { width: 1, height: 1 };
    await page.mouse.move(viewport.width - 1, viewport.height - 1);
    await settle(page);
    await cell.dblclick({ timeout: EDIT_TIMEOUT_MS });
    await page.waitForTimeout(SETTLE_MS);
    return true;
  }
  const target = (
    route.state === "facet"
      ? page.locator(`${selectors.facetItem}[aria-level="2"], ${selectors.facetItem}`)
      : page.locator(selectors.submit)
  )
    .filter({ visible: true })
    .first();
  if ((await target.count()) === 0 || !(await target.isEnabled())) return false;
  await target.click({ timeout: 5000 });
  await settle(page);
  await page.mouse.move(1, (page.viewportSize()?.height ?? 2) - 1);
  return true;
}

export async function openRoute(
  page: Page,
  url: string,
  combo: Combo,
  selectors: Selectors,
): Promise<void> {
  await page.goto(url);
  await settle(page);
  if (combo.sidebar === "offcanvas") return;
  const state = await page.evaluate(
    (selector) => document.querySelector(selector)?.getAttribute("data-state") ?? undefined,
    selectors.sidebar,
  );
  if (state === undefined || state === combo.sidebar) return;
  const toggle = page.locator(selectors.sidebarToggle).filter({ visible: true }).first();
  if ((await toggle.count()) === 0)
    throw new Error(`No visible sidebar toggle matches ${selectors.sidebarToggle}.`);
  await toggle.click({ timeout: 5000 });
  await page.mouse.move(combo.viewport.width - 1, combo.viewport.height - 1);
  await settle(page);
  const after = await page.evaluate(
    (selector) => document.querySelector(selector)?.getAttribute("data-state") ?? undefined,
    selectors.sidebar,
  );
  if (after !== combo.sidebar)
    throw new Error(`The sidebar stayed ${String(after)} after the toggle.`);
}
