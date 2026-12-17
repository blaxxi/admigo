import type { Box, Range } from "../shared.ts";
import {
  baselineOf,
  baselineOfText,
  hostOf,
  bottom,
  boxOf,
  cardsIn,
  colorDistance,
  contrastRatio,
  luminanceOf,
  surfaceColor,
  hasBackground,
  hasBorder,
  hasPaint,
  isCard,
  isDelta,
  isInteractive,
  isHitArea,
  isNumeric,
  isShown,
  opticalCenterOf,
  leaves,
  oklch,
  overlapsVertically,
  ownText,
  px,
  rowsOf,
  scrolls,
  shownAll,
  withinControl,
  styleOf,
  textBox,
  textNodes,
  unionOf,
  visibleText,
} from "./dom.ts";
import type { Lint, Rule } from "./dom.ts";
import { bodyRows, CELLS, chartsIn, topTables } from "./layout.ts";

const CONTROLS =
  "button, input:not([type=checkbox], [type=radio], [type=hidden], [type=range], [type=file], [type=color]), select, [role=combobox], [data-slot=select-trigger], [data-slot=input-group]";
const ICON_HOSTS =
  "button, a, [role=button], [role=tab], [role=menuitem], [role=option], nav, [data-slot=sidebar]";
const HEADINGS = "h1, h2, h3, h4, h5, h6, [role=heading]";
const SMALL = "svg, img, [data-slot=avatar], [data-avatar]";
const TITLES = "h1, [role=heading][aria-level='1']";
const SKIP_CONTROLS = `${CELLS.split(", ")
  .map((cell) => `${cell} *`)
  .join(", ")}, [data-slot=input-group] *, [data-slot=stacked-row] *, [data-slot=toggle-group] > *`;

function outside(value: number, range: Range): boolean {
  return value < range.min - 0.5 || value > range.max + 0.5;
}

function fontSize(element: Element): number {
  return px(styleOf(element).fontSize);
}

function singleLine(element: Element, ignore: string): boolean {
  const boxes = textNodes(element, ignore)
    .map(textBox)
    .filter((box): box is Box => box !== undefined);
  const rows = rowsOf(boxes, (box) => box);
  return (
    rows.length <= 1 &&
    textNodes(element, ignore).every((node) => {
      const box = textBox(node);
      const parent = node.parentElement;
      if (box === undefined || parent === null) return true;
      const line = px(styleOf(parent).lineHeight) || fontSize(parent) * 1.3;
      return box.height <= line * 1.5;
    })
  );
}

function isMonogram(element: Element): boolean {
  const box = boxOf(element);
  return (
    visibleText(element).length <= 3 &&
    hasBackground(element) &&
    Math.abs(box.width - box.height) <= 2
  );
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function isPill(element: Element): boolean {
  return hasBackground(element) || hasBorder(element);
}

function pillOffset(pill: Element, anchor: Text): string | undefined {
  const baseline = baselineOfText(anchor);
  const capMiddle = opticalCenterOf(anchor);
  if (baseline === undefined || capMiddle === undefined) return undefined;
  const box = boxOf(pill);
  const centreOff = box.y + box.height / 2 - capMiddle;
  const bottomOff = bottom(box) - baseline;
  const declared = pill.closest("[data-align]")?.getAttribute("data-align");
  const tolerance = 1;
  const centred = Math.abs(centreOff) <= tolerance;
  const seated = Math.abs(bottomOff) <= tolerance;
  if (declared === "cap-centre")
    return centred ? undefined : `pill center is ${round(centreOff)}px off the cap-height midline`;
  if (declared === "baseline")
    return seated ? undefined : `pill bottom is ${round(bottomOff)}px off the number baseline`;
  if (centred || seated) return undefined;
  return `pill box is neither centered on the cap-height midline (${round(centreOff)}px) nor seated on the baseline (${round(bottomOff)}px)`;
}

function compareBaselines(
  lint: Lint,
  group: Element,
  members: readonly Element[],
  source: string,
): void {
  const { ignore } = lint.context.selectors;
  const tolerance = lint.context.thresholds.baselineTolerance;
  const anchor = [...members].sort((a, b) => fontSize(b) - fontSize(a))[0];
  const anchorNode = anchor === undefined ? undefined : textNodes(anchor, ignore)[0];
  const anchorBaseline = anchorNode === undefined ? undefined : baselineOfText(anchorNode);
  if (anchor === undefined || anchorNode === undefined || anchorBaseline === undefined) return;
  const problems: string[] = [];
  for (const member of members) {
    if (member === anchor) continue;
    const name = visibleText(member).slice(0, 16);
    if (isPill(member)) {
      const problem = pillOffset(member, anchorNode);
      if (problem !== undefined) problems.push(`"${name}" ${problem}`);
      continue;
    }
    const baseline = baselineOf(member, ignore);
    if (baseline !== undefined && Math.abs(baseline - anchorBaseline) > tolerance)
      problems.push(`"${name}" baseline is ${round(baseline - anchorBaseline)}px off`);
  }
  if (problems.length > 0)
    lint.report("baseline.group", group, `${source}: ${problems.join("; ")}`, {
      anchor: visibleText(anchor).slice(0, 16),
      problems: problems.length,
    });
}

function textChildren(container: Element, ignore: string): Element[] {
  return [...container.children].filter(
    (child) => visibleText(child) !== "" && textNodes(child, ignore).length > 0,
  );
}

function baselineGroups(lint: Lint): void {
  const { ignore, baselineGroup } = lint.context.selectors;
  for (const group of shownAll(lint.root, baselineGroup, ignore)) {
    compareBaselines(lint, group, textChildren(group, ignore), "Marked group");
  }
  for (const container of shownAll(lint.root, "*", ignore)) {
    if (
      container.matches(baselineGroup) ||
      withinControl(container) ||
      container.closest("svg, [role=tablist], [role=menu], nav") !== null
    )
      continue;
    const style = styleOf(container);
    if (!style.display.includes("flex") || style.flexDirection.startsWith("column")) continue;
    const members = textChildren(container, ignore);
    if (members.length < 2 || members.length > 4) continue;
    if (
      members.some(
        (member) =>
          isInteractive(member) || member.querySelector("button, input, select, a[href]") !== null,
      )
    )
      continue;
    if (members.some((member) => member.matches(HEADINGS))) continue;
    if (
      !members.every(
        (member) =>
          singleLine(member, ignore) && visibleText(member).length <= 40 && !isMonogram(member),
      )
    )
      continue;
    const sizes = members.map(fontSize);
    if (Math.max(...sizes) - Math.min(...sizes) < 2) continue;
    const boxes = members.map(boxOf);
    if (!boxes.every((box) => boxes[0] !== undefined && overlapsVertically(box, boxes[0])))
      continue;
    lint.propose(
      container,
      `Add data-baseline-group to keep ${members.map((member) => `"${visibleText(member).slice(0, 12)}"`).join(" + ")} on one baseline`,
    );
    compareBaselines(lint, container, members, "Mixed-size text");
  }
}

function isSmall(element: Element, line: number): boolean {
  const box = boxOf(element);
  if (box.height > Math.max(line, 16) * 1.6 || box.width > 96) return false;
  if (element.matches(SMALL)) return true;
  const text = visibleText(element);
  return hasBackground(element) && text.length <= 6;
}

function centerOf(element: Element): number {
  const box = boxOf(element);
  return box.y + box.height / 2;
}

function opticalCenter(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const tolerance = lint.context.thresholds.baselineTolerance;
  for (const row of shownAll(lint.root, "*", ignore)) {
    const style = styleOf(row);
    if (!style.display.includes("flex") || style.flexDirection.startsWith("column")) continue;
    if (row.closest("svg") !== null) continue;
    const children = [...row.children].filter(
      (child) => isShown(child, ignore) && !["absolute", "fixed"].includes(styleOf(child).position),
    );
    if (children.some((child) => visibleText(child) !== "" && !singleLine(child, ignore))) continue;
    const ownTexts = [...row.childNodes].filter(
      (node): node is Text => node instanceof Text && node.data.trim() !== "",
    );
    const texts = children.filter(
      (child) =>
        !isSmall(child, fontSize(child) * 1.4) &&
        visibleText(child) !== "" &&
        singleLine(child, ignore),
    );
    const anchor = [...texts].sort((a, b) => fontSize(b) - fontSize(a))[0];
    const node = anchor === undefined ? ownTexts[0] : textNodes(anchor, ignore)[0];
    if (node === undefined || node.parentElement === null) continue;
    const line = px(styleOf(node.parentElement).lineHeight) || fontSize(node.parentElement) * 1.3;
    if (anchor !== undefined && boxOf(anchor).height > line * 1.4) continue;
    const optical = opticalCenterOf(node);
    const textBoxOf = textBox(node);
    if (optical === undefined || textBoxOf === undefined) continue;
    for (const small of children) {
      if (small === anchor || anchor?.contains(small) === true || !isSmall(small, line)) continue;
      if (
        fontSize(small) >= fontSize(node.parentElement) &&
        visibleText(small) !== "" &&
        !hasBackground(small) &&
        !hasBorder(small)
      )
        continue;
      const smallBox = boxOf(small);
      if (!overlapsVertically(smallBox, textBoxOf) && Math.abs(centerOf(small) - optical) > line)
        continue;
      const offset = centerOf(small) - optical;
      if (Math.abs(offset) > tolerance)
        lint.report(
          "align.optical-center",
          small,
          `${small.tagName.toLowerCase()} center sits ${Math.round(Math.abs(offset) * 10) / 10}px ${offset > 0 ? "below" : "above"} the optical center of "${node.data.trim().slice(0, 24)}"`,
          {
            offset: Math.round(offset * 10) / 10,
          },
        );
    }
  }
}

function titleCount(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const title of shownAll(lint.root, TITLES, ignore)) {
    const titleBox = boxOf(title);
    const row = title.parentElement;
    const candidates = [
      ...title.querySelectorAll("*"),
      ...(row === null
        ? []
        : [...row.children]
            .filter((child) => child !== title)
            .flatMap((child) => [child, ...child.querySelectorAll("*")])),
    ];
    for (const count of candidates) {
      if (title.contains(count) && count.closest("data") !== null) continue;
      const text = ownText(count) || (count.children.length === 0 ? visibleText(count) : "");
      if (text === "" || !isNumeric(text)) continue;
      const box = boxOf(count);
      if (!overlapsVertically(box, titleBox) || box.x < titleBox.x) continue;
      let isBadge = false;
      for (
        let node: Element | null = count;
        node !== null && node !== row;
        node = node.parentElement
      )
        if (hasBackground(node) || hasBorder(node)) isBadge = true;
      const size = fontSize(count);
      if (!isBadge || size < lint.context.thresholds.countMinFont)
        lint.report(
          "title.count",
          count,
          `Title count "${text}" is ${isBadge ? `${size}px` : "plain text"}; render it as a badge of at least ${lint.context.thresholds.countMinFont}px`,
          {
            fontSize: size,
          },
        );
    }
  }
}

const COUNT_CONTAINERS =
  "nav a, nav li, nav button, [role=tab], [role=treeitem], [role=option], [data-slot=view-tab], [data-slot=group-row] button, section > header, [aria-label*=readcrumb] li";
const BARE_COUNT = /^\d[\d,.\u202f\u00a0]*$/u;

function bareCounts(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const seen = new Set<Element>();
  for (const container of shownAll(lint.root, COUNT_CONTAINERS, ignore)) {
    const label = visibleText(container);
    if (!/\p{L}/u.test(label)) continue;
    for (const leaf of container.querySelectorAll("*")) {
      if (seen.has(leaf) || leaf.children.length > 0 || !isShown(leaf, ignore)) continue;
      const text = visibleText(leaf);
      if (!BARE_COUNT.test(text)) continue;
      let boxed = false;
      for (
        let node: Element | null = leaf;
        node !== null && node !== container;
        node = node.parentElement
      )
        if (hasBackground(node) || hasBorder(node)) boxed = true;
      if (boxed) continue;
      seen.add(leaf);
      lint.report(
        "count.bare",
        leaf,
        `Count "${text}" beside "${label.replace(text, "").trim()}" is bare text`,
        {},
      );
    }
  }
}

const TWO_LINE_CONTROL = 48;
const TWO_LINE_TOUCH_CONTROL = 56;
const COARSE_POINTER = "(pointer: coarse)";

function textLines(control: Element, ignore: string, avatar: string): number {
  const boxes = textNodes(control, ignore)
    .filter((node) => node.parentElement?.closest(avatar) == null)
    .map(textBox)
    .filter((box): box is Box => box !== undefined);
  return rowsOf(boxes, (box) => box).length;
}

function scaleControl(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const touch = matchMedia(COARSE_POINTER).matches;
  const range = touch ? lint.context.thresholds.touchControl : lint.context.thresholds.control;
  for (const control of shownAll(lint.root, CONTROLS, ignore)) {
    if (control.matches(SKIP_CONTROLS)) continue;
    const box = boxOf(control);
    if (isHitArea(control) || (!hasBackground(control) && !hasBorder(control) && box.height < 24))
      continue;
    const allowed =
      textLines(control, ignore, lint.context.selectors.avatar) >= 2
        ? { ...range, max: touch ? TWO_LINE_TOUCH_CONTROL : TWO_LINE_CONTROL }
        : range;
    if (outside(box.height, allowed))
      lint.report(
        "scale.control",
        control,
        `Control is ${Math.round(box.height)}px high, the ${touch ? "touch " : ""}scale is ${allowed.min}–${allowed.max}px`,
        {
          height: Math.round(box.height),
        },
      );
  }
}

function layoutSize(element: Element): { readonly width: number; readonly height: number } {
  const box = boxOf(element);
  const style = styleOf(element);
  if (style.transform === "none") return box;
  const width = Number.parseFloat(style.width);
  const height = Number.parseFloat(style.height);
  return Number.isNaN(width) || Number.isNaN(height) ? box : { width, height };
}

const INDICATORS = "[data-slot=chevron], [data-slot=sort-arrow], [data-slot=tree-toggle]";
const INDICATOR_SIZE = 12;

function scaleIcon(lint: Lint): void {
  const { ignore, avatar, chart } = lint.context.selectors;
  const range = lint.context.thresholds.icon;
  for (const svg of shownAll(lint.root, "svg", ignore)) {
    if (
      svg.closest(ICON_HOSTS) === null ||
      svg.closest(`${avatar}, ${chart}, [data-brand]`) !== null
    )
      continue;
    if (svg.parentElement?.closest("svg, [role=presentation], [aria-hidden=true]") != null)
      continue;
    const box = layoutSize(svg);
    const allowed = svg.matches(INDICATORS) ? { ...range, min: INDICATOR_SIZE } : range;
    if (outside(box.width, allowed) || outside(box.height, allowed))
      lint.report(
        "scale.icon",
        svg,
        `Icon is ${Math.round(box.width)}×${Math.round(box.height)}px, the scale is ${allowed.min}–${allowed.max}px`,
        {
          width: Math.round(box.width),
          height: Math.round(box.height),
        },
      );
  }
}

function fillsIn(card: Element, ignore: string, nested: (element: Element) => boolean): Box[] {
  const surface = styleOf(card).backgroundColor;
  const inside = (element: Element) => {
    for (
      let node: Element | null = element;
      node !== null && node !== card;
      node = node.parentElement
    )
      if (nested(node)) return true;
    return false;
  };
  return [...card.querySelectorAll("*")]
    .filter(
      (element) =>
        hasBackground(element) &&
        styleOf(element).backgroundColor !== surface &&
        isShown(element, ignore) &&
        !inside(element),
    )
    .map(boxOf);
}

function scaleCardPadding(lint: Lint): void {
  const { context } = lint;
  const range = context.thresholds.cardPadding;
  for (const card of cardsIn(lint.root, context)) {
    if (card.matches(context.selectors.panel) || !hasPaint(card)) continue;
    if (
      card.parentElement !== null &&
      cardsIn(document.body, context).some(
        (outer) =>
          outer !== card && outer.contains(card) && !outer.matches(context.selectors.panel),
      )
    )
      continue;
    if (card.querySelector(`${context.selectors.table}, [data-slot=scroll-area-viewport]`) !== null)
      continue;
    const nested = (element: Element) => isCard(element, context) || scrolls(element, "y");
    const content = unionOf([
      ...leaves(card, { ignore: context.selectors.ignore, stopAt: nested, lineBoxes: true }),
      ...fillsIn(card, context.selectors.ignore, nested),
    ]);
    if (content === undefined) continue;
    const box = boxOf(card);
    const style = styleOf(card);
    const top = content.y - (box.y + px(style.borderTopWidth));
    const start = content.x - (box.x + px(style.borderLeftWidth));
    const end = bottom(box) - px(style.borderBottomWidth) - bottom(content);
    const off = [
      ["top", top],
      ["start", start],
    ].filter(([, value]) => outside(Number(value), range));
    if (end < range.min - 0.5) off.push(["bottom", end]);
    if (off.length > 0)
      lint.report(
        "scale.card-padding",
        card,
        `Card padding ${off.map(([side, value]) => `${side} ${Math.round(Number(value))}px`).join(", ")} is outside ${range.min}–${range.max}px`,
        Object.fromEntries(off.map(([side, value]) => [String(side), Math.round(Number(value))])),
      );
  }
}

function scaleTitle(lint: Lint): void {
  const { context } = lint;
  const { titleMax, heroMax } = context.thresholds;
  const limit = context.pageKind === "dashboard" ? heroMax : titleMax;
  for (const title of shownAll(lint.root, TITLES, context.selectors.ignore)) {
    const size = fontSize(title);
    if (size > limit + 0.5)
      lint.report(
        "scale.title",
        title,
        `Page title is ${size}px, the limit on ${context.pageKind} pages is ${limit}px`,
        { fontSize: size },
      );
  }
  const seen = new Set<Element>();
  for (const node of textNodes(lint.root, context.selectors.ignore)) {
    const parent = node.parentElement;
    if (parent === null || seen.has(parent)) continue;
    seen.add(parent);
    const size = fontSize(parent);
    if (size > heroMax + 0.5)
      lint.report("scale.title", parent, `Text is ${size}px, nothing may exceed ${heroMax}px`, {
        fontSize: size,
      });
  }
}

const EXEMPT_TEXT = "kbd, [data-slot=kbd], [data-slot=avatar]";
const SMALLEST_TEXT = 12;

function smallText(lint: Lint): void {
  const seen = new Set<Element>();
  for (const node of textNodes(lint.root, lint.context.selectors.ignore)) {
    const parent = node.parentElement;
    if (parent === null || seen.has(parent) || parent.closest(EXEMPT_TEXT) !== null) continue;
    seen.add(parent);
    const size = fontSize(parent);
    if (size < SMALLEST_TEXT - 0.25)
      lint.report(
        "scale.small-text",
        parent,
        `Text is ${size}px; only keyboard hints and avatar initials may go below ${SMALLEST_TEXT}px`,
        { fontSize: size, text: node.data.trim().slice(0, 40) },
      );
  }
}

function scaleNumber(lint: Lint): void {
  const { context } = lint;
  const { numberMax, heroMax } = context.thresholds;
  const seen = new Set<Element>();
  for (const node of textNodes(lint.root, context.selectors.ignore)) {
    const parent = node.parentElement;
    if (parent === null) continue;
    const host = hostOf(node);
    const target = host ?? parent;
    if (seen.has(target)) continue;
    seen.add(target);
    const text = host === undefined ? node.data.trim() : visibleText(host);
    if (!isNumeric(text)) continue;
    const size = fontSize(parent);
    const limit = target.closest(context.selectors.hero) !== null ? heroMax : numberMax;
    if (size > limit + 0.5)
      lint.report(
        "scale.number",
        target,
        `Value "${text}" is ${size}px, the limit is ${limit}px${limit === numberMax ? " (mark a dashboard hero with data-hero for 36px)" : ""}`,
        { fontSize: size },
      );
  }
}

function scaleTab(lint: Lint): void {
  const { tabTextMax } = lint.context.thresholds;
  for (const tab of shownAll(lint.root, "[role=tab]", lint.context.selectors.ignore)) {
    const sizes = textNodes(tab, lint.context.selectors.ignore).map((node) =>
      node.parentElement === null ? 0 : fontSize(node.parentElement),
    );
    const size = Math.max(0, ...sizes);
    if (size > tabTextMax + 0.5)
      lint.report("scale.tab", tab, `Tab label is ${size}px, the limit is ${tabTextMax}px`, {
        fontSize: size,
      });
  }
}

function sideBorder(
  element: Element,
  side: "left" | "right" | "bottom" | "top",
): { width: number; color: string } {
  const style = styleOf(element);
  const width =
    style.getPropertyValue(`border-${side}-style`) === "none"
      ? 0
      : px(style.getPropertyValue(`border-${side}-width`));
  const color = style.getPropertyValue(`border-${side}-color`);
  return { width: oklch(color).alpha > 0.02 ? width : 0, color };
}

function isHandle(element: Element): boolean {
  const box = boxOf(element);
  const cell = element.closest(CELLS);
  return (
    cell !== null &&
    box.width <= 2 &&
    box.height >= boxOf(cell).height * 0.5 &&
    hasBackground(element) &&
    oklch(styleOf(element).backgroundColor).alpha > 0.05
  );
}

function dividersOf(row: Element, ignore: string): Element[] {
  const cells = [...row.children].filter(
    (cell) => cell.matches(CELLS) && isShown(cell, ignore) && styleOf(cell).position !== "sticky",
  );
  const borders = cells.filter(
    (cell, index) =>
      (index > 0 && sideBorder(cell, "left").width > 0) ||
      (index < cells.length - 1 && sideBorder(cell, "right").width > 0),
  );
  const handles = cells.flatMap((cell) => shownAll(cell, "*", ignore).filter(isHandle));
  return [...borders, ...handles];
}

function verticalDividers(lint: Lint): void {
  const { ignore, table: tables } = lint.context.selectors;
  for (const table of topTables(lint)) {
    const rows = shownAll(table, "tr, [role=row]", ignore).filter(
      (row) =>
        row.closest(tables) === table &&
        [...row.children].filter((cell) => cell.matches(CELLS) && isShown(cell, ignore)).length > 1,
    );
    const divided = rows.map((row) => dividersOf(row, ignore)).filter((found) => found.length > 0);
    const first = divided[0]?.[0];
    if (first === undefined || divided.length === rows.length) continue;
    lint.report(
      "table.vertical-dividers",
      first,
      `${divided.length} of ${rows.length} rows draw vertical column dividers; draw them on every row or on none`,
      { rows: rows.length, divided: divided.length },
    );
  }
}

function separatorOf(row: Element): { width: number; color: string } {
  const own = sideBorder(row, "bottom");
  if (own.width > 0) return own;
  const cells = [...row.children].filter((cell) => cell.matches(CELLS));
  const borders = cells
    .map((cell) => sideBorder(cell, "bottom"))
    .filter((border) => border.width > 0);
  if (borders.length > 0) return borders[0] ?? own;
  const group = row.parentElement;
  if (
    group !== null &&
    group.matches("thead, [role=rowgroup]") &&
    [...group.children].at(-1) === row
  ) {
    const groupBorder = sideBorder(group, "bottom");
    if (groupBorder.width > 0) return groupBorder;
  }
  return { width: 0, color: "transparent" };
}

const HEADER_STEP = 0.1;

function oneStepStronger(header: string, row: string, surface: string): boolean {
  return (
    colorDistance(header, row) <= HEADER_STEP &&
    contrastRatio(header, surface) > contrastRatio(row, surface)
  );
}

function separators(lint: Lint): void {
  for (const table of topTables(lint)) {
    const head = table.querySelector("thead tr, [role=row]:has([role=columnheader])");
    const rows = bodyRows(table);
    if (head === null || rows.length < 2) continue;
    const header = separatorOf(head);
    const body = rows.slice(0, -1).slice(0, 5).map(separatorOf);
    const reference = body[0];
    if (reference === undefined) continue;
    const mismatched =
      header.width !== reference.width ||
      (header.width > 0 &&
        colorDistance(header.color, reference.color) > 0.03 &&
        !oneStepStronger(header.color, reference.color, surfaceColor(head)));
    const uneven = body.some(
      (border) =>
        border.width !== reference.width ||
        (border.width > 0 && colorDistance(border.color, reference.color) > 0.03),
    );
    if (mismatched || uneven)
      lint.report(
        "table.separators",
        head,
        `Header separator ${header.width}px ${header.color} differs from row separator ${reference.width}px ${reference.color}`,
        {
          header: header.width,
          body: reference.width,
        },
      );
  }
}

interface Indicator {
  readonly box: Box;
  readonly radius: number;
}

function pseudoIndicator(tab: Element): Indicator | undefined {
  for (const pseudo of ["::after", "::before"]) {
    const style = getComputedStyle(tab, pseudo);
    if (style.content === "none" || style.content === "normal") continue;
    const height = px(style.height);
    if (height === 0 || height > 4 || oklch(style.backgroundColor).alpha < 0.2) continue;
    const box = boxOf(tab);
    const width = px(style.width) || box.width;
    const offset = px(style.bottom);
    return {
      box: { x: box.x + px(style.left), y: bottom(box) - offset - height, width, height },
      radius: px(style.borderTopLeftRadius),
    };
  }
  return undefined;
}

function indicatorOf(list: Element, active: Element, ignore: string): Indicator | undefined {
  const element = shownAll(list, "*", ignore).find((candidate) => {
    const box = boxOf(candidate);
    return (
      box.height <= 4 &&
      box.width >= 8 &&
      oklch(styleOf(candidate).backgroundColor).alpha > 0.2 &&
      visibleText(candidate) === ""
    );
  });
  if (element !== undefined)
    return { box: boxOf(element), radius: px(styleOf(element).borderTopLeftRadius) };
  const border = sideBorder(active, "bottom");
  if (border.width >= 2) {
    const box = boxOf(active);
    return {
      box: { x: box.x, y: bottom(box) - border.width, width: box.width, height: border.width },
      radius: 0,
    };
  }
  return pseudoIndicator(active);
}

function tabsIndicator(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const list of shownAll(lint.root, "[role=tablist]", ignore)) {
    const active = list.querySelector(
      "[role=tab][aria-selected=true], [role=tab][data-selected], [role=tab][data-active]",
    );
    if (active === null) continue;
    const indicator = indicatorOf(list, active, ignore);
    if (indicator === undefined) continue;
    const label = unionOf(
      textNodes(active, ignore)
        .map(textBox)
        .filter((box): box is Box => box !== undefined),
    );
    const problems: string[] = [];
    if (label !== undefined && indicator.box.width > label.width + 2)
      problems.push(
        `${Math.round(indicator.box.width)}px underline under a ${Math.round(label.width)}px label`,
      );
    const listBox = boxOf(list);
    const floor = bottom(listBox) - sideBorder(list, "bottom").width;
    const gap = Math.min(
      Math.abs(floor - bottom(indicator.box)),
      Math.abs(bottom(listBox) - bottom(indicator.box)),
    );
    if (gap > 1) problems.push(`floats ${Math.round(gap)}px above the tab line`);
    if (indicator.radius >= 2) problems.push(`rounded ${Math.round(indicator.radius)}px`);
    if (problems.length > 0)
      lint.report("tabs.indicator", active, `Tab underline ${problems.join(", ")}`, {
        indicator: Math.round(indicator.box.width),
        label: Math.round(label?.width ?? 0),
      });
  }
}

function tabsCount(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const list of shownAll(lint.root, "[role=tablist]", ignore)) {
    const counts = shownAll(list, "[role=tab]", ignore)
      .map((tab) =>
        [...tab.querySelectorAll("*")].find(
          (element) => isNumeric(ownText(element)) && ownText(element) !== "",
        ),
      )
      .filter((count): count is Element => count !== undefined);
    if (counts.length < 2) continue;
    const signature = (count: Element): string => {
      const box = boxOf(count);
      return [
        fontSize(count),
        Math.round(box.height),
        hasBackground(count) || hasBorder(count),
        px(styleOf(count).paddingLeft),
      ].join("/");
    };
    const reference = signature(counts[0] ?? list);
    const odd = counts.find((count) => signature(count) !== reference);
    if (odd !== undefined)
      lint.report(
        "tabs.count",
        odd,
        `Tab counts differ in size or shape (${reference} vs ${signature(odd)}); only the color may change with the active tab`,
      );
  }
}

function loudFill(lint: Lint): void {
  const { context } = lint;
  const { loudChroma, loudArea } = context.thresholds;
  const exclude = `button, a, [role=button], [role=tab], [role=slider], [role=option], [role=radio], input, select, img, svg, video, canvas, ${context.selectors.chart}, ${context.selectors.avatar}`;
  const loud = (element: Element): boolean => {
    const color = oklch(styleOf(element).backgroundColor);
    return color.alpha > 0.5 && color.c >= loudChroma && element.closest(exclude) === null;
  };
  const elements = shownAll(lint.root, "*", context.selectors.ignore);
  const reported = new Set<Element>();
  for (const element of elements) {
    if (!loud(element)) continue;
    const parent = element.parentElement;
    const siblings =
      parent === null ? [] : [...parent.children].filter((child) => child !== element);
    const group = parent !== null && siblings.length > 0 && siblings.every(loud) ? parent : element;
    if (reported.has(group)) continue;
    const members = group === element ? [element] : [...group.children];
    const area = members.reduce(
      (sum, member) => sum + boxOf(member).width * boxOf(member).height,
      0,
    );
    if (area < loudArea) continue;
    reported.add(group);
    const color = oklch(styleOf(element).backgroundColor);
    lint.report(
      "color.loud-fill",
      group,
      `${Math.round(area)}px² of saturated fill (chroma ${color.c.toFixed(2)}) on a non-interactive surface`,
      {
        area: Math.round(area),
        chroma: Math.round(color.c * 100) / 100,
      },
    );
  }
}

type Tone = "green" | "red" | "neutral";

function toneOf(css: string): Tone {
  const color = oklch(css);
  if (color.alpha < 0.3 || color.c < 0.05) return "neutral";
  if (color.h >= 120 && color.h <= 180) return "green";
  if (color.h <= 45 || color.h >= 340) return "red";
  return "neutral";
}

function deltaPolarity(lint: Lint): void {
  const { ignore, inversePolarity } = lint.context.selectors;
  for (const node of textNodes(lint.root, ignore)) {
    const element = node.parentElement;
    if (element === null) continue;
    const host = element.closest("[data-trend]");
    const text = node.data.trim();
    const trend =
      host?.getAttribute("data-trend") ??
      (isDelta(text) ? (/^[+▲↑]/u.test(text) ? "up" : "down") : undefined);
    if (trend === undefined) continue;
    const style = styleOf(element);
    const textTone = toneOf(style.color);
    const tone =
      textTone === "neutral" ? toneOf(styleOf(host ?? element).backgroundColor) : textTone;
    if (tone === "neutral") continue;
    const inverse = element.closest(inversePolarity) !== null;
    const expected: Tone = (trend === "up") !== inverse ? "green" : "red";
    if (tone !== expected)
      lint.report(
        "kpi.delta-polarity",
        element,
        `Delta "${text}" is ${tone} but a ${trend} move${inverse ? " with inverse polarity" : ""} should be ${expected}; mark cost-like metrics with data-polarity="inverse"`,
      );
  }
}

const SERIES_CONTRAST = 3;
const MARK_OPACITY = 0.6;
const SERIES_STROKE_PX = 1.5;
const MARKS = "rect, path, circle, ellipse, polygon, polyline, line";
const SWATCHES =
  "[data-slot=chart-swatch], [data-slot=stacked-bar] > *, [data-slot=share-row] [aria-hidden]";

function opacityOf(element: Element, stop: Element): number {
  let opacity = 1;
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    opacity *= Number.parseFloat(styleOf(node).opacity) || 0;
    if (node === stop) break;
  }
  return opacity;
}

function holdsAnother(shape: Element, shapes: readonly Element[]): boolean {
  const own = boxOf(shape);
  return shapes.some((other) => {
    if (other === shape) return false;
    const box = boxOf(other);
    return (
      box.width > 0 &&
      box.height > 0 &&
      box.x >= own.x - 0.5 &&
      box.y >= own.y - 0.5 &&
      box.x + box.width <= own.x + own.width + 0.5 &&
      box.y + box.height <= own.y + own.height + 0.5
    );
  });
}

function markColor(shape: Element, chart: Element): string | undefined {
  const style = styleOf(shape);
  const opacity = opacityOf(shape, chart);
  const fill = style.fill;
  if (
    fill !== "none" &&
    !fill.startsWith("url(") &&
    luminanceOf(fill).alpha * px(style.fillOpacity) * opacity >= MARK_OPACITY &&
    shape.tagName.toLowerCase() !== "line" &&
    shape.tagName.toLowerCase() !== "polyline"
  )
    return fill;
  const stroke = style.stroke;
  if (
    stroke !== "none" &&
    !stroke.startsWith("url(") &&
    px(style.strokeWidth) >= SERIES_STROKE_PX &&
    luminanceOf(stroke).alpha * px(style.strokeOpacity) * opacity >= MARK_OPACITY
  )
    return stroke;
  return undefined;
}

function swatchColor(swatch: Element): string | undefined {
  const style = styleOf(swatch);
  if (luminanceOf(style.backgroundColor).alpha >= MARK_OPACITY) return style.backgroundColor;
  if (px(style.borderTopWidth) > 0 && luminanceOf(style.borderTopColor).alpha >= MARK_OPACITY)
    return style.borderTopColor;
  return undefined;
}

function seriesContrast(lint: Lint): void {
  const reported = new Set<string>();
  const check = (element: Element, color: string, owner: Element) => {
    const surface = surfaceColor(owner);
    const ratio = contrastRatio(color, surface);
    const key = `${color}|${surface}`;
    if (ratio >= SERIES_CONTRAST || reported.has(key)) return;
    reported.add(key);
    lint.report(
      "chart.series-contrast",
      element,
      `Series color ${color} has ${ratio.toFixed(2)}:1 contrast with its surface ${surface}`,
      { ratio: Number(ratio.toFixed(2)), threshold: SERIES_CONTRAST },
    );
  };
  for (const chart of chartsIn(lint)) {
    const shapes = [...chart.querySelectorAll(MARKS)].filter((shape) =>
      isShown(shape, lint.context.selectors.ignore),
    );
    const chartBox = boxOf(chart);
    for (const shape of shapes) {
      const box = boxOf(shape);
      if (box.width * box.height >= chartBox.width * chartBox.height * 0.9) continue;
      if (holdsAnother(shape, shapes)) continue;
      const color = markColor(shape, chart);
      if (color !== undefined) check(shape, color, chart);
    }
  }
  for (const swatch of shownAll(lint.root, SWATCHES, lint.context.selectors.ignore)) {
    const color = swatchColor(swatch);
    if (color !== undefined) check(swatch, color, swatch.parentElement ?? swatch);
  }
}

function iconSignature(svg: Element): string {
  return [...svg.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse")]
    .map((shape) =>
      [...shape.attributes]
        .filter((attribute) => !["class", "style", "stroke-width"].includes(attribute.name))
        .map((attribute) => `${attribute.name}=${attribute.value}`)
        .join(","),
    )
    .join(";");
}

function inAction(icon: Element, card: Element): boolean {
  const action = icon.closest("button, a, [role=button]");
  return action !== null && action !== card && card.contains(action);
}

function repeatedIcon(lint: Lint): void {
  const { context } = lint;
  const groups = new Map<Element, Element[]>();
  for (const card of cardsIn(lint.root, context)) {
    const parent = card.parentElement;
    if (parent === null) continue;
    groups.set(parent, [...(groups.get(parent) ?? []), card]);
  }
  const charts = new Set(chartsIn(lint));
  for (const [parent, cards] of groups) {
    if (cards.length < 3) continue;
    const signatures = cards.map((card) => {
      const svg = shownAll(card, "svg", context.selectors.ignore).find(
        (candidate) =>
          !charts.has(candidate) && !inAction(candidate, card) && boxOf(candidate).width <= 32,
      );
      return svg === undefined ? undefined : iconSignature(svg);
    });
    const [first] = signatures;
    if (first !== undefined && first !== "" && signatures.every((signature) => signature === first))
      lint.report(
        "cards.repeated-icon",
        parent,
        `All ${cards.length} cards repeat the same icon; give each card a meaningful icon or drop it`,
        { cards: cards.length },
      );
  }
}

export const STYLE_RULES: Readonly<Record<string, Rule>> = {
  "baseline.group": baselineGroups,
  "title.count": titleCount,
  "count.bare": bareCounts,
  "align.optical-center": opticalCenter,
  "scale.control": scaleControl,
  "scale.icon": scaleIcon,
  "scale.card-padding": scaleCardPadding,
  "scale.title": scaleTitle,
  "scale.small-text": smallText,
  "scale.number": scaleNumber,
  "scale.tab": scaleTab,
  "table.vertical-dividers": verticalDividers,
  "table.separators": separators,
  "tabs.indicator": tabsIndicator,
  "tabs.count": tabsCount,
  "color.loud-fill": loudFill,
  "kpi.delta-polarity": deltaPolarity,
  "chart.series-contrast": seriesContrast,
  "cards.repeated-icon": repeatedIcon,
};
