import type { Box, HoverTarget, InspectContext, Selectors, Violation } from "../shared.ts";
import {
  boxOf,
  innerBox,
  isShown,
  leaves,
  markOf,
  oklch,
  right,
  selectorOf,
  styleOf,
  textBox,
  textNodes,
  visibleText,
} from "./dom.ts";
import type { Lint, Rule } from "./dom.ts";
import { bodyRows, CELLS, headerCells, topTables } from "./layout.ts";

const SAMPLE = 100;
const DATE =
  /\b\d{1,2}:\d{2}\b|\b(19|20)\d{2}\b|^\p{L}{3,9}\.? \d{1,2}\b|^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/u;
const DATE_WORD = /^(\p{L}+\.?|[\d.:/-]*)$/u;
const PHONE = /^\+?[\d\s().-]{7,}\d$/u;
const AMOUNT = /^[\s$€£¥₽#+−–-]*\d[\d\s.,]*\s*(%|[A-Z]{3})?$/u;

type ValueClass = "date" | "phone" | "number" | "text";

interface Column {
  readonly head: Element;
  readonly label: string;
  readonly cells: readonly Element[];
}

function classOf(text: string): ValueClass {
  const value = text.trim().replace(/…$/u, "");
  if (PHONE.test(value) && value.replaceAll(/\D/gu, "").length >= 7 && !value.includes(","))
    return "phone";
  if (AMOUNT.test(value)) return "number";
  if (DATE.test(value) && value.split(/[\s,]+/u).every((word) => DATE_WORD.test(word)))
    return "date";
  return "text";
}

function columnsOf(table: Element, selectors: Selectors): Column[] {
  const { ignore, cellEditor } = selectors;
  const heads = headerCells(table);
  const rows = bodyRows(table)
    .filter((row) => isShown(row, ignore))
    .slice(0, SAMPLE)
    .map((row) => [...row.children].filter((child) => child.matches(CELLS)))
    .filter((cells) => cells.length === heads.length);
  return heads.map((head, index) => ({
    head,
    label: visibleText(head),
    cells: rows.flatMap((cells) => {
      const cell = cells[index];
      return cell === undefined || cell.querySelector(cellEditor) !== null ? [] : [cell];
    }),
  }));
}

function contentBox(element: Element, ignore: string): Box | undefined {
  const boxes = leaves(element, { ignore });
  if (boxes.length === 0) return undefined;
  const left = Math.min(...boxes.map((box) => box.x));
  const end = Math.max(...boxes.map(right));
  return { x: left, y: boxOf(element).y, width: end - left, height: boxOf(element).height };
}

function demand(cell: Element, ignore: string): number {
  const fixed = contentBox(cell, ignore);
  const inner = innerBox(cell);
  const cut = cutText(cell);
  if (cut === undefined || fixed === undefined) return fixed?.width ?? 0;
  return fixed.width + cut.scrollWidth - cut.clientWidth + Math.max(0, right(fixed) - right(inner));
}

function cutText(cell: Element): HTMLElement | undefined {
  const candidates = [cell, ...cell.querySelectorAll("*")];
  return candidates.find(
    (element): element is HTMLElement =>
      element instanceof HTMLElement &&
      styleOf(element).textOverflow === "ellipsis" &&
      element.scrollWidth > element.clientWidth + 1 &&
      visibleText(element) !== "",
  );
}

function headDemand(head: Element, ignore: string): number {
  return contentBox(head, ignore)?.width ?? 0;
}

function reservedWidth(cell: Element): number {
  return [...cell.querySelectorAll("[data-reserved]")].reduce(
    (sum, element) => sum + boxOf(element).width,
    0,
  );
}

function demandsOf(column: Column, ignore: string): number[] {
  return column.cells.map((cell) => demand(cell, ignore)).filter((width) => width > 0);
}

function freeWidth(column: Column, ignore: string): number {
  const width = innerBox(column.cells[0] ?? column.head).width;
  const reserved = Math.max(0, ...[column.head, ...column.cells].map(reservedWidth));
  return width - reserved - Math.max(headDemand(column.head, ignore), ...demandsOf(column, ignore));
}

function blankOf(column: Column, ignore: string): number {
  return demandsOf(column, ignore).length === 0 ? 0 : freeWidth(column, ignore);
}

function isSpacer(column: Column, ignore: string): boolean {
  return (
    column.label === "" &&
    column.head.querySelector("svg, input, img") === null &&
    column.cells.every((cell) => leaves(cell, { ignore }).length === 0)
  );
}

function truncatedCells(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const tolerance = lint.context.thresholds.edgeTolerance;
  for (const table of topTables(lint)) {
    const columns = columnsOf(table, lint.context.selectors);
    const fixed = lint.context.thresholds.fillerColumnMax * 2;
    const blanks = columns.map((column) => {
      const head = boxOf(column.head);
      const width = head.width;
      if (
        width <= fixed ||
        head.x + width > innerWidth ||
        column.cells.some((cell) => styleOf(cell).position === "sticky")
      )
        return 0;
      return isSpacer(column, ignore) ? width : blankOf(column, ignore);
    });
    columns.forEach((column, index) => {
      const cut = column.cells.find((cell) => cutText(cell) !== undefined);
      if (cut === undefined) return;
      const text = visibleText(cut);
      const kind = classOf(cutText(cut)?.textContent ?? text);
      const needed = demand(cut, ignore) - innerBox(cut).width;
      const donor = blanks.findIndex(
        (blank, other) =>
          other !== index &&
          blank >= needed + tolerance &&
          blank >= lint.context.thresholds.donorMin,
      );
      if (kind === "text" && donor === -1) return;
      const reason =
        kind === "text"
          ? `while ${columns[donor]?.label || "an empty column"} has ${Math.round(blanks[donor] ?? 0)}px free`
          : `; a ${kind} has a fixed width and is never ellipsised`;
      lint.report(
        "table.truncated-cell",
        cut,
        `${column.label || "Column"} cuts "${text.slice(0, 32)}" by ${Math.round(needed)}px${kind === "text" ? " " : ""}${reason}`,
        { needed: Math.round(needed), kind },
      );
    });
  }
}

function cutTexts(cell: Element): HTMLElement[] {
  const frame = boxOf(cell);
  const cut = [cell, ...cell.querySelectorAll("*")].filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement &&
      styleOf(element).textOverflow === "ellipsis" &&
      element.scrollWidth > element.clientWidth + 1 &&
      visibleText(element) !== "" &&
      boxOf(element).y < frame.y + frame.height - 1,
  );
  return cut.filter(
    (element) => !cut.some((other) => other !== element && other.contains(element)),
  );
}

function doubleTruncation(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const table of topTables(lint))
    for (const row of bodyRows(table).filter((candidate) => isShown(candidate, ignore)))
      for (const cell of [...row.children].filter((child) => child.matches(CELLS))) {
        const [value, secondary] = cutTexts(cell);
        if (value === undefined || secondary === undefined) continue;
        lint.report(
          "table.double-truncation",
          cell,
          `"${visibleText(value).slice(0, 32)}" and "${visibleText(secondary).slice(0, 32)}" are both cut in one cell`,
          {},
        );
      }
}

const SHARE_SPREAD = 1.5;
const MIN_SLACK = 8;

function columnSlack(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const { columnBlankMax, slackShareMax, fillerColumnMax } = lint.context.thresholds;
  for (const table of topTables(lint)) {
    const flexible = columnsOf(table, lint.context.selectors)
      .filter(
        (column) =>
          column.cells.length > 0 &&
          !isSpacer(column, ignore) &&
          boxOf(column.head).width > fillerColumnMax * 2 &&
          boxOf(column.head).x + boxOf(column.head).width <= innerWidth &&
          !column.head.hasAttribute("data-floor") &&
          !column.cells.some((cell) => styleOf(cell).position === "sticky"),
      )
      .map((column) => ({ column, slack: Math.max(0, freeWidth(column, ignore)) }))
      .filter((entry) => entry.slack > MIN_SLACK);
    const total = flexible.reduce((sum, entry) => sum + entry.slack, 0);
    if (flexible.length < 2 || total <= columnBlankMax) continue;
    const limit = Math.max(slackShareMax, SHARE_SPREAD / flexible.length);
    for (const { column, slack } of flexible) {
      if (column.head.hasAttribute("data-grows")) continue;
      const share = slack / total;
      if (share > limit + 0.005)
        lint.report(
          "table.column-slack",
          column.head,
          `${column.label || "Column"} takes ${Math.round(share * 100)}% of the table's free width (${Math.round(slack)}px); spread it over the flexible columns`,
          { share: Math.round(share * 100), slack: Math.round(slack) },
        );
    }
  }
}

function textEdges(element: Element, ignore: string): Box[] {
  return textNodes(element, ignore).flatMap((node) => {
    const box = textBox(node);
    return box === undefined ? [] : [box];
  });
}

function cellEdge(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const tolerance = lint.context.thresholds.cellEdgeTolerance;
  for (const table of topTables(lint)) {
    for (const column of columnsOf(table, lint.context.selectors)) {
      const filled = column.cells.filter((cell) => leaves(cell, { ignore }).length > 0);
      if (filled.length === 0 || isSpacer(column, ignore)) continue;
      const end = ["right", "end"].includes(styleOf(filled[0] ?? column.head).textAlign);
      const headBoxes = end ? textEdges(column.head, ignore) : leaves(column.head, { ignore });
      if (headBoxes.length === 0) continue;
      const head = end
        ? Math.max(...headBoxes.map(right))
        : Math.min(...headBoxes.map((box) => box.x));
      const body = filled.map((cell) => {
        const boxes = end ? textEdges(cell, ignore) : leaves(cell, { ignore });
        return end ? Math.max(...boxes.map(right)) : Math.min(...boxes.map((box) => box.x));
      });
      const edge = end ? Math.max(...body) : Math.min(...body);
      const offset = edge - head;
      if (Number.isFinite(offset) && Math.abs(offset) > tolerance)
        lint.report(
          "table.cell-edge",
          column.head,
          `${column.label || "Column"} header ${end ? "ends" : "starts"} ${Math.round(Math.abs(offset))}px ${offset > 0 ? "before" : "after"} its values`,
          { offset: Math.round(offset * 10) / 10 },
        );
    }
  }
}

const LINE_SLACK = 2;

function lineCount(node: Text): number {
  const range = document.createRange();
  range.selectNodeContents(node);
  const tops = [...range.getClientRects()]
    .filter((rect) => rect.width > 0)
    .map((rect) => Math.round(rect.top / LINE_SLACK));
  return new Set(tops).size;
}

function headerFit(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const table of topTables(lint)) {
    for (const head of headerCells(table)) {
      const label = visibleText(head);
      if (label === "") continue;
      const wrapped = textNodes(head, ignore).some((node) => lineCount(node) > 1);
      const cut = cutText(head);
      if (!wrapped && cut === undefined) continue;
      lint.report(
        "table.header-fit",
        head,
        `Header "${label.slice(0, 32)}" ${wrapped ? "wraps to a second line" : "is cut with an ellipsis"}`,
        { cut: wrapped ? "wrap" : "ellipsis" },
      );
    }
  }
}

const DIVIDER_MIN_HEIGHT = 32;
const DIVIDER_ROOM = 4;
const SKIPPED = `${CELLS}, input, textarea, select, button, a, [role=separator], [role=tab], [role=button], nav, aside, header`;

function dividerX(element: Element): number | undefined {
  const style = styleOf(element);
  const rtl = style.direction === "rtl";
  const width = Number.parseFloat(rtl ? style.borderRightWidth : style.borderLeftWidth);
  const kind = rtl ? style.borderRightStyle : style.borderLeftStyle;
  if (!(width > 0) || kind === "none" || kind === "hidden") return undefined;
  const box = boxOf(element);
  return rtl ? right(box) : box.x;
}

function within(edge: Box, box: Box): boolean {
  return edge.x >= box.x - 1 && right(edge) <= right(box) + 1;
}

function sameRow(first: Box, second: Box): boolean {
  return first.y < second.y + second.height && second.y < first.y + first.height;
}

function dividerTouch(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const candidates = [...lint.root.querySelectorAll("main *")].filter(
    (element) =>
      isShown(element, ignore) &&
      !element.matches(SKIPPED) &&
      element.closest(CELLS) === null &&
      boxOf(element).height >= DIVIDER_MIN_HEIGHT,
  );
  for (const element of candidates) {
    const line = dividerX(element);
    if (line === undefined) continue;
    const box = boxOf(element);
    const rtl = styleOf(element).direction === "rtl";
    const inside = textEdges(element, ignore).filter(
      (edge) => sameRow(edge, box) && within(edge, box),
    );
    const inner =
      inside.length === 0
        ? Infinity
        : rtl
          ? line - Math.max(...inside.map(right))
          : Math.min(...inside.map((edge) => edge.x)) - line;
    const before = element.previousElementSibling;
    const outside =
      before === null || !sameRow(boxOf(before), box)
        ? []
        : textEdges(before, ignore).filter(
            (edge) => sameRow(edge, box) && within(edge, boxOf(before)),
          );
    const outer =
      outside.length === 0
        ? Infinity
        : rtl
          ? Math.min(...outside.map((edge) => edge.x)) - line
          : line - Math.max(...outside.map(right));
    const gap = Math.min(inner, outer);
    if (gap < DIVIDER_ROOM)
      lint.report(
        "divider.text-touch",
        element,
        `Text sits ${Math.max(0, Math.round(gap))}px from a column divider`,
        { gap: Math.round(gap) },
      );
  }
}

const HEADER_CONTROLS = "button, a[href], [role=button], [role=link]";
const HEADER_INPUTS = "input, [role=checkbox], [role=switch]";
const SORTED = new Set(["ascending", "descending"]);

function controlIcon(icon: Element, head: Element): boolean {
  if (icon.closest(HEADER_INPUTS) !== null) return true;
  const control = icon.closest(HEADER_CONTROLS);
  return control !== null && head.contains(control) && visibleText(control) === "";
}

function headerIcon(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const table of topTables(lint))
    for (const head of headerCells(table)) {
      const icons = [...head.querySelectorAll("svg, img")].filter(
        (icon) => icon.parentElement?.closest("svg") == null && isShown(icon, ignore),
      );
      const decorative = icons.filter((icon) => !controlIcon(icon, head));
      const allowed = SORTED.has(head.getAttribute("aria-sort") ?? "") ? 1 : 0;
      const icon = decorative[0];
      if (decorative.length > allowed && icon !== undefined) {
        const label = visibleText(head);
        lint.report(
          "table.header-icon",
          icon,
          `The "${label}" header shows a decorative icon; show icons only for the active sort`,
          { label },
        );
      }
    }
}

export const TABLE_RULES: Readonly<Record<string, Rule>> = {
  "table.header-fit": headerFit,
  "table.header-icon": headerIcon,
  "divider.text-touch": dividerTouch,
  "table.truncated-cell": truncatedCells,
  "table.column-slack": columnSlack,
  "table.cell-edge": cellEdge,
  "table.double-truncation": doubleTruncation,
};

const ROW_MARK = "data-visual-lint-row";
const SHOWN_OPACITY = 0.5;

function rowOf(index: number): Element | null {
  return document.querySelector(`[${ROW_MARK}="${index}"]`);
}

function opacityOf(element: Element, stop: Element): number {
  let opacity = 1;
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    opacity *= Number(styleOf(node).opacity);
    if (node === stop) break;
  }
  return opacity;
}

function intersects(first: Box, second: Box): boolean {
  return (
    first.x < right(second) - 0.5 &&
    second.x < right(first) - 0.5 &&
    first.y < second.y + second.height - 0.5 &&
    second.y < first.y + first.height - 0.5
  );
}

export function rowTargets(context: InspectContext, limit: number): HoverTarget[] {
  const { rowActions, ignore } = context.selectors;
  const rows = [
    ...new Set(
      [...document.querySelectorAll(rowActions)].flatMap((group) => {
        const row = group.closest("tr, [role=row]");
        return row === null || !isShown(row, ignore) ? [] : [row];
      }),
    ),
  ];
  return rows
    .flatMap((row) => {
      const box = boxOf(row);
      const y = box.y + box.height / 2;
      const x = box.x + Math.min(box.width / 2, innerWidth / 2);
      if (y < 0 || y >= innerHeight || box.width === 0) return [];
      return [{ row, x, y }];
    })
    .slice(0, limit)
    .map(({ row, x, y }, index) => {
      row.setAttribute(ROW_MARK, String(index));
      return { index, selector: selectorOf(row), x, y };
    });
}

const SOLID_ALPHA = 0.95;

function sitsOnSolid(group: Element, row: Element): boolean {
  for (let node: Element | null = group; node !== null && node !== row; node = node.parentElement) {
    if (oklch(styleOf(node).backgroundColor).alpha >= SOLID_ALPHA) return true;
  }
  return false;
}

export function rowActionsViolation(context: InspectContext, index: number): Violation | undefined {
  const row = rowOf(index);
  if (row === null) return undefined;
  const { rowActions, ignore } = context.selectors;
  const group = row.querySelector(rowActions);
  if (group === null || opacityOf(group, row) < SHOWN_OPACITY || sitsOnSolid(group, row))
    return undefined;
  const cover = boxOf(group);
  const hit = textNodes(row, ignore).find((node) => {
    const parent = node.parentElement;
    if (parent === null || group.contains(parent)) return false;
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].some((rect) =>
      intersects(cover, { x: rect.x, y: rect.y, width: rect.width, height: rect.height }),
    );
  });
  if (hit === undefined) return undefined;
  const text = (hit.data.trim() || "text").slice(0, 40);
  return {
    rule: "table.row-actions",
    message: `Row actions cover "${text}"; keep the hovered group over empty padding`,
    selector: selectorOf(group),
    rect: cover,
    mark: markOf(group),
    detail: { text },
  };
}
