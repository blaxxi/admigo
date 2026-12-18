import type { Box } from "../shared.ts";
import {
  borderBox,
  boxOf,
  hasBackground,
  hasBorder,
  isNumeric,
  isShown,
  px,
  shownAll,
  styleOf,
} from "./dom.ts";
import type { Lint, Rule } from "./dom.ts";
import { CELLS } from "./layout.ts";

const FIELDS =
  "input:not([type=checkbox], [type=radio], [type=hidden], [type=range], [type=file], [type=color], [type=submit], [type=button]), textarea, select, [role=combobox], [data-slot=select-trigger], [data-slot=toggle-group], [data-slot=input-group]";
const FORMS = "form, [data-slot=inline-editor]";
const UNSETTLED =
  ":focus-within, :hover, [aria-invalid=true], :has([aria-invalid=true]), :disabled, [data-disabled], [data-invalid]";
const SURFACE_CLIMB = 3;
const TRACKS = "[role=group], [role=radiogroup], [role=tablist], [data-slot=toggle-group]";
const SEGMENTS =
  ":scope > button, :scope > [role=radio], :scope > [role=tab], :scope > [role=menuitemradio], :scope > a";
const SELECTED =
  "[aria-pressed=true], [aria-checked=true], [aria-selected=true], [aria-current=page], [data-pressed]";
const THUMB = "[data-slot=segment-thumb]";
const SEPARATORS = "[role=separator], [data-slot=separator]";
const MIN_SEGMENTS = 2;
const BOX_SIDES = ["top", "right", "left"];
const MIN_INSET = 1;
const RADIUS_TOLERANCE = 2;
const CLICKABLE =
  "a[href], button, summary, label[for], [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], [role=switch], [role=checkbox], [role=radio], [role=treeitem]";
const INERT_CLICK = ":disabled, [aria-disabled=true], [data-disabled], [inert] *, input, textarea";
const ARROWS = new Set(["auto", "default"]);

function surfaceOf(field: Element, form: Element): Element {
  if (hasBorder(field)) return field;
  let node = field.parentElement;
  for (let step = 0; node !== null && node !== form && step < SURFACE_CLIMB; step += 1) {
    if (node.querySelectorAll(FIELDS).length > 1) break;
    if (hasBorder(node)) return node;
    node = node.parentElement;
  }
  return field;
}

function signatureOf(surface: Element): string {
  const style = styleOf(surface);
  const fill = hasBackground(surface) ? style.backgroundColor : "none";
  const edge = hasBorder(surface) ? `${style.borderTopWidth} ${style.borderTopColor}` : "none";
  return `${fill} / ${edge}`;
}

const VOID_SHARE = 0.3;
const NARROW_FORM = 560;
const DIALOGS = "[role=dialog], [role=alertdialog]";
const MIN_FORM = 200;
const MIN_VOID_FIELDS = 2;

function stackedFields(form: Element, ignore: string): Element[] {
  return shownAll(form, FIELDS, ignore).filter(
    (field) =>
      field.closest(CELLS) === null &&
      field.parentElement?.closest(FIELDS) === null &&
      field.closest(FORMS) === form,
  );
}

function controlSurface(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const form of shownAll(lint.root, FORMS, ignore)) {
    const fields = stackedFields(form, ignore);
    const surfaces = [...new Set(fields.map((field) => surfaceOf(field, form)))].filter(
      (surface) => !surface.matches(UNSETTLED),
    );
    const counts = new Map<string, number>();
    for (const surface of surfaces) {
      const signature = signatureOf(surface);
      counts.set(signature, (counts.get(signature) ?? 0) + 1);
    }
    if (counts.size < 2) continue;
    const [common] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    for (const surface of surfaces) {
      const signature = signatureOf(surface);
      if (signature !== common)
        lint.report(
          "form.control-surface",
          surface,
          `Control draws ${signature} while the other fields draw ${common}`,
          { surface: signature, common: common ?? "" },
        );
    }
  }
}

const LINE_MATES = "button, [role=button], [data-slot=toggle-group]";
const FIT_CONTENT = "[data-slot=toggle-group]";

function sharesLine(box: Box, other: Box): boolean {
  const middle = box.y + box.height / 2;
  return other.y <= middle && other.y + other.height >= middle;
}

function emptyShare(boxes: readonly Box[], start: number, end: number): number {
  const left = Math.min(...boxes.map((box) => box.x));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  return Math.max(end - right, left - start) / (end - start);
}

function reportVoid(lint: Lint, element: Element, share: number, subject: string): void {
  lint.report(
    "void.form",
    element,
    `${subject} ${String(Math.round(share * 100))}% of the form width empty on one side`,
    { empty: Math.round(share * 100), threshold: Math.round(VOID_SHARE * 100) },
  );
}

function formVoid(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const form of shownAll(lint.root, FORMS, ignore)) {
    const style = styleOf(form);
    if (style.display.includes("flex") && !style.flexDirection.startsWith("column")) continue;
    const fields = stackedFields(form, ignore);
    const box = boxOf(form);
    const start = box.x + px(style.paddingLeft);
    const end = box.x + box.width - px(style.paddingRight);
    const width = end - start;
    const dialog = form.closest(DIALOGS) !== null;
    if (fields.length === 0 || width < MIN_FORM || (width > NARROW_FORM && !dialog)) continue;
    const surfaces = [...new Set(fields.map((field) => surfaceOf(field, form)))];
    const boxes = surfaces.map(boxOf);
    if (!dialog) {
      const share = emptyShare(boxes, start, end);
      if (fields.length >= MIN_VOID_FIELDS && share > VOID_SHARE)
        reportVoid(lint, form, share, "Fields leave");
      continue;
    }
    const mates = [...boxes, ...shownAll(form, LINE_MATES, ignore).map(boxOf)];
    surfaces.forEach((surface, index) => {
      const own = boxes[index];
      if (own === undefined || surface.matches(FIT_CONTENT)) return;
      const share = emptyShare(
        mates.filter((mate) => sharesLine(own, mate)),
        start,
        end,
      );
      if (share > VOID_SHARE) reportVoid(lint, surface, share, "A field and its line leave");
    });
  }
}

function radiusOf(element: Element): number {
  return px(styleOf(element).borderTopLeftRadius);
}

function insetOf(inner: Box, outer: Box): number {
  return Math.min(
    inner.x - outer.x,
    inner.y - outer.y,
    outer.x + outer.width - inner.x - inner.width,
    outer.y + outer.height - inner.y - inner.height,
  );
}

function segmentedTrack(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const track of shownAll(lint.root, TRACKS, ignore)) {
    if (!hasBackground(track) && !hasBorder(track, BOX_SIDES)) continue;
    const segments = [...track.querySelectorAll(SEGMENTS)];
    if (segments.length < MIN_SEGMENTS) continue;
    const thumb = track.querySelector(`:scope > ${THUMB}`);
    const chosen = segments.find((segment) => segment.matches(SELECTED));
    const face = thumb ?? (chosen !== undefined && hasBackground(chosen) ? chosen : undefined);
    if (face !== undefined) {
      const padding = borderBox(track);
      const box = boxOf(face);
      const gap = insetOf(box, padding);
      if (gap < MIN_INSET - 0.5)
        lint.report(
          "segmented.track",
          face,
          `Selected segment sits ${Math.round(gap * 10) / 10}px from the track edge; inset it by at least ${MIN_INSET}px`,
          { inset: Math.round(gap * 10) / 10 },
        );
      const expected = Math.max(0, radiusOf(track) - (box.y - boxOf(track).y));
      const radius = radiusOf(face);
      if (Math.abs(radius - expected) > RADIUS_TOLERANCE)
        lint.report(
          "segmented.track",
          face,
          `Selected segment radius is ${radius}px; inside this track it should be about ${Math.round(expected)}px`,
          { radius, expected: Math.round(expected) },
        );
    }
    const split =
      track.querySelector(`:scope > ${SEPARATORS}`) !== null ||
      segments.some((segment, index) => {
        if (index === 0) return false;
        const style = styleOf(segment);
        return (
          (px(style.borderLeftWidth) > 0 && style.borderLeftStyle !== "none") ||
          (px(style.borderRightWidth) > 0 && style.borderRightStyle !== "none")
        );
      });
    if (split)
      lint.report(
        "segmented.track",
        track,
        "Segments are split by separator lines; let the gap and the selected fill divide them",
        {},
      );
  }
}

function pointerCursor(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const element of shownAll(lint.root, CLICKABLE, ignore)) {
    if (element.matches(INERT_CLICK)) continue;
    const cursor = styleOf(element).cursor;
    if (ARROWS.has(cursor))
      lint.report(
        "cursor.pointer",
        element,
        `Clickable ${element.getAttribute("role") ?? element.tagName.toLowerCase()} shows the ${cursor} cursor`,
        { cursor },
      );
  }
}

const TEXT_INPUTS =
  "input:not([type=checkbox], [type=radio], [type=hidden], [type=range], [type=file], [type=color], [type=submit], [type=button]), textarea";
const INSET_TOLERANCE = 1.5;
const MAX_FOCUS_PROBES = 24;

function shellOf(input: Element): Element | undefined {
  if (hasBorder(input)) return undefined;
  let node = input.parentElement;
  for (let step = 0; node !== null && step < SURFACE_CLIMB; step += 1) {
    if (node.querySelectorAll(TEXT_INPUTS).length > 1) return undefined;
    if (hasBorder(node)) return node;
    node = node.parentElement;
  }
  return undefined;
}

function glyphBox(element: Element): { readonly left: number; readonly right: number } | undefined {
  const svg = element.matches("svg") ? element : element.querySelector("svg");
  if (svg !== null) {
    const box = svg.getBoundingClientRect();
    return box.width > 1 ? { left: box.left, right: box.right } : undefined;
  }
  if ((element.textContent ?? "").trim() === "") return undefined;
  const range = document.createRange();
  range.selectNodeContents(element);
  const box = range.getBoundingClientRect();
  return box.width > 1 ? { left: box.left, right: box.right } : undefined;
}

function textEdges(input: Element): { readonly left: number; readonly right: number } {
  const box = input.getBoundingClientRect();
  const style = styleOf(input);
  return {
    left: box.left + px(style.borderLeftWidth) + px(style.paddingLeft),
    right: box.right - px(style.borderRightWidth) - px(style.paddingRight),
  };
}

function adornmentInset(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const input of shownAll(lint.root, TEXT_INPUTS, ignore)) {
    const shell = shellOf(input);
    if (shell === undefined || shell.closest(UNSETTLED) !== null) continue;
    const parts = [...shell.querySelectorAll(":scope > *")].filter(
      (part) => !part.contains(input) && isShownPart(part),
    );
    if (parts.length === 0) continue;
    const box = shell.getBoundingClientRect();
    const style = styleOf(shell);
    const inner = {
      left: box.left + px(style.borderLeftWidth),
      right: box.right - px(style.borderRightWidth),
    };
    const text = textEdges(input);
    const inputBox = input.getBoundingClientRect();
    const glyphs = parts.flatMap((part) => {
      const glyph = glyphBox(part);
      return glyph === undefined ? [] : [glyph];
    });
    const leading = glyphs.filter((glyph) => glyph.right <= inputBox.left + 1);
    const trailing = glyphs.filter((glyph) => glyph.left >= inputBox.right - 1);
    const endAligned = ["right", "end"].includes(styleOf(input).textAlign);
    const start = leading.length > 0 ? Math.min(...leading.map((glyph) => glyph.left)) : text.left;
    const end =
      trailing.length > 0
        ? Math.max(...trailing.map((glyph) => glyph.right))
        : endAligned
          ? text.right
          : undefined;
    if (end === undefined || (leading.length === 0 && trailing.length === 0)) continue;
    const left = start - inner.left;
    const right = inner.right - end;
    if (Math.abs(left - right) > INSET_TOLERANCE)
      lint.report(
        "field.adornment-inset",
        shell,
        `Field content starts ${Math.round(left * 10) / 10}px from the left edge but ends ${Math.round(right * 10) / 10}px from the right; inset adornments like the text padding`,
        { left: Math.round(left * 10) / 10, right: Math.round(right * 10) / 10 },
      );
  }
}

function isShownPart(part: Element): boolean {
  const box = part.getBoundingClientRect();
  return box.width > 1 && box.height > 1 && styleOf(part).visibility !== "hidden";
}

function alpha(color: string): number {
  const match = /rgba?\(([^)]+)\)/.exec(color);
  if (match === null) return color === "transparent" ? 0 : 1;
  const parts = (match[1] ?? "").split(/[\s,/]+/).filter((part) => part !== "");
  return parts.length > 3 ? Number.parseFloat(parts[3] ?? "1") : 1;
}

function doubleRing(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const previous = document.activeElement;
  const inputs = shownAll(lint.root, TEXT_INPUTS, ignore)
    .filter((input) => !(input as HTMLInputElement).disabled)
    .slice(0, MAX_FOCUS_PROBES);
  for (const input of inputs) {
    const surface = shellOf(input) ?? input;
    (input as HTMLElement).focus({ preventScroll: true });
    if (document.activeElement !== input) continue;
    const style = styleOf(surface);
    const ring = style.outlineStyle !== "none" && px(style.outlineWidth) > 0;
    const border = px(style.borderTopWidth);
    const separate = px(style.outlineOffset) > -border;
    const shown = border > 0 && alpha(style.borderTopColor) > 0;
    const twoColors = style.borderTopColor !== style.outlineColor;
    if (ring && shown && separate && twoColors)
      lint.report(
        "focus.double-ring",
        surface,
        "The focused field draws its border and a separate focus ring; show one ring that covers the border",
        { border: style.borderTopColor, ring: style.outlineColor },
      );
    (input as HTMLElement).blur();
  }
  if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
}

const ROW_FIELDS =
  "input:not([type=checkbox], [type=radio], [type=hidden], [type=range], [type=file], [type=color], [type=submit], [type=button]), select, [role=combobox], [data-slot=select-trigger], [data-slot=input-group]";
const ROW_CONTROLS = `${ROW_FIELDS}, [data-slot=toggle-group], button, [role=button], [role=switch], [role=checkbox]`;
const CENTER_ONLY = "[role=switch], [role=checkbox]";
const ROW_CLIMB = 4;
const ROW_TOLERANCE = 1.5;

interface Placed {
  readonly element: Element;
  readonly box: DOMRect;
  readonly field: boolean;
}

function isFlexRow(element: Element): boolean {
  const style = styleOf(element);
  return style.display.endsWith("flex") && !style.flexDirection.startsWith("column");
}

function rowsOf(fields: readonly Element[]): Set<Element> {
  const rows = new Set<Element>();
  for (const field of fields) {
    let node = field.parentElement;
    for (let step = 0; node !== null && step < ROW_CLIMB; step += 1) {
      if (isFlexRow(node) && node.children.length > 1) rows.add(node);
      node = node.parentElement;
    }
  }
  return rows;
}

function controlOf(row: Element, child: Element, ignore: string): Placed | undefined {
  const all = [child, ...child.querySelectorAll(ROW_CONTROLS)].filter(
    (element) => element.matches(ROW_CONTROLS) && isShown(element, ignore),
  );
  const fields = all
    .filter((element) => element.matches(ROW_FIELDS))
    .map((element) => surfaceOf(element, row));
  const surfaces = [...new Set(fields)];
  const groups = all.filter((element) => element.matches("[data-slot=toggle-group]"));
  const others = all.filter(
    (element) =>
      !element.matches(ROW_FIELDS) &&
      ![...surfaces, ...groups].some((outer) => outer !== element && outer.contains(element)),
  );
  const top = [...surfaces, ...others];
  if (top.length !== 1) return undefined;
  const [element] = top;
  if (element === undefined || element.matches("textarea")) return undefined;
  return { element, box: element.getBoundingClientRect(), field: surfaces.includes(element) };
}

function overlaps(a: DOMRect, b: DOMRect): boolean {
  return a.top < b.bottom && b.top < a.bottom;
}

function sized(placed: Placed): boolean {
  if (placed.field || placed.element.matches("[data-slot=toggle-group]")) return true;
  if (placed.element.matches(CENTER_ONLY)) return false;
  return hasBorder(placed.element) || hasBackground(placed.element);
}

function rowAlign(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  const fields = shownAll(lint.root, ROW_FIELDS, ignore).filter(
    (field) => field.closest(CELLS) === null && field.closest(UNSETTLED) === null,
  );
  for (const row of rowsOf(fields)) {
    const lines: { readonly box: DOMRect; readonly controls: Placed[] }[] = [];
    for (const child of row.children) {
      if (!isShown(child, ignore)) continue;
      const placed = controlOf(row, child, ignore);
      if (placed === undefined) continue;
      const box = child.getBoundingClientRect();
      const line = lines.find((candidate) => overlaps(candidate.box, box));
      if (line === undefined) lines.push({ box, controls: [placed] });
      else line.controls.push(placed);
    }
    for (const { controls } of lines) {
      const reference = controls.find((placed) => placed.field);
      if (reference === undefined || controls.length < 2) continue;
      const center = reference.box.top + reference.box.height / 2;
      for (const placed of controls) {
        if (placed === reference) continue;
        const offset = placed.box.top + placed.box.height / 2 - center;
        const taller = placed.box.height - reference.box.height;
        if (Math.abs(offset) > ROW_TOLERANCE)
          lint.report(
            "form.row-align",
            placed.element,
            `Control sits ${Math.round(Math.abs(offset) * 10) / 10}px ${offset > 0 ? "below" : "above"} the center of the input it shares a row with`,
            { offset: Math.round(offset * 10) / 10 },
          );
        else if (sized(placed) && Math.abs(taller) > ROW_TOLERANCE)
          lint.report(
            "form.row-align",
            placed.element,
            `Control is ${Math.round(placed.box.height)}px high beside a ${Math.round(reference.box.height)}px input in the same row`,
            { height: Math.round(placed.box.height), input: Math.round(reference.box.height) },
          );
      }
    }
  }
}

const TYPED =
  "input:not([type=checkbox], [type=radio], [type=hidden], [type=range], [type=file], [type=color], [type=submit], [type=button], [type=reset]), textarea, select, [contenteditable]:not([contenteditable=false])";
const COARSE = "(pointer: coarse)";
const ZOOM_FREE_PX = 16;

function touchText(lint: Lint): void {
  if (!matchMedia(COARSE).matches) return;
  const { ignore } = lint.context.selectors;
  for (const field of shownAll(lint.root, TYPED, ignore)) {
    const size = px(styleOf(field).fontSize);
    if (size < ZOOM_FREE_PX)
      lint.report(
        "form.touch-text",
        field,
        `Field text is ${Math.round(size * 10) / 10}px on a touch screen; under ${ZOOM_FREE_PX}px a phone zooms the page when the field takes focus`,
        { size },
      );
  }
}

function nativeFile(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const input of shownAll(lint.root, "input[type=file]", ignore))
    lint.report(
      "form.native-file",
      input,
      "The browser's own file control is on screen; it ignores the theme and reads differently in every browser",
    );
}

const NAMED_CONTROLS = "button, a[href], [role=button], [role=link]";
const NUMBERED_PLACES = "nav, [role=grid], [role=navigation], [data-slot=pagination]";

function spokenText(element: Element): string {
  if (element.getAttribute("aria-hidden") === "true") return "";
  if (element.childElementCount === 0) return element.textContent ?? "";
  return [...element.childNodes]
    .map((node) => (node instanceof Element ? spokenText(node) : (node.textContent ?? "")))
    .join("");
}

function spokenName(element: Element): string {
  const label = element.getAttribute("aria-label");
  if (label !== null && label.trim() !== "") return label.trim();
  const ids = element.getAttribute("aria-labelledby");
  if (ids !== null) {
    const text = ids
      .split(/\s+/)
      .map((id) => element.ownerDocument.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
    if (text !== "") return text;
  }
  return spokenText(element).trim();
}

const NOT_DIALED = /[^\d+]/g;

function dialsItsName(control: Element, name: string): boolean {
  const href = control.getAttribute("href") ?? "";
  if (!href.toLowerCase().startsWith("tel:")) return false;
  const digits = name.replaceAll(NOT_DIALED, "");
  return digits !== "" && digits === dialed(href.slice(4));
}

function dialed(number: string): string {
  try {
    return decodeURIComponent(number).replaceAll(NOT_DIALED, "");
  } catch {
    return number.replaceAll(NOT_DIALED, "");
  }
}

function bareNumber(lint: Lint): void {
  const { ignore } = lint.context.selectors;
  for (const control of shownAll(lint.root, NAMED_CONTROLS, ignore)) {
    if (control.closest(NUMBERED_PLACES) !== null) continue;
    const name = spokenName(control);
    if (name !== "" && !name.startsWith("#") && isNumeric(name) && !dialsItsName(control, name))
      lint.report(
        "name.bare-number",
        control,
        `A screen reader announces this control as "${name}" with nothing that says what the number counts or what the control does`,
        { name },
      );
  }
}

export const CONTROL_RULES: Readonly<Record<string, Rule>> = {
  "form.control-surface": controlSurface,
  "form.row-align": rowAlign,
  "void.form": formVoid,
  "field.adornment-inset": adornmentInset,
  "focus.double-ring": doubleRing,
  "segmented.track": segmentedTrack,
  "cursor.pointer": pointerCursor,
  "form.touch-text": touchText,
  "form.native-file": nativeFile,
  "name.bare-number": bareNumber,
};
