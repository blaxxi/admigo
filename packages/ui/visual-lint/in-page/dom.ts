import type { Box, InspectContext, Proposal, Violation } from "../shared.ts";

export interface Oklch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
  readonly alpha: number;
}

export interface Lint {
  readonly context: InspectContext;
  readonly root: Element;
  readonly report: (
    rule: string,
    target: Element | Box,
    message: string,
    detail?: Readonly<Record<string, string | number>>,
  ) => void;
  readonly propose: (target: Element, suggestion: string) => void;
}

export type Rule = (lint: Lint) => void | Promise<void>;

const MARK = "data-visual-lint-mark";
const INTERACTIVE =
  "a[href], button, input, select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], [role=switch], [role=checkbox], [role=radio]";
const LEAF =
  "img, svg, canvas, video, input, select, textarea, progress, meter, hr, [role=img], [role=progressbar], [data-slot=input-group], [data-slot=field-shell]";
const SCROLLING = new Set(["auto", "scroll", "overlay"]);
const NUMBER = /^[\s$€£¥₽#+−–-]*\d[\d\s.,]*\s*[%kKmMbB]?$/u;
const DELTA = /^([+−–-]|[▲▼↑↓])\s?\d[\d.,]*\s?%?$/u;

export function boxOf(element: Element): Box {
  const rect = element.getBoundingClientRect();
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

export function right(box: Box): number {
  return box.x + box.width;
}

export function bottom(box: Box): number {
  return box.y + box.height;
}

export function unionOf(boxes: readonly Box[]): Box | undefined {
  if (boxes.length === 0) return undefined;
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const end = Math.max(...boxes.map(right));
  const foot = Math.max(...boxes.map(bottom));
  return { x: left, y: top, width: end - left, height: foot - top };
}

export function px(value: string): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function styleOf(element: Element): CSSStyleDeclaration {
  return getComputedStyle(element);
}

export function isShown(element: Element, ignore: string): boolean {
  if (element.closest(ignore) !== null) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 1 || rect.height <= 1) return false;
  if (rect.right <= 0 || rect.left >= innerWidth || rect.bottom <= 0) return false;
  if (concealed(element)) return false;
  return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

export function concealed(element: Element): boolean {
  for (let node: Element | null = element; node !== null; node = node.parentElement)
    if (visuallyHidden(node)) return true;
  return false;
}

function visuallyHidden(element: Element): boolean {
  const style = styleOf(element);
  return (
    style.clipPath.startsWith("inset(50%") ||
    /rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/u.test(style.clip)
  );
}

export function shownAll(root: ParentNode, selector: string, ignore: string): Element[] {
  return [...root.querySelectorAll(selector)].filter((element) => isShown(element, ignore));
}

export function isInteractive(element: Element): boolean {
  return element.matches(INTERACTIVE);
}

const CONTROL =
  "button, summary, [role=button], [role=tab], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], [role=treeitem], [role=switch]";

export function withinControl(element: Element): boolean {
  return element.closest(CONTROL) !== null;
}

export function isHitArea(element: Element): boolean {
  return (
    !hasBackground(element) &&
    !hasBorder(element) &&
    visibleText(element) === "" &&
    element.querySelector("svg, img") === null &&
    [...element.querySelectorAll("*")].every((child) => !hasBackground(child) && !hasBorder(child))
  );
}

export function isInline(element: Element): boolean {
  const display = styleOf(element).display;
  return display === "inline" || display === "contents";
}

export function scrolls(element: Element, axis: "x" | "y"): boolean {
  const style = styleOf(element);
  return SCROLLING.has(axis === "x" ? style.overflowX : style.overflowY);
}

export function clips(element: Element, axis: "x" | "y"): boolean {
  const style = styleOf(element);
  return (axis === "x" ? style.overflowX : style.overflowY) !== "visible";
}

export function textNodes(root: Node, ignore: string): Text[] {
  const nodes: Text[] = [];
  const visit = (scope: Node, host?: Element): void => {
    const frame = host === undefined ? undefined : boxOf(host);
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node instanceof Element) {
        if (node.shadowRoot !== null) visit(node.shadowRoot, node);
        continue;
      }
      if (!(node instanceof Text) || node.data.trim() === "") continue;
      const parent = node.parentElement;
      if (parent === null || parent.closest("script, style, noscript, svg, template") !== null)
        continue;
      if (!isShown(parent, ignore)) continue;
      if (frame !== undefined) {
        const box = textBox(node);
        if (box === undefined || box.y < frame.y - 1 || bottom(box) > bottom(frame) + 1) continue;
      }
      nodes.push(node);
    }
  };
  if (root instanceof Element && root.shadowRoot !== null) visit(root.shadowRoot, root);
  visit(root);
  return nodes;
}

export function hostOf(node: Node): Element | undefined {
  const root = node.getRootNode();
  return root instanceof ShadowRoot ? root.host : undefined;
}

export function textBox(node: Text): Box | undefined {
  const range = document.createRange();
  range.selectNodeContents(node);
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return undefined;
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

export function ownText(element: Element): string {
  return [...element.childNodes]
    .filter((node): node is Text => node instanceof Text)
    .map((node) => node.data)
    .join("")
    .trim();
}

export function visibleText(element: Element): string {
  const own =
    element instanceof HTMLElement ? element.innerText.trim() : (element.textContent ?? "").trim();
  if (own !== "") return own;
  return textNodes(element, "[data-visual-lint-ignore]")
    .map((node) => node.data.trim())
    .join("");
}

export function isNumeric(text: string): boolean {
  return NUMBER.test(text.trim());
}

export function isDelta(text: string): boolean {
  return DELTA.test(text.trim());
}

function lineBox(node: Text, box: Box): Box {
  const parent = node.parentElement;
  if (parent === null) return box;
  const lineHeight = px(styleOf(parent).lineHeight);
  if (lineHeight <= box.height) return box;
  const lines = Math.max(1, Math.round(box.height / lineHeight));
  const leading = (lineHeight * lines - box.height) / 2;
  return { x: box.x, y: box.y - leading, width: box.width, height: box.height + leading * 2 };
}

export interface LeafOptions {
  readonly ignore: string;
  readonly stopAt?: (element: Element) => boolean;
  readonly skip?: (element: Element) => boolean;
  readonly lineBoxes?: boolean;
  readonly scrollers?: boolean;
}

export function leaves(root: Element, options: LeafOptions): Box[] {
  const boxes: Box[] = [];
  const visit = (element: Element): void => {
    for (const child of element.children) {
      if (options.skip?.(child) === true) continue;
      if (!isShown(child, options.ignore)) {
        if (isInline(child) || styleOf(child).display === "contents") visit(child);
        continue;
      }
      if (
        options.stopAt?.(child) === true ||
        (options.scrollers !== false && scrolls(child, "y")) ||
        child.matches(LEAF) ||
        isGlyphSlot(child)
      ) {
        boxes.push(boxOf(child));
        continue;
      }
      if (
        child.children.length === 0 &&
        ownText(child) === "" &&
        (hasPaint(child) || child.shadowRoot !== null)
      ) {
        boxes.push(boxOf(child));
        continue;
      }
      if (isTile(child, root)) boxes.push(boxOf(child));
      visit(child);
    }
  };
  visit(root);
  for (const node of textNodes(root, options.ignore)) {
    if (options.stopAt !== undefined && insideStop(node, root, options.stopAt)) continue;
    if (options.skip !== undefined && insideStop(node, root, options.skip)) continue;
    const box = textBox(node);
    if (box !== undefined) boxes.push(options.lineBoxes === true ? lineBox(node, box) : box);
  }
  return boxes.filter((box) => box.width > 0 && box.height > 0);
}

const GLYPH_SLOT_MAX = 24;

function isGlyphSlot(element: Element): boolean {
  const box = boxOf(element);
  const [only] = element.children;
  if (
    element.children.length !== 1 ||
    only === undefined ||
    ownText(element) !== "" ||
    hasPaint(element) ||
    Math.abs(box.width - box.height) > 1 ||
    box.width > GLYPH_SLOT_MAX
  )
    return false;
  const inner = boxOf(only);
  return hasPaint(only) && inner.width < box.width && only.children.length === 0;
}

function isTile(element: Element, root: Element): boolean {
  if (!hasBackground(element) && !hasBorder(element)) return false;
  const box = boxOf(element);
  const outer = boxOf(root);
  const small = box.width * box.height < outer.width * outer.height * 0.25;
  const inline = box.height <= outer.height * 0.75;
  const chip = inline && styleOf(element).display.startsWith("inline");
  return (small || inline) && (box.width <= 160 || chip);
}

function insideStop(node: Node, root: Element, stopAt: (element: Element) => boolean): boolean {
  for (
    let element = node.parentElement;
    element !== null && element !== root;
    element = element.parentElement
  ) {
    if (stopAt(element) || element.matches(LEAF)) return true;
  }
  return false;
}

const colorCache = new Map<string, Oklch>();
let colorContext: CanvasRenderingContext2D | null | undefined;

function canvasContext(): CanvasRenderingContext2D | null {
  if (colorContext === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    colorContext = canvas.getContext("2d", { willReadFrequently: true });
  }
  return colorContext;
}

function linear(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function oklch(css: string): Oklch {
  const cached = colorCache.get(css);
  if (cached !== undefined) return cached;
  const context = canvasContext();
  let result: Oklch = { l: 0, c: 0, h: 0, alpha: 0 };
  if (context !== null) {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = "rgba(0,0,0,0)";
    context.fillStyle = css;
    context.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data;
    const r = linear(red);
    const g = linear(green);
    const b = linear(blue);
    const lms = [
      Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
      Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b),
    ] as const;
    const lightness = 0.2104542553 * lms[0] + 0.793617785 * lms[1] - 0.0040720468 * lms[2];
    const a = 1.9779984951 * lms[0] - 2.428592205 * lms[1] + 0.4505937099 * lms[2];
    const bb = 0.0259040371 * lms[0] + 0.7827717662 * lms[1] - 0.808675766 * lms[2];
    const hue = (Math.atan2(bb, a) * 180) / Math.PI;
    result = {
      l: lightness,
      c: Math.hypot(a, bb),
      h: hue < 0 ? hue + 360 : hue,
      alpha: alpha / 255,
    };
  }
  colorCache.set(css, result);
  return result;
}

const luminanceCache = new Map<string, { readonly y: number; readonly alpha: number }>();

export function luminanceOf(css: string): { readonly y: number; readonly alpha: number } {
  const cached = luminanceCache.get(css);
  if (cached !== undefined) return cached;
  const context = canvasContext();
  let result = { y: 0, alpha: 0 };
  if (context !== null) {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = "rgba(0,0,0,0)";
    context.fillStyle = css;
    context.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data;
    result = {
      y: 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue),
      alpha: alpha / 255,
    };
  }
  luminanceCache.set(css, result);
  return result;
}

export function contrastRatio(first: string, second: string): number {
  const a = luminanceOf(first).y;
  const b = luminanceOf(second).y;
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function surfaceColor(element: Element): string {
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    const color = styleOf(node).backgroundColor;
    if (luminanceOf(color).alpha >= 0.98) return color;
  }
  return "rgb(255, 255, 255)";
}

export function colorDistance(first: string, second: string): number {
  const a = oklch(first);
  const b = oklch(second);
  return Math.abs(a.l - b.l) + Math.abs(a.c - b.c) + Math.abs(a.alpha - b.alpha);
}

export function hasBackground(element: Element): boolean {
  const style = styleOf(element);
  return oklch(style.backgroundColor).alpha > 0.02 || style.backgroundImage !== "none";
}

export function hasBorder(
  element: Element,
  sides: readonly string[] = ["top", "right", "bottom", "left"],
): boolean {
  const style = styleOf(element);
  return sides.some(
    (side) =>
      px(style.getPropertyValue(`border-${side}-width`)) > 0 &&
      style.getPropertyValue(`border-${side}-style`) !== "none" &&
      oklch(style.getPropertyValue(`border-${side}-color`)).alpha > 0.02,
  );
}

export function hasPaint(element: Element): boolean {
  return hasBackground(element) || hasBorder(element) || styleOf(element).boxShadow !== "none";
}

export function isCard(element: Element, context: InspectContext): boolean {
  const { selectors } = context;
  if (element.matches(selectors.card)) return true;
  if (element.matches(selectors.notCard) || element.closest(selectors.notCard) !== null)
    return false;
  if (element === document.body || element === document.documentElement) return false;
  if (element.matches("img, video, canvas, picture, iframe")) return false;
  if (
    isInteractive(element) ||
    element.matches(
      "table, thead, tbody, tr, td, th, [role=row], [role=cell], [role=gridcell], [role=columnheader]",
    )
  )
    return false;
  const box = boxOf(element);
  if (box.width < 120 || box.height < 48) return false;
  if (px(styleOf(element).borderTopLeftRadius) < 6) return false;
  if (element.closest("svg") !== null) return false;
  return isFramed(element);
}

export interface ShadowLayer {
  readonly x: number;
  readonly y: number;
  readonly blur: number;
  readonly size: number;
  readonly inset: boolean;
}

export function shadowLayers(shadow: string): ShadowLayer[] {
  if (shadow === "none") return [];
  return shadow.split(/,(?![^(]*\))/u).flatMap((layer) => {
    const color = /(rgba?|oklch|oklab|hsla?|color|lab|lch)\([^)]*\)/u.exec(layer);
    if (color !== null && oklch(color[0]).alpha < 0.05) return [];
    const lengths = (layer.replace(color?.[0] ?? "", "").match(/-?[\d.]+px/gu) ?? []).map(px);
    const [x = 0, y = 0, blur = 0, size = 0] = lengths;
    return [{ x, y, blur, size, inset: layer.includes("inset") }];
  });
}

const OPPOSITE_SIDES = [
  ["top", "bottom"],
  ["left", "right"],
] as const;

function isFramed(element: Element): boolean {
  if (OPPOSITE_SIDES.some((sides) => sides.every((side) => hasBorder(element, [side]))))
    return true;
  return shadowLayers(styleOf(element).boxShadow).some((layer) => layer.blur + layer.size > 0);
}

export function cardsIn(root: Element, context: InspectContext): Element[] {
  return [...root.querySelectorAll("*")].filter(
    (element) => isShown(element, context.selectors.ignore) && isCard(element, context),
  );
}

export function innerBox(element: Element): Box {
  const box = boxOf(element);
  const style = styleOf(element);
  const left = px(style.borderLeftWidth) + px(style.paddingLeft);
  const top = px(style.borderTopWidth) + px(style.paddingTop);
  const end = px(style.borderRightWidth) + px(style.paddingRight);
  const foot = px(style.borderBottomWidth) + px(style.paddingBottom);
  return {
    x: box.x + left,
    y: box.y + top,
    width: Math.max(0, box.width - left - end),
    height: Math.max(0, box.height - top - foot),
  };
}

export function borderBox(element: Element): Box {
  const box = boxOf(element);
  const style = styleOf(element);
  const left = px(style.borderLeftWidth);
  const top = px(style.borderTopWidth);
  return {
    x: box.x + left,
    y: box.y + top,
    width: box.width - left - px(style.borderRightWidth),
    height: box.height - top - px(style.borderBottomWidth),
  };
}

function cssIdent(value: string): string {
  return CSS.escape(value);
}

export function selectorOf(element: Element): string {
  const parts: string[] = [];
  let node: Element | null = element;
  while (node !== null && node !== document.documentElement && parts.length < 5) {
    if (
      node.id !== "" &&
      /^[A-Za-z][\w-]*$/.test(node.id) &&
      !/^base-ui-|_r_|^radix-/u.test(node.id)
    ) {
      parts.unshift(`#${cssIdent(node.id)}`);
      break;
    }
    let part = node.tagName.toLowerCase();
    const slot = node.getAttribute("data-slot");
    if (slot !== null) part += `[data-slot="${slot}"]`;
    const role = node.getAttribute("role");
    if (slot === null && role !== null) part += `[role="${role}"]`;
    const parent: Element | null = node.parentElement;
    if (parent !== null && parent.children.length > 1) {
      part += `:nth-child(${[...parent.children].indexOf(node) + 1})`;
    }
    parts.unshift(part);
    node = parent;
  }
  return parts.join(" > ");
}

export function markOf(element: Element): string {
  const existing = element.getAttribute(MARK);
  if (existing !== null) return existing;
  const mark = `m${document.querySelectorAll(`[${MARK}]`).length + 1}`;
  element.setAttribute(MARK, mark);
  return mark;
}

export function locate(mark: string): Box | undefined {
  const element = document.querySelector(`[${MARK}="${cssIdent(mark)}"]`);
  return element === null ? undefined : boxOf(element);
}

interface FontMetrics {
  readonly ascent: number;
  readonly descent: number;
}

const metricCache = new Map<string, FontMetrics>();

function fontOf(style: CSSStyleDeclaration): string {
  return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}

function measure(style: CSSStyleDeclaration, text: string): TextMetrics | undefined {
  const context = canvasContext();
  if (context === null) return undefined;
  context.font = fontOf(style);
  return context.measureText(text);
}

function metrics(style: CSSStyleDeclaration): FontMetrics {
  const font = fontOf(style);
  const cached = metricCache.get(font);
  if (cached !== undefined) return cached;
  const measured = measure(style, "Hxg");
  const result = {
    ascent: measured?.fontBoundingBoxAscent ?? px(style.fontSize) * 0.8,
    descent: measured?.fontBoundingBoxDescent ?? px(style.fontSize) * 0.2,
  };
  metricCache.set(font, result);
  return result;
}

function firstCharBox(node: Text): Box | undefined {
  const start = node.data.search(/\S/);
  if (start < 0) return undefined;
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, start + 1);
  const rect = range.getBoundingClientRect();
  if (rect.height === 0) return undefined;
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

export function baselineOfText(node: Text): number | undefined {
  const parent = node.parentElement;
  const box = firstCharBox(node);
  if (parent === null || box === undefined) return undefined;
  const { ascent, descent } = metrics(styleOf(parent));
  return box.y + (box.height - (ascent + descent)) / 2 + ascent;
}

export function opticalCenterOf(node: Text): number | undefined {
  const parent = node.parentElement;
  const baseline = baselineOfText(node);
  if (parent === null || baseline === undefined) return undefined;
  const cap =
    measure(styleOf(parent), "H")?.actualBoundingBoxAscent ?? px(styleOf(parent).fontSize) * 0.7;
  return baseline - cap / 2;
}

export function baselineOf(element: Element, ignore: string): number | undefined {
  const [first] = textNodes(element, ignore);
  return first === undefined ? undefined : baselineOfText(first);
}

export function inkBox(node: Text): Box | undefined {
  const parent = node.parentElement;
  const box = textBox(node);
  if (parent === null || box === undefined) return undefined;
  const style = styleOf(parent);
  const text =
    style.textTransform === "uppercase" ? node.data.trim().toUpperCase() : node.data.trim();
  const measured = measure(style, text);
  const baseline = baselineOfText(node);
  if (measured === undefined || baseline === undefined) return box;
  const left = box.x - measured.actualBoundingBoxLeft;
  const top = baseline - measured.actualBoundingBoxAscent;
  return {
    x: left,
    y: top,
    width: measured.actualBoundingBoxLeft + measured.actualBoundingBoxRight,
    height: measured.actualBoundingBoxAscent + measured.actualBoundingBoxDescent,
  };
}

export function overlapsVertically(a: Box, b: Box): boolean {
  return a.y < bottom(b) - 1 && b.y < bottom(a) - 1;
}

export interface Row<T> {
  readonly items: T[];
  top: number;
  bottom: number;
}

export function rowsOf<T>(items: readonly T[], boxOfItem: (item: T) => Box): Row<T>[] {
  const sorted = [...items].sort((a, b) => boxOfItem(a).y - boxOfItem(b).y);
  const rows: Row<T>[] = [];
  for (const item of sorted) {
    const box = boxOfItem(item);
    const row = rows.at(-1);
    if (row !== undefined && box.y < row.bottom - 1) {
      row.items.push(item);
      row.bottom = Math.max(row.bottom, bottom(box));
    } else {
      rows.push({ items: [item], top: box.y, bottom: bottom(box) });
    }
  }
  return rows;
}

export function intervalGaps(
  intervals: readonly (readonly [number, number])[],
): { readonly start: number; readonly end: number }[] {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const gaps: { start: number; end: number }[] = [];
  let reach = sorted[0]?.[1] ?? 0;
  for (const [start, end] of sorted.slice(1)) {
    if (start > reach) gaps.push({ start: reach, end: start });
    reach = Math.max(reach, end);
  }
  return gaps;
}

export function patternsOf(sources: readonly string[]): RegExp[] {
  return sources.map((source) => new RegExp(source, "iu"));
}

export function matchesAny(text: string, patterns: readonly RegExp[]): RegExp | undefined {
  return patterns.find((pattern) => pattern.test(text));
}

export function mainOf(context: InspectContext): Element | undefined {
  return shownAll(document, context.selectors.main, context.selectors.ignore)[0];
}

export function collector(context: InspectContext, root: Element) {
  const violations: Violation[] = [];
  const proposals: Proposal[] = [];
  const seen = new Set<string>();
  const lint: Lint = {
    context,
    root,
    report(rule, target, message, detail) {
      const isElement = target instanceof Element;
      const selector = isElement ? selectorOf(target) : "";
      const key = `${rule}|${selector}|${message}`;
      if (seen.has(key)) return;
      seen.add(key);
      violations.push({
        rule,
        message,
        selector,
        rect: isElement ? boxOf(target) : target,
        ...(isElement ? { mark: markOf(target) } : {}),
        ...(detail === undefined ? {} : { detail }),
      });
    },
    propose(target, suggestion) {
      const selector = selectorOf(target);
      if (!proposals.some((proposal) => proposal.selector === selector))
        proposals.push({ selector, suggestion });
    },
  };
  return { lint, violations, proposals };
}
