import type { Box } from "../shared.ts";
import {
  bottom,
  boxOf,
  clips,
  concealed,
  hasBackground,
  isInteractive,
  isShown,
  leaves,
  px,
  right,
  shownAll,
  styleOf,
  visibleText,
} from "./dom.ts";
import type { Lint, Rule } from "./dom.ts";

const FLOATING = new Set(["fixed", "absolute"]);
const HIGHLIGHT_PROPERTIES = ["all", "transform", "translate", "top", "inset", "inset-block-start"];
const OVERLAP = 1;
const COUNT = /^\+?\d[\d\s.,\u00a0\u202f]*[kKmMbBtT]?\+?$/u;

function floating(element: Element): boolean {
  for (
    let node: Element | null = element;
    node !== null && node !== document.body;
    node = node.parentElement
  ) {
    if (FLOATING.has(styleOf(node).position)) return true;
  }
  return false;
}

function popupWidth(lint: Lint): void {
  const { ignore, popup } = lint.context.selectors;
  const { popup: range, popupSlack } = lint.context.thresholds;
  const popups = shownAll(lint.root, popup, ignore).filter(
    (element) => element.parentElement?.closest(popup) == null && floating(element),
  );
  for (const element of popups) {
    const box = boxOf(element);
    const boxes = leaves(element, { ignore });
    if (boxes.length === 0) continue;
    const content = Math.max(...boxes.map(right)) - Math.min(...boxes.map((leaf) => leaf.x));
    const label = element.getAttribute("aria-label") ?? element.getAttribute("role") ?? "Popup";
    if (box.width > range.max + 0.5)
      lint.report(
        "popup.width",
        element,
        `${label} is ${Math.round(box.width)}px wide; popups stay within ${range.min}–${range.max}px`,
        { width: Math.round(box.width), content: Math.round(content) },
      );
    else if (box.width > range.min + 0.5 && box.width - content > popupSlack)
      lint.report(
        "popup.width",
        element,
        `${label} is ${Math.round(box.width)}px wide for ${Math.round(content)}px of content`,
        { width: Math.round(box.width), content: Math.round(content) },
      );
  }
}

function popupsOf(lint: Lint): Element[] {
  const { ignore, popup } = lint.context.selectors;
  return shownAll(lint.root, popup, ignore).filter(
    (element) => element.parentElement?.closest(popup) == null && floating(element),
  );
}

function popupClip(lint: Lint): void {
  const { ignore, popupItem } = lint.context.selectors;
  for (const element of popupsOf(lint)) {
    for (const item of shownAll(element, popupItem, ignore)) {
      const cut = item.scrollWidth - item.clientWidth;
      if (cut > 1)
        lint.report(
          "popup.clip",
          item,
          `"${visibleText(item).slice(0, 30)}" runs ${cut}px past the popup row`,
          { cut },
        );
    }
  }
}

function ownText(element: Element): boolean {
  return [...element.childNodes].some(
    (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
  );
}

function optionCount(lint: Lint): void {
  const { ignore, popupItem } = lint.context.selectors;
  for (const element of popupsOf(lint))
    for (const item of shownAll(element, popupItem, ignore)) {
      const texts = [...item.querySelectorAll("*")].filter(
        (text) => ownText(text) && !concealed(text) && text.closest(ignore) === null,
      );
      const count = texts.find((text) => COUNT.test(visibleText(text)));
      const label = texts.find(
        (text) => !COUNT.test(visibleText(text)) && text.scrollWidth > text.clientWidth + 1,
      );
      if (count === undefined || label === undefined) continue;
      lint.report(
        "popup.option-count",
        label,
        `"${visibleText(label).slice(0, 30)}" is cut beside the count ${visibleText(count)}`,
        { cut: label.scrollWidth - label.clientWidth },
      );
    }
}

function popupHeader(lint: Lint): void {
  const { ignore, appHeader } = lint.context.selectors;
  const header = shownAll(document, appHeader, ignore)[0];
  if (header === undefined) return;
  const bar = boxOf(header);
  for (const element of popupsOf(lint)) {
    const box = boxOf(element);
    if (box.y < bottom(bar) - 1 && intersection(box, bar) !== undefined)
      lint.report(
        "popup.header",
        element,
        `${element.getAttribute("aria-label") ?? "A popup"} covers the app header by ${Math.round(bottom(bar) - box.y)}px`,
      );
  }
}

function intersection(a: Box, b: Box): Box | undefined {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(right(a), right(b)) - x;
  const height = Math.min(bottom(a), bottom(b)) - y;
  return width > OVERLAP && height > OVERLAP ? { x, y, width, height } : undefined;
}

function clipper(element: Element, toolbar: Element): Element | undefined {
  for (let node = element.parentElement; node !== null; node = node.parentElement) {
    if (clips(node, "x")) return node;
    if (node === toolbar) return undefined;
  }
  return undefined;
}

function nameOf(element: Element): string {
  return (element.getAttribute("aria-label") ?? visibleText(element)).slice(0, 30) || "A control";
}

function toolbarClip(lint: Lint): void {
  const { ignore, toolbar } = lint.context.selectors;
  for (const bar of shownAll(lint.root, toolbar, ignore)) {
    if (bar.parentElement?.closest(toolbar) != null) continue;
    const controls = shownAll(bar, "*", ignore).filter(
      (element) =>
        isInteractive(element) &&
        element.parentElement?.closest("a[href], button, [role=button]") == null,
    );
    for (const control of controls) {
      const box = boxOf(control);
      const holder = clipper(control, bar);
      if (holder !== undefined) {
        const frame = boxOf(holder);
        const cut = Math.max(frame.x - box.x, right(box) - right(frame));
        if (cut > OVERLAP) {
          lint.report(
            "clip.toolbar",
            control,
            `${nameOf(control)} is cut by ${Math.round(cut)}px at the edge of its row`,
            { cut: Math.round(cut) },
          );
          continue;
        }
      }
      const cover = controls.find(
        (other) =>
          other !== control &&
          !other.contains(control) &&
          !control.contains(other) &&
          intersection(box, boxOf(other)) !== undefined &&
          stacksAbove(other, control),
      );
      if (cover !== undefined)
        lint.report("clip.toolbar", control, `${nameOf(control)} is covered by ${nameOf(cover)}`, {
          width: Math.round(intersection(box, boxOf(cover))?.width ?? 0),
        });
    }
  }
}

function stacksAbove(top: Element, under: Element): boolean {
  const overlap = intersection(boxOf(top), boxOf(under));
  if (overlap === undefined) return false;
  const hit = document.elementFromPoint(
    overlap.x + overlap.width / 2,
    overlap.y + overlap.height / 2,
  );
  return hit !== null && top.contains(hit) && !under.contains(hit);
}

function emptyAvatar(lint: Lint): void {
  const { ignore, avatar } = lint.context.selectors;
  for (const element of shownAll(lint.root, avatar, ignore)) {
    if (element.parentElement?.closest(avatar) != null) continue;
    const drawn = shownAll(element, "img, svg, canvas, [role=img]", ignore).length > 0;
    if (drawn || visibleText(element) !== "" || !hasBackground(element)) continue;
    const box = boxOf(element);
    lint.report(
      "avatar.empty",
      element,
      `A ${Math.round(box.width)}px avatar has no initials or image`,
      { size: Math.round(box.width) },
    );
  }
}

function slides(element: Element): boolean {
  const style = styleOf(element);
  const names = style.transitionProperty.split(",").map((name) => name.trim());
  const durations = style.transitionDuration.split(",").map((value) => Number.parseFloat(value));
  return names.some(
    (name, index) =>
      HIGHLIGHT_PROPERTIES.includes(name) && (durations[index % durations.length] ?? 0) > 0,
  );
}

function covers(outer: Box, inner: Box): boolean {
  return (
    outer.x <= inner.x + 2 &&
    outer.y <= inner.y + 2 &&
    right(outer) >= right(inner) - 2 &&
    bottom(outer) >= bottom(inner) - 2
  );
}

function navHighlight(lint: Lint): void {
  const { ignore, sidebar, navActive } = lint.context.selectors;
  for (const bar of shownAll(lint.root, sidebar, ignore)) {
    const active = shownAll(bar, navActive, ignore).filter((element) =>
      element.matches("a[href], button"),
    );
    for (const item of active) {
      const box = boxOf(item);
      const painted = hasBackground(item);
      const moving = shownAll(bar, "*", ignore).some(
        (element) =>
          !item.contains(element) &&
          FLOATING.has(styleOf(element).position) &&
          hasBackground(element) &&
          covers(boxOf(element), box) &&
          slides(element),
      );
      if (moving && !painted) continue;
      lint.report(
        "nav.highlight",
        item,
        painted
          ? `${nameOf(item)} paints its own active background; one shared highlight should slide between items`
          : `${nameOf(item)} has no shared highlight that slides between items`,
      );
    }
  }
}

const SIDES = ["Top", "Right", "Bottom", "Left"] as const;

function borderSides(element: Element): (typeof SIDES)[number][] {
  const style = styleOf(element);
  return SIDES.filter(
    (side) =>
      Number.parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 &&
      style.getPropertyValue(`border-${side.toLowerCase()}-style`) !== "none",
  );
}

function onEdge(side: (typeof SIDES)[number], cell: Box, grid: Box): boolean {
  const near = (a: number, b: number) => Math.abs(a - b) <= 1;
  if (side === "Top") return near(cell.y, grid.y);
  if (side === "Bottom") return near(bottom(cell), bottom(grid));
  if (side === "Left") return near(cell.x, grid.x);
  return near(right(cell), right(grid));
}

function boxedTiles(lint: Lint): void {
  const { ignore, tile } = lint.context.selectors;
  if (lint.context.pageKind !== "dashboard") return;
  const tiles = shownAll(lint.root, tile, ignore);
  const grids = new Set<Element>();
  for (const element of tiles) {
    let cell: Element = element;
    while (cell.parentElement !== null && cell.parentElement.children.length === 1)
      cell = cell.parentElement;
    if (cell.parentElement !== null) grids.add(cell.parentElement);
  }
  for (const grid of grids) {
    if (borderSides(grid).length > 0)
      lint.report(
        "dashboard.boxed",
        grid,
        "Dashboard tiles sit in a framed box; keep only the dividers between them",
      );
    const box = boxOf(grid);
    const cells = [...grid.children].filter((cell) => isShown(cell, ignore));
    for (const cell of cells) {
      const outer = borderSides(cell).filter((side) => onEdge(side, boxOf(cell), box));
      if (outer.length > 0)
        lint.report(
          "dashboard.boxed",
          cell,
          `A tile draws its ${outer.join(" and ").toLowerCase()} border on the grid's outer edge`,
        );
    }
    const rows = new Map<number, number[]>();
    for (const cell of cells) {
      const cellBox = boxOf(cell);
      const key = Math.round(cellBox.y);
      rows.set(key, [...(rows.get(key) ?? []), cellBox.height]);
    }
    for (const heights of rows.values())
      if (Math.max(...heights) - Math.min(...heights) > 1)
        lint.report(
          "dashboard.boxed",
          grid,
          "Dividers between dashboard tiles stop short of the row height",
        );
  }
}

function emptyTimeline(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const view of shownAll(lint.root, '[data-slot="timeline-view"]', ignore)) {
    if (view.getAttribute("aria-busy") === "true") continue;
    if (view.querySelector('[data-slot="timeline-empty"]') !== null) continue;
    const scroller = view.querySelector('[data-scroll="sideways"]');
    if (scroller === null) continue;
    const frame = boxOf(scroller);
    const seen = [...view.querySelectorAll('[data-slot="timeline-bar"]')].some(
      (bar) => isShown(bar, ignore) && intersection(boxOf(bar), frame) !== undefined,
    );
    if (!seen)
      lint.report(
        "timeline.empty",
        view,
        "The timeline opens with no bar in view and does not say the period is empty",
      );
  }
}

const RING = /(oklch|rgba?|color)\([^)]*\)\s+0px\s+0px\s+0px\s+([\d.]+)px/g;

function ringed(style: CSSStyleDeclaration): boolean {
  return [...style.boxShadow.matchAll(RING)].some(
    ([shadow, , spread]) =>
      Number(spread) > 0 && !/\/\s*0\)/.test(shadow) && !/,\s*0\)$/.test(shadow),
  );
}

function roundedFrame(element: Element): Element | undefined {
  for (let node = element.parentElement; node !== null; node = node.parentElement) {
    const style = styleOf(node);
    if (px(style.borderTopRightRadius) > 0 || px(style.borderTopLeftRadius) > 0) return node;
  }
  return undefined;
}

function clippedOut(element: Element, line: number, frame: Element): boolean {
  for (
    let node = element.parentElement;
    node !== null && node !== frame;
    node = node.parentElement
  ) {
    if (!clips(node, "y")) continue;
    const box = boxOf(node);
    if (line < box.y - 1 || line > bottom(box) + 1) return true;
  }
  return false;
}

function dividerEdge(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const frames = new Set<Element>();
  for (const element of lint.root.querySelectorAll("*")) {
    const style = styleOf(element);
    const top = px(style.borderTopWidth) > 0 && style.borderTopStyle !== "none";
    const foot = px(style.borderBottomWidth) > 0 && style.borderBottomStyle !== "none";
    if ((!top && !foot) || px(style.borderLeftWidth) > 0 || px(style.borderRightWidth) > 0)
      continue;
    if (!isShown(element, ignore)) continue;
    const frame = roundedFrame(element);
    if (frame === undefined || floating(frame)) continue;
    const outer = boxOf(frame);
    const own = boxOf(element);
    const frameStyle = styleOf(frame);
    const reaches =
      own.x <= outer.x + px(frameStyle.borderLeftWidth) + 1 ||
      right(own) >= right(outer) - px(frameStyle.borderRightWidth) - 1;
    if (!reaches) continue;
    const radius = Math.max(
      px(frameStyle.borderTopRightRadius),
      px(frameStyle.borderTopLeftRadius),
    );
    const lines = [...(top ? [own.y] : []), ...(foot ? [bottom(own)] : [])].filter(
      (line) => line >= outer.y && line <= bottom(outer) && !clippedOut(element, line, frame),
    );
    if (lines.length === 0) continue;
    if (lines.some((line) => line - outer.y < radius || bottom(outer) - line < radius))
      lint.report("divider.edge", element, "A divider ends inside the rounded corner of its panel");
    else if (ringed(frameStyle) && !frames.has(frame)) {
      frames.add(frame);
      lint.report(
        "divider.edge",
        frame,
        px(frameStyle.borderTopWidth) > 0
          ? "A panel draws both a border and a shadow ring, so dividers meet a doubled edge"
          : "A panel draws its edge as a ring outside its clip, so dividers run into it",
      );
    }
  }
}

export const SURFACE_RULES: Readonly<Record<string, Rule>> = {
  "divider.edge": dividerEdge,
  "timeline.empty": emptyTimeline,
  "popup.width": popupWidth,
  "clip.toolbar": toolbarClip,
  "avatar.empty": emptyAvatar,
  "nav.highlight": navHighlight,
  "dashboard.boxed": boxedTiles,
  "popup.clip": popupClip,
  "popup.option-count": optionCount,
  "popup.header": popupHeader,
};
