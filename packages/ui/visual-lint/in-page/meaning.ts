import { matchesAny, patternsOf, shownAll, textNodes, visibleText } from "./dom.ts";
import type { Lint, Rule } from "./dom.ts";
import { bodyRows, CELLS, headerCells, topTables } from "./layout.ts";

const OUTSIDE_PAGE = "form, [role=dialog], [role=alertdialog]";
const ZERO_MONEY = /(?:^|\s)[$€£¥₽]\s?0[.,]00(?:\s|$)/u;
const SUB_CENT = /[$€£¥₽]\s?0[.,]00\d*[1-9]/u;
const BAND = "[data-slot=metrics-band]";

function line(text: string): string {
  return text.replaceAll(/\s+/gu, " ").trim();
}

function notFound(lint: Lint): void {
  if (lint.context.pageKind === "auth") return;
  const { missingPage, loadError, ignore } = lint.context.selectors;
  for (const page of shownAll(lint.root, missingPage, ignore))
    lint.report(
      "route.not-found",
      page,
      `The page shows "${line(visibleText(page)).slice(0, 60)}": a link or click led to an address with no page`,
    );
  for (const error of shownAll(lint.root, loadError, ignore)) {
    if (error.closest(OUTSIDE_PAGE) !== null || error.getAttribute("data-state") === "validation")
      continue;
    lint.report(
      "route.not-found",
      error,
      `The screen shows the error "${line(visibleText(error)).slice(0, 60)}" instead of its data`,
    );
  }
}

function rawLabel(lint: Lint): void {
  const patterns = lint.context.patterns.rawLabel.map((source) => new RegExp(source, "u"));
  const { labelText, ignore, devOnly } = lint.context.selectors;
  const seen = new Set<string>();
  for (const label of shownAll(lint.root, labelText, ignore)) {
    if (label.closest(devOnly) !== null) continue;
    for (const text of visibleText(label).split("\n").map(line)) {
      const pattern = matchesAny(text, patterns);
      if (pattern === undefined || seen.has(text)) continue;
      seen.add(text);
      lint.report(
        "content.raw-label",
        label,
        `"${text.slice(0, 60)}" reads like a field name; write it for people`,
        { pattern: pattern.source },
      );
    }
  }
}

function moneyDigits(lint: Lint): void {
  const patterns = patternsOf(lint.context.patterns.moneyDigits);
  const { ignore, metricsTile, tile } = lint.context.selectors;
  const nodes = textNodes(lint.root, ignore);
  const seen = new Set<string>();
  for (const node of nodes) {
    const text = line(node.data);
    const pattern = matchesAny(text, patterns);
    const parent = node.parentElement;
    if (pattern === undefined || parent === null || seen.has(text)) continue;
    seen.add(text);
    lint.report(
      "format.money-digits",
      parent,
      `"${text.slice(0, 40)}" shows more decimals than the amount needs`,
    );
  }
  if (!nodes.some((node) => SUB_CENT.test(node.data))) return;
  for (const found of shownAll(lint.root, `${metricsTile}, ${tile}`, ignore))
    if (ZERO_MONEY.test(line(visibleText(found))))
      lint.report(
        "format.money-digits",
        found,
        `"${line(visibleText(found)).slice(0, 40)}" rounds amounts under a cent to zero`,
      );
}

function loadedRows(lint: Lint): number {
  const { relatedList, stackedRow, ignore } = lint.context.selectors;
  const tables = topTables(lint).filter((table) => table.closest(relatedList) === null);
  const rows = tables.reduce((sum, table) => sum + bodyRows(table).length, 0);
  return rows > 0
    ? rows
    : shownAll(lint.root, stackedRow, ignore).filter((row) => row.closest(relatedList) === null)
        .length;
}

function trivialTile(lint: Lint): void {
  const { countTile, valueTile, pageScope, ignore } = lint.context.selectors;
  const rows = loadedRows(lint);
  for (const band of shownAll(lint.root, BAND, ignore)) {
    const total = Number(band.querySelector(countTile)?.getAttribute("value") ?? Number.NaN);
    if (!Number.isFinite(total)) continue;
    if (rows > 0 && total <= rows)
      for (const scope of shownAll(band, pageScope, ignore))
        lint.report(
          "kpi.trivial-tile",
          scope,
          `"${line(visibleText(scope))}" marks a tile as partial while all ${String(total)} rows are loaded`,
        );
    if (total <= lint.context.thresholds.tinyList)
      for (const value of shownAll(band, valueTile, ignore))
        lint.report(
          "kpi.trivial-tile",
          value,
          `"${line(visibleText(value)).slice(0, 50)}" summarizes only ${String(total)} rows`,
        );
  }
}

function topItems(scope: Element, section: string, own: Element | null): Element[] {
  return [...scope.querySelectorAll("li")].filter((item) => {
    const outer = item.parentElement?.closest("li") ?? null;
    return (outer === null || !scope.contains(outer)) && item.closest(section) === own;
  });
}

function menuBudget(lint: Lint): void {
  if (lint.context.sidebar !== "expanded") return;
  const { navMenu, navSection } = lint.context.selectors;
  const { menuEntries, menuGroup } = lint.context.thresholds;
  const menu = lint.root.querySelector(navMenu);
  if (menu === null) return;
  const sections = [...menu.querySelectorAll(navSection)];
  const top = topItems(menu, navSection, null).length + sections.length;
  if (top > menuEntries)
    lint.report(
      "nav.budget",
      menu,
      `The menu has ${String(top)} top-level entries; keep it at ${String(menuEntries)} or fewer`,
    );
  for (const section of sections) {
    const items = topItems(section, navSection, section).length;
    if (items > menuGroup)
      lint.report(
        "nav.budget",
        section,
        `The "${line(visibleText(section).split("\n")[0] ?? "")}" group has ${String(items)} entries; keep groups at ${String(menuGroup)} or fewer`,
      );
  }
}

const THREAD = "[data-slot=related-thread]";
const PERSON = "[data-slot=avatar][data-shape=person]";
const EMAIL = /^\S+@\S+\.\S+$/u;
const SAMPLED_ROWS = 12;

type ColumnKind = "time" | "actor" | "other";

function cellKind(cell: Element): ColumnKind | undefined {
  const text = line(visibleText(cell));
  if (text === "") return undefined;
  if (cell.querySelector("time") !== null) return "time";
  if (cell.querySelector(PERSON) !== null || EMAIL.test(text)) return "actor";
  return "other";
}

function columnKinds(table: Element): readonly ColumnKind[] {
  const rows = bodyRows(table).slice(0, SAMPLED_ROWS);
  return headerCells(table).map((_, index) => {
    const kinds = new Set(
      rows.flatMap((row) => {
        const kind = cellKind(
          [...row.children].filter((cell) => cell.matches(CELLS))[index] ?? row,
        );
        return kind === undefined ? [] : [kind];
      }),
    );
    const [only] = kinds;
    return kinds.size === 1 && only !== undefined ? only : "other";
  });
}

function isAuditList(section: Element, table: string): boolean {
  if (section.getAttribute("data-shape") === "audit") return true;
  if (section.matches(THREAD)) return false;
  const grid = section.querySelector(table);
  if (grid === null || bodyRows(grid).length === 0) return false;
  const kinds = columnKinds(grid);
  return kinds.includes("time") && kinds.includes("actor") && !kinds.includes("other");
}

function sectionTitle(section: Element): string {
  return line(visibleText(section.querySelector("h2, h3") ?? section).split("\n")[0] ?? "");
}

function sectionOrder(lint: Lint): void {
  const { relatedList, table, ignore } = lint.context.selectors;
  const sections = shownAll(lint.root, `${relatedList}, ${THREAD}`, ignore).filter(
    (section) => section.parentElement?.closest(`${relatedList}, ${THREAD}`) == null,
  );
  const audit = sections.find((section) => isAuditList(section, table));
  if (audit === undefined) return;
  const later = sections
    .slice(sections.indexOf(audit) + 1)
    .find((section) => !isAuditList(section, table));
  if (later === undefined) return;
  lint.report(
    "record.section-order",
    audit,
    `"${sectionTitle(audit)}" only lists who and when, yet sits above "${sectionTitle(later)}"`,
  );
}

const ALARM_HUES: ReadonlySet<string> = new Set(["red", "orange", "amber", "green"]);
const STATE_LABEL =
  /\b(status|state|health|condition|stage|phase|result|outcome|severity|priority|level|risk)\b/iu;
const RECORD_CHIPS = "[data-slot=chips-cell], [data-slot=linked-records]";
const NEAR_LEVELS = 3;
const LABEL_MAX = 40;

function cellLabel(cell: Element): string | undefined {
  const table = cell.closest("table, [role=grid], [role=table], [role=treegrid]");
  const row = cell.parentElement;
  if (table === null || row === null) return undefined;
  const index = [...row.children].filter((item) => item.matches(CELLS)).indexOf(cell);
  const head = headerCells(table)[index];
  return head === undefined ? undefined : line(visibleText(head));
}

function valueLabel(tag: Element): string | undefined {
  const cell = tag.closest("td, [role=gridcell], [role=cell]");
  if (cell !== null) return cellLabel(cell);
  const term = tag.closest("dd")?.previousElementSibling;
  if (term?.matches("dt") === true) return line(visibleText(term));
  const own = line(visibleText(tag));
  let node = tag.parentElement;
  for (let level = 0; node !== null && level < NEAR_LEVELS; level += 1) {
    const rest = line(visibleText(node).replace(own, ""));
    if (rest !== "") return rest.length <= LABEL_MAX ? rest : undefined;
    node = node.parentElement;
  }
  return undefined;
}

function enumAlarm(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const tag of shownAll(lint.root, "[data-slot=tag]", ignore)) {
    if (tag.closest(RECORD_CHIPS) !== null) continue;
    const hue = tag.querySelector("[data-slot=hue-dot]")?.getAttribute("data-hue") ?? "";
    if (!ALARM_HUES.has(hue)) continue;
    const label = valueLabel(tag);
    if (label === undefined || STATE_LABEL.test(label)) continue;
    lint.report(
      "content.enum-alarm",
      tag,
      `"${label}: ${line(visibleText(tag))}" describes a thing, yet its ${hue} dot reads like a state`,
    );
  }
}

export const MEANING_RULES: Readonly<Record<string, Rule>> = {
  "route.not-found": notFound,
  "content.raw-label": rawLabel,
  "format.money-digits": moneyDigits,
  "kpi.trivial-tile": trivialTile,
  "nav.budget": menuBudget,
  "record.section-order": sectionOrder,
  "content.enum-alarm": enumAlarm,
};
