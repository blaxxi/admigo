import {
  isInline,
  isShown,
  matchesAny,
  ownText,
  patternsOf,
  shownAll,
  textBox,
  textNodes,
  visibleText,
} from "./dom.ts";
import type { Lint, Rule } from "./dom.ts";
import { bodyRows, CELLS, headerCells, topTables } from "./layout.ts";

const CHOICES =
  "button, label, [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], [role=radio], [role=switch], [role=tab], [role=checkbox], select option";
const RECORD_SCOPE = "dl, [data-record], section, article, form, [data-slot=card]";
const SEPARATOR = "·";
const DOUBLED = /·\s*·/;
const LINE_SLACK = 1.6;

function blocksWithText(lint: Lint): Element[] {
  const { ignore, devOnly } = lint.context.selectors;
  const blocks = new Set<Element>();
  for (const node of textNodes(lint.root, ignore)) {
    let block = node.parentElement;
    while (block !== null && isInline(block) && block !== lint.root) block = block.parentElement;
    if (block !== null && block.closest(devOnly) === null) blocks.add(block);
  }
  return [...blocks];
}

function reportPatterns(lint: Lint, rule: string, sources: readonly string[], label: string): void {
  const patterns = patternsOf(sources);
  const hits = new Map<RegExp, Element[]>();
  for (const block of blocksWithText(lint)) {
    const whole = visibleText(block);
    const texts = [
      whole,
      ...textNodes(block, lint.context.selectors.ignore)
        .map((node) => node.data.trim())
        .filter((text) => !whole.includes(`@${text}`) && !whole.includes(`${text}@`)),
    ];
    const pattern = texts
      .map((text) => matchesAny(text, patterns))
      .find((match) => match !== undefined);
    if (pattern !== undefined) hits.set(pattern, [...(hits.get(pattern) ?? []), block]);
  }
  for (const [pattern, blocks] of hits) {
    const [first] = blocks;
    if (first === undefined) continue;
    lint.report(
      rule,
      first,
      `${label} "${visibleText(first).slice(0, 60)}" matches /${pattern.source}/${blocks.length > 1 ? ` (${blocks.length} places)` : ""}`,
      {
        pattern: pattern.source,
        count: blocks.length,
      },
    );
  }
}

function devText(lint: Lint): void {
  reportPatterns(lint, "content.dev-text", lint.context.patterns.devText, "Developer text");
}

function placeholder(lint: Lint): void {
  reportPatterns(
    lint,
    "content.placeholder",
    lint.context.patterns.placeholder,
    "Placeholder data",
  );
}

function dateOf(text: string): number | undefined {
  const value = Date.parse(text.trim());
  return Number.isFinite(value) ? value : undefined;
}

function compareDates(
  lint: Lint,
  target: Element,
  due: readonly number[],
  start: readonly number[],
  where: string,
): void {
  const earliestDue = Math.min(...due);
  const latestStart = Math.max(...start);
  if (due.length > 0 && start.length > 0 && earliestDue < latestStart)
    lint.report(
      "content.date-order",
      target,
      `Due date ${new Date(earliestDue).toISOString().slice(0, 10)} is before ${new Date(latestStart).toISOString().slice(0, 10)} ${where}`,
    );
}

function dateOrder(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const dueLabel = patternsOf(lint.context.patterns.dueLabel);
  const startLabel = patternsOf(lint.context.patterns.startLabel);
  const scopes = new Map<Element, { due: number[]; start: number[] }>();
  for (const label of shownAll(lint.root, "dt, label, [data-label], th[scope=row], *", ignore)) {
    const text = ownText(label);
    if (text === "" || text.length > 30 || label.matches(CELLS)) continue;
    const value = label.nextElementSibling;
    const date = value === null ? undefined : dateOf(visibleText(value));
    if (date === undefined) continue;
    const scope = label.closest(RECORD_SCOPE) ?? document.body;
    const entry = scopes.get(scope) ?? { due: [], start: [] };
    if (matchesAny(text, dueLabel) !== undefined) entry.due.push(date);
    else if (matchesAny(text, startLabel) !== undefined) entry.start.push(date);
    scopes.set(scope, entry);
  }
  for (const [scope, { due, start }] of scopes)
    compareDates(lint, scope, due, start, "in the same record");
  for (const table of topTables(lint)) {
    const heads = headerCells(table).map((cell) => visibleText(cell));
    const dueColumn = heads.findIndex((head) => matchesAny(head, dueLabel) !== undefined);
    const startColumn = heads.findIndex((head) => matchesAny(head, startLabel) !== undefined);
    if (dueColumn < 0 || startColumn < 0) continue;
    for (const row of bodyRows(table).slice(0, 100)) {
      const cells = [...row.children]
        .filter((cell) => cell.matches(CELLS))
        .map((cell) => dateOf(visibleText(cell)));
      const due = cells[dueColumn];
      const start = cells[startColumn];
      if (due !== undefined && start !== undefined && due < start) {
        compareDates(lint, row, [due], [start], "in the same row");
        break;
      }
    }
  }
}

function configSetting(lint: Lint): void {
  const patterns = patternsOf(lint.context.patterns.configSetting);
  for (const choice of shownAll(lint.root, CHOICES, lint.context.selectors.ignore)) {
    const name = `${choice.getAttribute("aria-label") ?? ""} ${visibleText(choice)}`;
    const pattern = matchesAny(name, patterns);
    if (pattern !== undefined)
      lint.report(
        "content.config-setting",
        choice,
        `"${name.trim().slice(0, 40)}" is a deployment setting; move it to the admin config`,
        { pattern: pattern.source },
      );
  }
}

function flatHierarchy(lint: Lint): void {
  const patterns = patternsOf(lint.context.patterns.hierarchyColumn);
  for (const table of topTables(lint)) {
    if (
      table.matches("[role=treegrid]") ||
      table.querySelector("[aria-level], [data-depth], [aria-expanded]") !== null
    )
      continue;
    const column = headerCells(table).find(
      (cell) => matchesAny(visibleText(cell), patterns) !== undefined,
    );
    if (column !== undefined)
      lint.report(
        "data.flat-hierarchy",
        table,
        `"${visibleText(column)}" column shows a hierarchy as a flat list; render a tree (role=treegrid with aria-level)`,
      );
  }
}

function contentHeight(element: Element): number {
  const style = getComputedStyle(element);
  const edges = ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"] as const;
  return edges.reduce(
    (height, edge) => height - (Number.parseFloat(style[edge]) || 0),
    element.getBoundingClientRect().height,
  );
}

function lineOf(node: Text, root: Element): Element | undefined {
  const box = textBox(node);
  let line = node.parentElement;
  if (box === undefined || line === null) return undefined;
  const tallest = box.height * LINE_SLACK;
  for (let up = line.parentElement; up !== null && line !== root; up = up.parentElement) {
    if (line.matches(CELLS) || contentHeight(up) > tallest) break;
    line = up;
  }
  return line;
}

function tokensOf(text: string): readonly ("part" | "dot")[] {
  if (text === SEPARATOR) return ["dot"];
  return [
    ...(text.startsWith(SEPARATOR) ? (["dot"] as const) : []),
    "part",
    ...(text.endsWith(SEPARATOR) ? (["dot"] as const) : []),
  ];
}

function dangles(line: Element, ignore: string): boolean {
  const texts = textNodes(line, ignore).map((node) => node.data.trim());
  if (texts.some((text) => DOUBLED.test(text))) return true;
  const tokens = texts.flatMap(tokensOf);
  return tokens.some(
    (token, at) => token === "dot" && (tokens[at - 1] !== "part" || tokens[at + 1] !== "part"),
  );
}

function danglingSeparator(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const lines = new Set<Element>();
  for (const node of textNodes(lint.root, ignore)) {
    if (!node.data.includes(SEPARATOR)) continue;
    const line = lineOf(node, lint.root);
    if (line !== undefined && isShown(line, ignore)) lines.add(line);
  }
  const loose = [...lines].filter(
    (line) =>
      dangles(line, ignore) &&
      ![...lines].some((other) => other !== line && line.contains(other) && dangles(other, ignore)),
  );
  const [first] = loose;
  if (first === undefined) return;
  lint.report(
    "content.dangling-separator",
    first,
    `"${visibleText(first).replace(/\s+/g, " ").slice(0, 60)}" has a separator with nothing on one side${loose.length > 1 ? ` (${String(loose.length)} places)` : ""}`,
    { count: loose.length },
  );
}

export const CONTENT_RULES: Readonly<Record<string, Rule>> = {
  "content.dev-text": devText,
  "content.placeholder": placeholder,
  "content.date-order": dateOrder,
  "content.config-setting": configSetting,
  "content.dangling-separator": danglingSeparator,
  "data.flat-hierarchy": flatHierarchy,
};
