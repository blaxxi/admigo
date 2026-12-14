import type { Box, InspectContext } from "../shared.ts";
import {
  borderBox,
  bottom,
  boxOf,
  cardsIn,
  clips,
  concealed,
  hasBackground,
  hasBorder,
  innerBox,
  inkBox,
  intervalGaps,
  isCard,
  isInteractive,
  isInline,
  isShown,
  leaves,
  mainOf,
  oklch,
  selectorOf,
  shadowLayers,
  overlapsVertically,
  px,
  right,
  rowsOf,
  scrolls,
  shownAll,
  styleOf,
  textBox,
  textNodes,
  unionOf,
  visibleText,
} from "./dom.ts";
import type { Lint, Rule } from "./dom.ts";

const SHAPES = "path, rect, circle, ellipse, line, polyline, polygon, text";
export const CELLS = "th, td, [role=columnheader], [role=gridcell], [role=cell], [role=rowheader]";

function blockOf(node: Text): Element | undefined {
  let element = node.parentElement;
  while (element !== null && isInline(element)) element = element.parentElement;
  return element ?? undefined;
}

function intersects(a: Box, b: Box): boolean {
  return a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
}

function ellipsisBetween(from: Element | null, to: Element): boolean {
  for (let element = from; element !== null; element = element.parentElement) {
    const style = styleOf(element);
    if (style.textOverflow === "ellipsis" && style.overflowX !== "visible") return true;
    if (
      style.webkitLineClamp !== "none" &&
      style.webkitLineClamp !== "" &&
      style.overflowY !== "visible"
    )
      return true;
    if (element === to) return false;
  }
  return false;
}

function overflowText(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const node of textNodes(lint.root, ignore)) {
    const block = blockOf(node);
    const text = textBox(node);
    if (block === undefined || text === undefined) continue;
    if (block.closest("[contenteditable], input, textarea") !== null) continue;
    const fontSize = px(styleOf(block).fontSize);
    let container: Element | null = block;
    for (let depth = 0; container !== null && depth < 6; depth += 1) {
      const box = borderBox(container);
      const spillsX = right(text) > right(box) + 1 || text.x < box.x - 1;
      const spillsY = bottom(text) > bottom(box) + Math.max(2, fontSize * 0.5);
      const isOwnBox = container === block;
      if (spillsX || spillsY) {
        if (ellipsisBetween(node.parentElement, container)) break;
        if (scrolls(container, spillsX ? "x" : "y")) break;
        if (clips(container, spillsX ? "x" : "y") && !intersects(text, box)) break;
        if (isOwnBox || clips(container, spillsX ? "x" : "y")) {
          lint.report(
            "overflow.text",
            container,
            `"${node.data.trim().slice(0, 40)}" overflows its box`,
            {
              overflow: Math.round(Math.max(right(text) - right(box), bottom(text) - bottom(box))),
            },
          );
          break;
        }
      }
      if (clips(container, "x") && clips(container, "y")) break;
      container = container.parentElement;
    }
  }
}

function isAvatar(element: Element, context: InspectContext): boolean {
  if (element.matches(context.selectors.avatar)) return true;
  const box = boxOf(element);
  if (Math.abs(box.width - box.height) > 1 || box.width > 64 || box.width < 12) return false;
  return px(styleOf(element).borderTopLeftRadius) >= box.width / 2 - 1;
}

function avatarOverflow(lint: Lint): void {
  const { context } = lint;
  const candidates = shownAll(lint.root, "*", context.selectors.ignore).filter(
    (element) => isAvatar(element, context) && visibleText(element) !== "",
  );
  for (const avatar of candidates) {
    if (avatar.parentElement?.closest(context.selectors.avatar) != null) continue;
    const box = boxOf(avatar);
    const radius = box.width / 2;
    const margin = box.width * context.thresholds.avatarMarginShare;
    const center = { x: box.x + radius, y: box.y + box.height / 2 };
    const isCircle = px(styleOf(avatar).borderTopLeftRadius) >= radius - 0.5;
    for (const node of textNodes(avatar, context.selectors.ignore)) {
      const ink = inkBox(node);
      if (ink === undefined) continue;
      const corners = [
        [ink.x, ink.y],
        [right(ink), ink.y],
        [ink.x, bottom(ink)],
        [right(ink), bottom(ink)],
      ] as const;
      const outside = isCircle
        ? corners.some(([x, y]) => Math.hypot(x - center.x, y - center.y) > radius - margin)
        : ink.x < box.x + margin ||
          ink.y < box.y + margin ||
          right(ink) > right(box) - margin ||
          bottom(ink) > bottom(box) - margin;
      if (outside)
        lint.report(
          "overflow.avatar",
          avatar,
          `Initials "${node.data.trim()}" leave less than ${margin.toFixed(1)}px inside the avatar`,
          {
            inkWidth: Math.round(ink.width),
            size: Math.round(box.width),
          },
        );
    }
  }
}

function contentOf(card: Element, context: InspectContext, lineBoxes = false): Box | undefined {
  return unionOf(
    leaves(card, {
      ignore: context.selectors.ignore,
      stopAt: (element) => isCard(element, context),
      lineBoxes,
    }),
  );
}

const FILL_SLACK = 1;

function paddedInner(card: Element, context: InspectContext): Box {
  const inner = innerBox(card);
  const shown = [...card.children].filter((child) => isShown(child, context.selectors.ignore));
  const only = shown.length === 1 ? shown[0] : undefined;
  if (only === undefined || isCard(only, context)) return inner;
  const box = boxOf(only);
  const fills =
    Math.abs(box.y - inner.y) <= FILL_SLACK &&
    Math.abs(bottom(box) - bottom(inner)) <= FILL_SLACK &&
    Math.abs(box.x - inner.x) <= FILL_SLACK &&
    Math.abs(right(box) - right(inner)) <= FILL_SLACK;
  return fills ? paddedInner(only, context) : inner;
}

function voidCard(lint: Lint): void {
  const { context } = lint;
  const { cardFillHeight, cardFillWidth } = context.thresholds;
  for (const card of cardsIn(lint.root, context)) {
    const inner = paddedInner(card, context);
    if (inner.height < 24 || inner.width < 24) continue;
    const content = contentOf(card, context, true);
    if (content === undefined) {
      lint.report("void.card", card, "Card has no visible content");
      continue;
    }
    const heightShare = Math.min(bottom(content), bottom(inner)) - Math.max(content.y, inner.y);
    const widthShare = Math.min(right(content), right(inner)) - Math.max(content.x, inner.x);
    const height = heightShare / inner.height;
    const width = widthShare / inner.width;
    if (height < cardFillHeight)
      lint.report(
        "void.card",
        card,
        `Content fills ${Math.round(height * 100)}% of the card height`,
        {
          fill: Math.round(height * 100),
          threshold: Math.round(cardFillHeight * 100),
        },
      );
    else if (cardFillWidth > 0 && width < cardFillWidth)
      lint.report(
        "void.card",
        card,
        `Content fills ${Math.round(width * 100)}% of the card width`,
        {
          fill: Math.round(width * 100),
          threshold: Math.round(cardFillWidth * 100),
        },
      );
  }
}

const PAGE_STATES = "[data-slot=error-state], [data-slot=empty-state], [data-slot=empty]";

function dataRegionTop(main: Element, context: InspectContext): number | undefined {
  const regions = [
    ...shownAll(main, context.selectors.table, context.selectors.ignore),
    ...shownAll(main, context.selectors.chart, context.selectors.ignore),
    ...cardsIn(main, context),
    ...shownAll(main, "section", context.selectors.ignore).filter(
      (section) => section.closest(context.selectors.header) === null,
    ),
  ].filter((element) => element !== main && element.closest(PAGE_STATES) === null);
  const tops = regions.map((element) => boxOf(element).y);
  return tops.length === 0 ? undefined : Math.min(...tops);
}

function reportBands(
  lint: Lint,
  scope: Element,
  boxes: readonly Box[],
  limit: number,
  label: string,
): void {
  const max = lint.context.thresholds.maxBand;
  const intervals = boxes
    .filter((box) => box.y < limit)
    .map((box) => [box.y, Math.min(bottom(box), limit)] as const);
  if (intervals.length === 0) return;
  const reach = Math.max(...intervals.map(([, end]) => end));
  const all =
    limit === Number.POSITIVE_INFINITY ? intervals : [...intervals, [limit, limit] as const];
  for (const gap of intervalGaps(all)) {
    if (gap.end - gap.start <= max) continue;
    if (gap.start > reach + 0.5 && limit === Number.POSITIVE_INFINITY) continue;
    const box = boxOf(scope);
    lint.report(
      "void.band",
      { x: box.x, y: gap.start, width: box.width, height: gap.end - gap.start },
      `${Math.round(gap.end - gap.start)}px empty band ${label}`,
      {
        band: Math.round(gap.end - gap.start),
        max,
      },
    );
  }
}

function onlyState(main: Element, context: InspectContext): boolean {
  const { ignore } = context.selectors;
  return (
    main.querySelector("h1, [role=heading][aria-level='1']") === null &&
    shownAll(main, PAGE_STATES, ignore).length > 0
  );
}

function voidBand(lint: Lint): void {
  const { context } = lint;
  const { ignore } = context.selectors;
  const main = mainOf(context);
  if (main !== undefined && lint.root.contains(main) && !onlyState(main, context)) {
    const limit = dataRegionTop(main, context);
    if (limit !== undefined) {
      const boxes = leaves(main, {
        ignore,
        stopAt: (element) => isCard(element, context),
        lineBoxes: true,
      });
      reportBands(lint, main, boxes, limit, "in the page header");
    }
  }
  for (const zone of shownAll(
    lint.root,
    `${context.selectors.header}, ${context.selectors.toolbar}`,
    ignore,
  )) {
    reportBands(
      lint,
      zone,
      leaves(zone, { ignore, lineBoxes: true }),
      Number.POSITIVE_INFINITY,
      "between header or toolbar rows",
    );
  }
}

interface Layout {
  readonly container: Element;
  readonly children: Element[];
  readonly gap: number;
}

function layouts(lint: Lint, requireCards: boolean): Layout[] {
  const { context } = lint;
  const result: Layout[] = [];
  for (const container of shownAll(lint.root, "*", context.selectors.ignore)) {
    const style = styleOf(container);
    const isGrid = style.display === "grid" || style.display === "inline-grid";
    const isFlex = style.display === "flex" || style.display === "inline-flex";
    const wraps = isFlex && style.flexWrap !== "nowrap";
    const column = isFlex && style.flexDirection.startsWith("column");
    if (!isGrid && !wraps && !(isFlex && !column && requireCards) && !column) continue;
    const children = [...container.children].filter(
      (child) =>
        isShown(child, context.selectors.ignore) &&
        !["absolute", "fixed"].includes(styleOf(child).position),
    );
    if (children.length < 2) continue;
    const cards = children.filter((child) => isCard(child, context));
    if (column && cards.length < 2) continue;
    if (requireCards && cards.length < 2) continue;
    result.push({ container, children: requireCards ? cards : children, gap: px(style.rowGap) });
  }
  return result;
}

function gridGap(lint: Lint): void {
  for (const { container, children, gap } of layouts(lint, false)) {
    const rows = rowsOf(children, boxOf);
    rows.slice(1).forEach((row, index) => {
      const previous = rows[index];
      if (previous === undefined) return;
      const distance = row.top - previous.bottom;
      if (distance > gap + 1)
        lint.report(
          "void.grid-gap",
          container,
          `Rows are ${Math.round(distance)}px apart, the gap is ${Math.round(gap)}px`,
          {
            distance: Math.round(distance),
            gap: Math.round(gap),
          },
        );
    });
  }
}

function rowBottoms(lint: Lint): void {
  const tolerance = lint.context.thresholds.rowTolerance;
  for (const { children } of layouts(lint, true)) {
    for (const row of rowsOf(children, boxOf)) {
      if (row.items.length < 2) continue;
      const bottoms = row.items.map((item) => bottom(boxOf(item)));
      const lowest = Math.max(...bottoms);
      row.items.forEach((item, index) => {
        const difference = lowest - (bottoms[index] ?? lowest);
        if (difference > tolerance)
          lint.report(
            "grid.row-bottoms",
            item,
            `Card ends ${Math.round(difference)}px above its row`,
            {
              difference: Math.round(difference),
            },
          );
      });
    }
  }
}

function rowFill(lint: Lint): void {
  const tolerance = lint.context.thresholds.edgeTolerance;
  for (const { container, children } of layouts(lint, true)) {
    const style = styleOf(container);
    if (style.flexDirection.startsWith("column")) continue;
    const inner = innerBox(container);
    for (const row of rowsOf(children, boxOf)) {
      const span = unionOf(row.items.map(boxOf));
      if (span === undefined) continue;
      const unused = inner.width - span.width;
      if (unused > tolerance)
        lint.report(
          "grid.row-fill",
          {
            x: right(span),
            y: span.y,
            width: Math.max(1, right(inner) - right(span)),
            height: span.height,
          },
          `Card row leaves ${Math.round(unused)}px of the container empty`,
          {
            unused: Math.round(unused),
          },
        );
    }
  }
}

export function headerCells(table: Element): Element[] {
  const head =
    table.querySelector("thead tr, [role=row]:has([role=columnheader])") ??
    table.querySelector("tr, [role=row]");
  if (head === null || concealed(head)) return [];
  return [...head.children].filter((cell) => cell.matches(CELLS));
}

export function bodyRows(table: Element): Element[] {
  return [...table.querySelectorAll("tbody tr, [role=row]")].filter(
    (row) =>
      row.querySelector("th[scope=col], [role=columnheader]") === null &&
      row.closest("thead") === null,
  );
}

function columnEmpty(table: Element, index: number): boolean {
  const head = headerCells(table)[index];
  if (
    head !== undefined &&
    (visibleText(head) !== "" || head.querySelector("svg, input, img") !== null)
  )
    return false;
  return bodyRows(table)
    .slice(0, 10)
    .every((row) => {
      const cell = [...row.children].filter((child) => child.matches(CELLS))[index];
      return (
        cell === undefined ||
        (visibleText(cell) === "" && cell.querySelector("svg, input, img") === null)
      );
    });
}

function pinned(table: Element, index: number): boolean {
  return bodyRows(table)
    .slice(0, 10)
    .some(
      (row) =>
        styleOf([...row.children].filter((child) => child.matches(CELLS))[index] ?? row)
          .position === "sticky",
    );
}

function containerOf(element: Element, context: InspectContext): Element | undefined {
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    if (parent.matches(context.selectors.panel) || isCard(parent, context)) return parent;
  }
  return undefined;
}

export function topTables(lint: Lint): Element[] {
  const { table } = lint.context.selectors;
  return shownAll(lint.root, table, lint.context.selectors.ignore).filter(
    (element) => element.parentElement?.closest(table) == null,
  );
}

function scrollsSideways(table: Element): boolean {
  for (let parent = table.parentElement; parent !== null; parent = parent.parentElement) {
    if (scrolls(parent, "x")) return parent.scrollWidth > parent.clientWidth + 1;
  }
  return false;
}

function panelEdge(container: Element, table: Box, context: InspectContext): number {
  const beside = shownAll(container, "aside", context.selectors.ignore)
    .map(boxOf)
    .filter((box) => box.x >= right(table) - 1 && overlapsVertically(box, table));
  return Math.min(right(innerBox(container)), ...beside.map((box) => box.x));
}

function fillTable(lint: Lint): void {
  const { context } = lint;
  for (const table of topTables(lint)) {
    const cells = headerCells(table);
    if (cells.length === 0) continue;
    let last = cells.length - 1;
    while (last > 0 && columnEmpty(table, last)) last -= 1;
    const filler = cells
      .slice(last + 1)
      .filter((_, offset) => !pinned(table, last + 1 + offset))
      .reduce((sum, cell) => sum + boxOf(cell).width, 0);
    if (filler > context.thresholds.fillerColumnMax)
      lint.report("fill.table", table, `Empty filler column takes ${Math.round(filler)}px`, {
        filler: Math.round(filler),
      });
    if (scrollsSideways(table)) continue;
    const container = containerOf(table, context);
    let edge = cells.length - 1;
    while (edge > last && !pinned(table, edge)) edge -= 1;
    const lastCell = cells[edge];
    if (container === undefined || lastCell === undefined) continue;
    const gap = panelEdge(container, boxOf(table), context) - right(boxOf(lastCell));
    if (gap > context.thresholds.edgeTolerance + filler)
      lint.report(
        "fill.table",
        table,
        `Last column ends ${Math.round(gap)}px before the panel edge`,
        { gap: Math.round(gap) },
      );
  }
}

const IDENTIFIER = /^#\d{1,12}$/u;
const ID_HEADER = /^(id|#)$|\bid$/iu;
const ID_SAMPLE = 20;
const ID_MIN_ROWS = 3;

function shownText(cell: Element): string {
  return textNodes(cell, "[data-visual-lint-ignore]")
    .map((node) => node.data.trim())
    .join("");
}

function isIdColumn(table: Element, index: number, head: Element): boolean {
  const texts = bodyRows(table)
    .slice(0, ID_SAMPLE)
    .map((row) => [...row.children].filter((child) => child.matches(CELLS))[index])
    .map((cell) => (cell === undefined ? "" : shownText(cell)))
    .filter((text) => text !== "");
  if (texts.length < ID_MIN_ROWS) return false;
  const label = visibleText(head);
  return texts.every(
    (text) => IDENTIFIER.test(text) || (ID_HEADER.test(label) && /^\d{1,12}$/u.test(text)),
  );
}

function idWidth(lint: Lint): void {
  const { context } = lint;
  for (const table of topTables(lint)) {
    headerCells(table).forEach((head, index) => {
      const width = boxOf(head).width;
      if (width <= context.thresholds.idColumnMax || !isIdColumn(table, index, head)) return;
      lint.report(
        "table.id-width",
        head,
        `Identifier column is ${Math.round(width)}px wide; keep it at ${context.thresholds.idColumnMax}px or less`,
        { width: Math.round(width) },
      );
    });
  }
}

const REGION_HEADERS = "header, [data-slot$=header], [data-slot=toolbar]";
const HEADER_MIN = 28;
const HEADER_MAX = 64;
const SAME_ROW = 4;
const HAIRLINE_TOLERANCE = 0.5;

interface Hairline {
  readonly element: Element;
  readonly top: number;
  readonly line: number;
  readonly box: Box;
}

function hairlineOf(element: Element): Hairline | undefined {
  const style = styleOf(element);
  if (px(style.borderBottomWidth) <= 0 || style.borderBottomStyle === "none") return undefined;
  const box = boxOf(element);
  if (box.height < HEADER_MIN || box.height > HEADER_MAX || box.width === 0) return undefined;
  return { element, top: box.y, line: box.y + box.height, box };
}

function headerHairlines(lint: Lint): void {
  const lines = shownAll(lint.root, REGION_HEADERS, lint.context.selectors.ignore).flatMap(
    (element) => {
      const line = hairlineOf(element);
      return line === undefined ? [] : [line];
    },
  );
  const reported = new Set<Element>();
  for (const left of lines) {
    for (const other of lines) {
      if (other === left || reported.has(other.element) || reported.has(left.element)) continue;
      if (left.box.x + left.box.width > other.box.x + 1) continue;
      if (Math.abs(left.top - other.top) > SAME_ROW) continue;
      if (Math.abs(other.box.x - (left.box.x + left.box.width)) > SAME_ROW) continue;
      const gap = Math.abs(left.line - other.line);
      if (gap <= HAIRLINE_TOLERANCE) continue;
      reported.add(other.element);
      lint.report(
        "header.hairline",
        other.element,
        `Bottom hairline sits ${gap.toFixed(1)}px off the header beside it`,
        { gap: Math.round(gap * 10) / 10 },
      );
    }
  }
}

const RAIL_MIN_HEIGHT = 120;
const RAIL_TOLERANCE = 1;

function railHeights(lint: Lint): void {
  for (const rail of shownAll(lint.root, "aside", lint.context.selectors.ignore)) {
    const style = styleOf(rail);
    const ruled = px(style.borderInlineStartWidth) > 0 || px(style.borderInlineEndWidth) > 0;
    const parent = rail.parentElement;
    if (!ruled || parent === null || style.position === "absolute" || style.position === "fixed")
      continue;
    const box = boxOf(rail);
    if (box.height < RAIL_MIN_HEIGHT && box.height > 0) continue;
    const inner = innerBox(parent);
    const short = inner.y + inner.height - (box.y + box.height);
    if (short > RAIL_TOLERANCE && inner.height - box.height > RAIL_TOLERANCE)
      lint.report(
        "rail.full-height",
        rail,
        `Rail hairline stops ${Math.round(short)}px before the bottom of its container`,
        { short: Math.round(short) },
      );
  }
}

const INSET_TOLERANCE = 1;

function symmetricInsets(lint: Lint): void {
  for (const column of shownAll(lint.root, "[data-panel]", lint.context.selectors.ignore)) {
    const siblings = [...(column.parentElement?.children ?? [])];
    if (
      siblings.some(
        (sibling) => sibling.matches("aside") && isShown(sibling, lint.context.selectors.ignore),
      )
    )
      continue;
    const blocks = [...column.children].filter(
      (child) => isShown(child, lint.context.selectors.ignore) && !isInline(child),
    );
    const content = unionOf(blocks.map(boxOf).filter((box) => box.width > 0));
    if (content === undefined) continue;
    const box = boxOf(column);
    const left = content.x - box.x;
    const rightGap = right(box) - right(content);
    if (Math.abs(left - rightGap) > INSET_TOLERANCE)
      lint.report(
        "inset.symmetric",
        column,
        `Content starts ${Math.round(left)}px from the left but ends ${Math.round(rightGap)}px from the right`,
        { left: Math.round(left), right: Math.round(rightGap) },
      );
  }
}

interface Edge {
  readonly element: Element;
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

const DOUBLE_MIN = 0.5;
const DOUBLE_MAX = 3;
const DOUBLE_OVERLAP = 0.5;

function clipOf(element: Element): Box | undefined {
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    const style = styleOf(parent);
    if (style.overflowX !== "visible" || style.overflowY !== "visible") return boxOf(parent);
  }
  return undefined;
}

const SCROLLING = new Set(["auto", "scroll"]);

function crosses(box: Box, port: Box): boolean {
  return (
    box.y < port.y - DOUBLE_MIN ||
    box.y + box.height > port.y + port.height + DOUBLE_MIN ||
    box.x < port.x - DOUBLE_MIN ||
    box.x + box.width > port.x + port.width + DOUBLE_MIN
  );
}

function restsOnEnd(box: Box, port: Box): boolean {
  return box.y + box.height >= port.y + port.height - DOUBLE_MAX - DOUBLE_MIN;
}

function cutByScroll(element: Element, box: Box): boolean {
  const chain: Box[] = [box];
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    const style = styleOf(parent);
    if (SCROLLING.has(style.overflowY) || SCROLLING.has(style.overflowX)) {
      const port = boxOf(parent);
      const more = parent.scrollTop + parent.clientHeight < parent.scrollHeight - 1;
      if (chain.some((link) => crosses(link, port) || (more && restsOnEnd(link, port))))
        return true;
      chain.push(port);
      continue;
    }
    if (
      parent.tagName === "TR" ||
      parent.tagName === "LI" ||
      parent.getAttribute("role") === "listitem"
    )
      chain.push(boxOf(parent));
  }
  return false;
}

function inside(value: number, from: number, to: number): boolean {
  return value > from + DOUBLE_MIN && value < to - DOUBLE_MIN;
}

function circular(style: CSSStyleDeclaration, box: Box): boolean {
  return (
    Math.abs(box.width - box.height) <= 1 &&
    px(style.borderTopLeftRadius) >= box.width / 2 - DOUBLE_MIN
  );
}

function edgesOf(element: Element): { readonly across: Edge[]; readonly down: Edge[] } {
  const style = styleOf(element);
  const box = boxOf(element);
  const clip = clipOf(element);
  const across: Edge[] = [];
  const down: Edge[] = [];
  const ruled = (width: string, kind: string, color: string) =>
    px(width) > 0 && kind !== "none" && kind !== "hidden" && oklch(color).alpha > 0.02;
  if (box.width === 0 || box.height === 0 || circular(style, box) || cutByScroll(element, box))
    return { across, down };
  const seenY = (at: number) =>
    clip === undefined || inside(at, clip.y - 1, clip.y + clip.height + 1);
  const seenX = (at: number) =>
    clip === undefined || inside(at, clip.x - 1, clip.x + clip.width + 1);
  const top = box.y;
  const bottomLine = box.y + box.height;
  const left = box.x;
  const rightLine = box.x + box.width;
  if (ruled(style.borderTopWidth, style.borderTopStyle, style.borderTopColor) && seenY(top))
    across.push({ element, at: top, from: left, to: rightLine });
  if (
    ruled(style.borderBottomWidth, style.borderBottomStyle, style.borderBottomColor) &&
    seenY(bottomLine)
  )
    across.push({ element, at: bottomLine, from: left, to: rightLine });
  if (ruled(style.borderLeftWidth, style.borderLeftStyle, style.borderLeftColor) && seenX(left))
    down.push({ element, at: left, from: top, to: bottomLine });
  if (
    ruled(style.borderRightWidth, style.borderRightStyle, style.borderRightColor) &&
    seenX(rightLine)
  )
    down.push({ element, at: rightLine, from: top, to: bottomLine });
  return { across, down };
}

function visibleEdge(edge: Edge, across: boolean): boolean {
  const middle = (edge.from + edge.to) / 2;
  const x = across ? middle : edge.at - DOUBLE_MIN;
  const y = across ? edge.at - DOUBLE_MIN : middle;
  const top = document.elementFromPoint(x, y);
  return (
    top !== null &&
    (top === edge.element || edge.element.contains(top) || top.contains(edge.element))
  );
}

function doubled(edges: Edge[], lint: Lint, reported: Set<Element>): void {
  const sorted = [...edges].sort((left, right) => left.at - right.at);
  for (let index = 0; index < sorted.length; index += 1) {
    const edge = sorted[index];
    if (edge === undefined) continue;
    for (let next = index + 1; next < sorted.length; next += 1) {
      const other = sorted[next];
      if (other === undefined) continue;
      const gap = other.at - edge.at;
      if (gap > DOUBLE_MAX) break;
      if (gap < DOUBLE_MIN || other.element === edge.element) continue;
      const overlap = Math.min(edge.to, other.to) - Math.max(edge.from, other.from);
      const shorter = Math.min(edge.to - edge.from, other.to - other.from);
      if (shorter <= 0 || overlap / shorter < DOUBLE_OVERLAP || reported.has(other.element))
        continue;
      reported.add(other.element);
      lint.report(
        "border.double",
        other.element,
        `Two parallel hairlines ${gap.toFixed(1)}px apart`,
        { gap: Math.round(gap * 10) / 10 },
      );
    }
  }
}

function doubleBorders(lint: Lint): void {
  const across: Edge[] = [];
  const down: Edge[] = [];
  for (const element of shownAll(lint.root, "*", lint.context.selectors.ignore)) {
    const edges = edgesOf(element);
    across.push(...edges.across);
    down.push(...edges.down);
  }
  const reported = new Set<Element>();
  doubled(
    across.filter((edge) => visibleEdge(edge, true)),
    lint,
    reported,
  );
  doubled(
    down.filter((edge) => visibleEdge(edge, false)),
    lint,
    reported,
  );
}

function painted(shape: Element): boolean {
  const style = styleOf(shape);
  const fill =
    style.fill !== "none" && px(style.fillOpacity) > 0 && !style.fill.includes("rgba(0, 0, 0, 0)");
  const stroke =
    style.stroke !== "none" && px(style.strokeWidth) > 0 && px(style.strokeOpacity) > 0;
  return (fill || stroke) && style.opacity !== "0";
}

export function chartsIn(lint: Lint): Element[] {
  const { context } = lint;
  const explicit = shownAll(lint.root, context.selectors.chart, context.selectors.ignore);
  const svgs = shownAll(lint.root, "svg", context.selectors.ignore).filter((svg) => {
    if (svg.parentElement?.closest("svg") != null) return false;
    if (svg.closest("button, a, [role=button], table, [role=grid]") !== null) return false;
    const box = boxOf(svg);
    return box.width >= 120 && box.height >= 60 && svg.querySelectorAll(SHAPES).length >= 3;
  });
  return [...explicit, ...svgs.filter((svg) => !explicit.some((chart) => chart.contains(svg)))];
}

function inkOf(chart: Element): Box | undefined {
  return unionOf(
    [...chart.querySelectorAll(SHAPES)]
      .filter(painted)
      .map(boxOf)
      .filter((box) => box.width > 0 || box.height > 0),
  );
}

function fillChart(lint: Lint): void {
  const { context } = lint;
  for (const chart of chartsIn(lint)) {
    const card = containerOf(chart, context);
    if (card === undefined || card.matches(context.selectors.panel)) continue;
    let block: Element = chart;
    while (block.parentElement !== null && block.parentElement !== card)
      block = block.parentElement;
    const ink = inkOf(chart);
    const legend = leaves(block, {
      ignore: context.selectors.ignore,
      stopAt: (element) => element === chart,
    });
    const span = unionOf([
      ...(ink === undefined ? [] : [ink]),
      ...legend.filter((box) => !overlapsChart(box, boxOf(chart))),
    ]);
    const inner = innerBox(card);
    if (span === undefined || inner.width === 0) continue;
    const share = span.width / inner.width;
    if (share < context.thresholds.chartFill)
      lint.report(
        "fill.chart",
        chart,
        `Chart and legend span ${Math.round(share * 100)}% of the card width`,
        {
          fill: Math.round(share * 100),
          threshold: Math.round(context.thresholds.chartFill * 100),
        },
      );
  }
}

function overlapsChart(box: Box, chart: Box): boolean {
  return (
    box.x >= chart.x - 0.5 &&
    right(box) <= right(chart) + 0.5 &&
    box.y >= chart.y - 0.5 &&
    bottom(box) <= bottom(chart) + 0.5
  );
}

function arcRadii(path: Element): number[] {
  const d = path.getAttribute("d") ?? "";
  const radii = [...d.matchAll(/[Aa]\s*([\d.]+)[\s,]+([\d.]+)/g)].map((match) =>
    Math.round(Number(match[1])),
  );
  return [...new Set(radii)];
}

function concentricRings(lint: Lint): void {
  for (const chart of chartsIn(lint)) {
    const ringRadii = new Set<string>();
    const sectorPairs = new Set<string>();
    for (const shape of chart.querySelectorAll("circle, path")) {
      if (!painted(shape)) continue;
      const style = styleOf(shape);
      const stroked = style.stroke !== "none" && px(style.strokeWidth) >= 2;
      const filled = style.fill !== "none" && !style.fill.includes("rgba(0, 0, 0, 0)");
      if (shape.tagName.toLowerCase() === "circle") {
        if (stroked && !filled) {
          const box = boxOf(shape);
          ringRadii.add(
            `${Math.round(box.x + box.width / 2)},${Math.round(box.y + box.height / 2)},${Math.round(box.width / 2)}`,
          );
        }
        continue;
      }
      const radii = arcRadii(shape);
      if (stroked && !filled && radii.length === 1) ringRadii.add(`r${radii[0]}`);
      if (filled && radii.length === 2) sectorPairs.add(radii.sort((a, b) => a - b).join("-"));
    }
    const centers = new Map<string, number>();
    for (const key of ringRadii) {
      const center = key.startsWith("r") ? "path" : key.split(",").slice(0, 2).join(",");
      centers.set(center, (centers.get(center) ?? 0) + 1);
    }
    const rings = Math.max(0, ...centers.values());
    if (rings >= 2 || sectorPairs.size >= 2)
      lint.report(
        "chart.concentric-rings",
        chart,
        "Concentric rings make part-of-whole values hard to compare; use a donut, bar or stacked bar",
        {
          rings: Math.max(rings, sectorPairs.size),
        },
      );
  }
}

const START_EDGES: readonly string[] = ["left"];
const HIGHLIGHTS = "[role=option], [role=row], [role=treeitem], [role=menuitem]";

function blendsIn(element: Element): boolean {
  const own = styleOf(element).backgroundColor;
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    if (hasBackground(parent)) return styleOf(parent).backgroundColor === own;
  }
  return false;
}

const SIDEWAYS = "[data-scroll=sideways]";

function firstLeafLeft(element: Element, ignore: string, controls: boolean): number | undefined {
  const frames = shownAll(element, SIDEWAYS, ignore);
  const pins = frames
    .flatMap((frame) => shownAll(frame, "*", ignore))
    .filter((child) => styleOf(child).position === "sticky");
  const covered = (child: Element): boolean => {
    const frame = frames.find((candidate) => candidate !== child && candidate.contains(child));
    if (frame === undefined) return false;
    const box = boxOf(child);
    if (box.x < boxOf(frame).x - 1) return true;
    return pins.some((pin) => {
      if (pin.contains(child) || child.contains(pin)) return false;
      const shield = boxOf(pin);
      return overlapsVertically(shield, box) && box.x >= shield.x - 1 && box.x < right(shield);
    });
  };
  const painted = shownAll(element, "*", ignore)
    .filter(
      (child) =>
        !covered(child) &&
        ((hasBackground(child) && !blendsIn(child) && !child.matches(HIGHLIGHTS)) ||
          hasBorder(child, START_EDGES) ||
          (controls && isInteractive(child))),
    )
    .map(boxOf);
  const boxes = [...leaves(element, { ignore, scrollers: false, skip: covered }), ...painted];
  return boxes.length === 0 ? undefined : Math.min(...boxes.map((box) => box.x));
}

const TITLE_ROW_DEPTH = 2;

function isRow(element: Element): boolean {
  const style = styleOf(element);
  return style.display.includes("flex") && !style.flexDirection.startsWith("column");
}

function titleRow(title: Element, main: Element): Element {
  let node = title;
  for (let depth = 0; depth < TITLE_ROW_DEPTH; depth += 1) {
    const parent = node.parentElement;
    if (parent === null || parent === main) return title;
    if (isRow(parent)) return parent;
    if (styleOf(parent).display !== "flex") return title;
    node = parent;
  }
  return title;
}

const END_ALIGNED = 24;
const MEDIA = "img, picture, video, canvas";

function mediaBeside(
  main: Element,
  row: Box,
  left: number | undefined,
  ignore: string,
): number | undefined {
  if (left === undefined) return undefined;
  const beside = shownAll(main, MEDIA, ignore)
    .map(boxOf)
    .filter((box) => right(box) <= left && overlapsVertically(box, row));
  return Math.min(left, ...beside.map((box) => box.x));
}

function framed(element: Element): boolean {
  return (
    element.matches("section") &&
    (hasBorder(element, START_EDGES) || (hasBackground(element) && !blendsIn(element)))
  );
}

function overflowsSideways(element: Element): boolean {
  return scrolls(element, "x") && element.scrollWidth > element.clientWidth + 1;
}

function atScrollStart<T>(element: Element, strip: boolean, measure: () => T): T {
  if (!strip || element.scrollLeft === 0) return measure();
  const saved = element.scrollLeft;
  element.scrollLeft = 0;
  try {
    return measure();
  } finally {
    element.scrollLeft = saved;
  }
}

function insetAlign(lint: Lint): void {
  const { context } = lint;
  const { ignore, breadcrumbs, toolbar, header } = context.selectors;
  const main = mainOf(context);
  if (main === undefined) return;
  const blocks: { name: string; element: Element }[] = [];
  const add = (name: string, element: Element | undefined): void => {
    if (element !== undefined && element.closest(breadcrumbs) === null)
      blocks.push({ name, element });
  };
  const title = shownAll(main, "h1, [role=heading][aria-level='1']", ignore).find(
    (heading) => heading.closest("aside") === null,
  );
  if (title !== undefined) add("title", titleRow(title, main));
  add("tabs", shownAll(main, "[role=tablist]", ignore)[0]);
  add(
    "toolbar",
    shownAll(main, toolbar, ignore).find((candidate) => candidate.closest("form") === null),
  );
  const table = shownAll(main, context.selectors.table, ignore).find((candidate) => {
    if (candidate.closest("aside, [data-slot=dashboard-cell]") !== null) return false;
    const holder = containerOf(candidate, context);
    return holder === undefined || holder === main || holder.matches(context.selectors.panel);
  });
  const firstHead =
    table === undefined
      ? undefined
      : headerCells(table).find(
          (cell) => visibleText(cell) !== "" || cell.querySelector("input, svg") !== null,
        );
  add("first column", firstHead);
  add(
    "first section",
    shownAll(main, "section", ignore).find(
      (section) =>
        section.parentElement?.closest("section") == null &&
        section.closest(header) === null &&
        section.closest("aside") === null &&
        section.querySelector("canvas") === null &&
        containerOf(section, context)?.matches(context.selectors.panel) !== false,
    ),
  );
  add(
    "footer",
    shownAll(main, "footer, [data-slot$=footer]", ignore).find(
      (footer) => footer.closest("[data-slot=sidebar]") === null,
    ),
  );
  const placed: { name: string; box: Box; left: number }[] = [];
  for (const { name, element } of blocks) {
    const box = boxOf(element);
    if (placed.some((other) => overlapsVertically(other.box, box))) continue;
    const strip = overflowsSideways(element);
    const own = framed(element)
      ? box.x
      : atScrollStart(element, strip, () =>
          firstLeafLeft(element, ignore, name === "toolbar" || name === "tabs"),
        );
    const left = name === "title" ? mediaBeside(main, box, own, ignore) : own;
    const end = Math.max(...leaves(element, { ignore }).map(right), left ?? -Infinity);
    const trailing = !strip && left !== undefined && left - box.x > right(box) - end + END_ALIGNED;
    if (left !== undefined && !trailing) placed.push({ name, box, left });
  }
  const reference = placed[0];
  if (reference === undefined) return;
  for (const block of placed.slice(1)) {
    const offset = block.left - reference.left;
    if (Math.abs(offset) > context.thresholds.insetTolerance)
      lint.report(
        "inset.align",
        {
          x: Math.min(block.left, reference.left),
          y: block.box.y,
          width: Math.max(1, Math.abs(offset)),
          height: block.box.height,
        },
        `${block.name} starts ${Math.round(offset)}px from the ${reference.name}`,
        {
          offset: Math.round(offset * 10) / 10,
        },
      );
  }
}

interface Spread {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

function shadowSpread(shadow: string): Spread {
  const spread = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const { x, y, blur, size, inset } of shadowLayers(shadow)) {
    const reach = blur + size;
    if (inset || (reach <= 0 && x === 0 && y === 0)) continue;
    spread.top = Math.max(spread.top, reach - y);
    spread.bottom = Math.max(spread.bottom, reach + y);
    spread.left = Math.max(spread.left, reach - x);
    spread.right = Math.max(spread.right, reach + x);
  }
  return spread;
}

function paintedBox(element: Element): Box | undefined {
  const style = styleOf(element);
  const outline =
    style.outlineStyle !== "none" && oklch(style.outlineColor).alpha > 0.05
      ? px(style.outlineWidth) + px(style.outlineOffset)
      : 0;
  const ring = shadowSpread(style.boxShadow);
  const rounded = px(style.borderTopLeftRadius) > 0 && hasBackground(element);
  if (
    !hasBorder(element) &&
    outline <= 0 &&
    ring.top + ring.right + ring.bottom + ring.left <= 0 &&
    !rounded
  )
    return undefined;
  const box = boxOf(element);
  const grow = Math.max(0, outline);
  return {
    x: box.x - Math.max(grow, ring.left),
    y: box.y - Math.max(grow, ring.top),
    width: box.width + Math.max(grow, ring.left) + Math.max(grow, ring.right),
    height: box.height + Math.max(grow, ring.top) + Math.max(grow, ring.bottom),
  };
}

function paintsSide(element: Element, side: "left" | "right" | "top" | "bottom"): boolean {
  const style = styleOf(element);
  const outlined = style.outlineStyle !== "none" && oklch(style.outlineColor).alpha > 0.05;
  const rounded = px(style.borderTopLeftRadius) > 0 && hasBackground(element);
  return (
    outlined || rounded || shadowSpread(style.boxShadow)[side] > 0 || hasBorder(element, [side])
  );
}

function clipBoxOf(ancestor: Element): { box: Box; x: boolean; y: boolean } | undefined {
  const style = styleOf(ancestor);
  const clipPath = style.clipPath !== "none";
  const scrollsX = scrolls(ancestor, "x") && ancestor.scrollWidth > ancestor.clientWidth + 1;
  const scrollsY = scrolls(ancestor, "y") && ancestor.scrollHeight > ancestor.clientHeight + 1;
  const x = clipPath || (clips(ancestor, "x") && !scrollsX);
  const y = clipPath || (clips(ancestor, "y") && !scrollsY);
  if (!x && !y) return undefined;
  const box =
    ancestor === document.documentElement || ancestor === document.body
      ? { x: 0, y: 0, width: innerWidth, height: innerHeight }
      : clipPath
        ? boxOf(ancestor)
        : borderBox(ancestor);
  return { box, x, y };
}

function isDecoration(element: Element): boolean {
  return (
    !hasBackground(element) &&
    visibleText(element) === "" &&
    !element.matches("input, select, textarea, button, img, svg, [role=img]") &&
    element.querySelector("input, select, textarea, img, svg") === null
  );
}

function clippedBorders(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const element of shownAll(lint.root, "*", ignore)) {
    if (element === document.body || element === document.documentElement) continue;
    if (isDecoration(element)) continue;
    const painted = paintedBox(element);
    if (painted === undefined) continue;
    const own = boxOf(element);
    let scrolledX = false;
    let scrolledY = false;
    for (
      let ancestor = element.parentElement;
      ancestor !== null;
      ancestor = ancestor.parentElement
    ) {
      const found = clipBoxOf(ancestor);
      const clip =
        found === undefined
          ? undefined
          : { ...found, x: found.x && !scrolledX, y: found.y && !scrolledY };
      if (scrolls(ancestor, "x") && ancestor.scrollWidth > ancestor.clientWidth + 1)
        scrolledX = true;
      if (scrolls(ancestor, "y") && ancestor.scrollHeight > ancestor.clientHeight + 1)
        scrolledY = true;
      if (clip === undefined || (!clip.x && !clip.y)) continue;
      const { box } = clip;
      const visible =
        own.x < right(box) && box.x < right(own) && own.y < bottom(box) && box.y < bottom(own);
      if (!visible) break;
      const sides = [
        ["left", clip.x ? box.x - painted.x : 0],
        ["right", clip.x ? right(painted) - right(box) : 0],
        ["top", clip.y ? box.y - painted.y : 0],
        ["bottom", clip.y ? bottom(painted) - bottom(box) : 0],
      ] as const;
      const cut = sides.filter(([side, amount]) => amount > 0.5 && paintsSide(element, side));
      if (cut.length > 0) {
        lint.report(
          "clip.border",
          element,
          `Border, ring or rounded edge is clipped by ${selectorOf(ancestor).split(" > ").slice(-2).join(" > ")} (${cut.map(([side, amount]) => `${side} ${Math.round(amount * 10) / 10}px`).join(", ")})`,
          {
            ancestor: selectorOf(ancestor),
            ...Object.fromEntries(
              cut.map(([side, amount]) => [side, Math.round(amount * 10) / 10]),
            ),
          },
        );
        break;
      }
    }
  }
}

function glyphClipper(node: Text, ink: Box): Element | undefined {
  for (
    let ancestor = node.parentElement;
    ancestor !== null && ancestor !== document.body;
    ancestor = ancestor.parentElement
  ) {
    if (scrolls(ancestor, "y")) return undefined;
    if (!clips(ancestor, "y")) continue;
    const box = borderBox(ancestor);
    if (ink.y >= box.y - 0.5 && bottom(ink) <= bottom(box) + 0.5) return undefined;
    return intersects(ink, box) ? ancestor : undefined;
  }
  return undefined;
}

function clippedGlyphs(lint: Lint): void {
  const reported = new Set<Element>();
  for (const node of textNodes(lint.root, lint.context.selectors.ignore)) {
    const ink = inkBox(node);
    if (ink === undefined) continue;
    const clipper = glyphClipper(node, ink);
    if (clipper === undefined || reported.has(clipper)) continue;
    reported.add(clipper);
    const box = borderBox(clipper);
    const cut = Math.max(box.y - ink.y, bottom(ink) - bottom(box));
    lint.report(
      "clip.glyph",
      clipper,
      `Glyphs of "${node.data.trim().slice(0, 40)}" are cut by ${Math.round(cut * 10) / 10}px`,
      { cut: Math.round(cut * 10) / 10 },
    );
  }
}

const SIDEWAYS_ALLOWED = "table, [role=grid], [role=table], [role=treegrid]";
const SIDEWAYS_STRIPS = "[role=toolbar], [role=tablist], nav, [data-scroll=sideways]";

function regionScroll(lint: Lint): void {
  for (const region of shownAll(lint.root, "*", lint.context.selectors.ignore)) {
    const overflow = styleOf(region).overflowX;
    if (overflow !== "auto" && overflow !== "scroll") continue;
    if (region.matches(SIDEWAYS_STRIPS) || region.querySelector(SIDEWAYS_ALLOWED) !== null)
      continue;
    const extra = region.scrollWidth - region.clientWidth;
    if (extra > 1)
      lint.report("scroll.region", region, `This region scrolls sideways by ${extra}px`, {
        overflow: extra,
      });
  }
}

const VIEWPORT_SLACK = 1;

function offscreenDialogs(lint: Lint): void {
  const { dialog, ignore } = lint.context.selectors;
  const own = lint.root.matches(dialog) && isShown(lint.root, ignore) ? [lint.root] : [];
  for (const element of [...own, ...shownAll(lint.root, dialog, ignore)]) {
    const box = boxOf(element);
    const above = Math.round(-box.y);
    const below = Math.round(bottom(box) - innerHeight);
    const before = Math.round(-box.x);
    const after = Math.round(right(box) - innerWidth);
    const past = Math.max(above, below, before, after);
    if (past <= VIEWPORT_SLACK) continue;
    lint.report(
      "overflow.dialog",
      element,
      `The dialog is ${String(Math.round(box.height))}px tall and extends ${String(past)}px past the viewport`,
      { overflow: past },
    );
  }
}

function pageScroll(lint: Lint): void {
  const scroller = document.scrollingElement ?? document.documentElement;
  const { pageScrollMinWidth } = lint.context.thresholds;
  const extraX = scroller.scrollWidth - scroller.clientWidth;
  if (extraX > 1)
    lint.report(
      "scroll.page",
      { x: 0, y: 0, width: innerWidth, height: innerHeight },
      `The page scrolls sideways by ${extraX}px`,
      { overflow: extraX },
    );
  const extraY = scroller.scrollHeight - scroller.clientHeight;
  if (innerWidth >= pageScrollMinWidth && extraY > 1)
    lint.report(
      "scroll.page",
      { x: 0, y: 0, width: innerWidth, height: innerHeight },
      `The page body scrolls by ${extraY}px`,
      { overflow: extraY },
    );
}

function frames(count: number): Promise<void> {
  return new Promise((resolve) => {
    let left = count;
    const tick = (): void => {
      left -= 1;
      if (left <= 0) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function scrollersOf(element: Element): Element[] {
  const scrollers: Element[] = [];
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    if (scrolls(parent, "y") && parent.scrollHeight > parent.clientHeight + 1)
      scrollers.push(parent);
  }
  const page = document.scrollingElement;
  if (page !== null && !scrollers.includes(page) && page.scrollHeight > page.clientHeight + 1)
    scrollers.push(page);
  return scrollers;
}

function reveal(table: Element, scrollers: readonly Element[]): void {
  for (const scroller of scrollers) {
    const limit =
      scroller === document.scrollingElement
        ? innerHeight
        : Math.min(bottom(boxOf(scroller)) - px(styleOf(scroller).borderBottomWidth), innerHeight);
    const overshoot = bottom(boxOf(table)) - limit;
    if (overshoot > 0) scroller.scrollTop += overshoot;
  }
}

function clickAway(element: Element): boolean {
  if (element.getAttribute("role") !== "presentation" || element.children.length > 0) return false;
  const box = boxOf(element);
  return (
    !hasBackground(element) &&
    !hasBorder(element) &&
    box.x <= 0 &&
    box.y <= 0 &&
    right(box) >= innerWidth &&
    bottom(box) >= innerHeight
  );
}

function visibleAt(element: Element, x: number, y: number): boolean {
  if (y < 0 || y >= innerHeight || x < 0 || x >= innerWidth) return false;
  const hit = document.elementsFromPoint(x, y).find((candidate) => !clickAway(candidate));
  return hit !== undefined && (element === hit || element.contains(hit));
}

function probePoint(row: Element): { x: number; y: number; top: number } {
  const cell = [...row.children].find((child) => visibleText(child) !== "") ?? row;
  const box = boxOf(cell);
  return { x: box.x + Math.min(box.width / 2, 24), y: bottom(boxOf(row)) - 2, top: box.y + 2 };
}

async function listScroll(lint: Lint): Promise<void> {
  for (const table of topTables(lint)) {
    const rows = bodyRows(table);
    if (rows.length === 0) continue;
    const head = table.querySelector("thead tr, [role=row]:has([role=columnheader])");
    const scrollers = scrollersOf(table);
    const saved = scrollers.map((scroller) => scroller.scrollTop);
    if (scrollers.length > 0) {
      for (let round = 0; round < 3; round += 1) {
        reveal(table, scrollers);
        await frames(2);
      }
    }
    const lastRow = bodyRows(table).at(-1);
    if (lastRow !== undefined) {
      const point = probePoint(lastRow);
      if (!visibleAt(lastRow, point.x, point.y))
        lint.report(
          "scroll.list",
          lastRow,
          scrollers.length === 0
            ? "The last row is cut off and the list body does not scroll"
            : "The last row stays hidden after scrolling to the end",
          {
            rows: bodyRows(table).length,
          },
        );
      if (
        head !== null &&
        head.closest(lint.context.selectors.ignore) === null &&
        !concealed(head)
      ) {
        const headPoint = probePoint(head);
        if (!visibleAt(head, headPoint.x, headPoint.top + 2))
          lint.report("scroll.list", head, "The table header scrolls out of view with the rows");
      }
    }
    scrollers.forEach((scroller, index) => {
      scroller.scrollTop = saved[index] ?? 0;
    });
    if (scrollers.length > 0) await frames(2);
  }
}

export const LAYOUT_RULES: Readonly<Record<string, Rule>> = {
  "overflow.text": overflowText,
  "overflow.avatar": avatarOverflow,
  "overflow.dialog": offscreenDialogs,
  "void.card": voidCard,
  "void.band": voidBand,
  "void.grid-gap": gridGap,
  "grid.row-bottoms": rowBottoms,
  "grid.row-fill": rowFill,
  "fill.table": fillTable,
  "table.id-width": idWidth,
  "header.hairline": headerHairlines,
  "border.double": doubleBorders,
  "inset.symmetric": symmetricInsets,
  "rail.full-height": railHeights,
  "fill.chart": fillChart,
  "chart.concentric-rings": concentricRings,
  "inset.align": insetAlign,
  "scroll.page": pageScroll,
  "scroll.region": regionScroll,
  "clip.border": clippedBorders,
  "clip.glyph": clippedGlyphs,
  "scroll.list": listScroll,
};
