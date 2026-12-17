const FONT_SIZES = new Set([12, 13, 14, 16, 18, 20, 28]);
const KEYBOARD_HINT_SIZE = 11;
const WEIGHTS = new Set(["400", "500", "600"]);
const RADII = new Set(["0px", "2px", "3px", "4px", "6px", "8px", "12px", "50%"]);
const SPACING = new Set([0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32]);
const AVATAR_SIZES = new Set([16, 20, 24, 28]);
const GENERATED_PORTRAIT = /^data:image\/svg\+xml/;
const TRANSPARENT = "rgba(0, 0, 0, 0)";

export interface Finding {
  readonly gate: string;
  readonly element: string;
  readonly detail: string;
}

function describe(element: Element): string {
  const slot = element.getAttribute("data-slot");
  const text = (element.textContent ?? "").trim().slice(0, 24);
  return `${element.tagName.toLowerCase()}${slot === null ? "" : `[${slot}]`} "${text}"`;
}

function ownText(element: Element): boolean {
  return Array.from(element.childNodes).some(
    (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
  );
}

function visible(element: Element): boolean {
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

function painted(style: CSSStyleDeclaration): boolean {
  return (
    style.backgroundColor !== TRANSPARENT ||
    style.borderTopWidth !== "0px" ||
    style.boxShadow !== "none"
  );
}

function pixels(value: string): number {
  return Math.round(Number.parseFloat(value) * 100) / 100;
}

function pill(element: Element, style: CSSStyleDeclaration): boolean {
  const box = element.getBoundingClientRect();
  return pixels(style.borderTopLeftRadius) >= Math.min(box.width, box.height) / 2;
}

export function scaleFindings(root: Element): Finding[] {
  const findings: Finding[] = [];
  for (const element of root.querySelectorAll("*")) {
    if (!visible(element) || element.closest("svg") !== null) continue;
    const style = getComputedStyle(element);
    if (ownText(element)) {
      const size = pixels(style.fontSize);
      const hint =
        size === KEYBOARD_HINT_SIZE && element.closest("kbd, [data-slot=avatar]") !== null;
      if (!FONT_SIZES.has(size) && !hint) {
        findings.push({ gate: "G3", element: describe(element), detail: `font ${size}px` });
      }
      if (!WEIGHTS.has(style.fontWeight)) {
        findings.push({
          gate: "G3",
          element: describe(element),
          detail: `weight ${style.fontWeight}`,
        });
      }
    }
    if (painted(style) && !RADII.has(style.borderTopLeftRadius) && !pill(element, style)) {
      findings.push({
        gate: "G3",
        element: describe(element),
        detail: `radius ${style.borderTopLeftRadius}`,
      });
    }
    for (const value of [style.paddingInlineStart, style.paddingInlineEnd, style.columnGap]) {
      const amount = pixels(value);
      if (!Number.isNaN(amount) && !SPACING.has(amount)) {
        findings.push({ gate: "G3", element: describe(element), detail: `spacing ${amount}px` });
      }
    }
  }
  return findings;
}

export function avatarFindings(root: Element): Finding[] {
  const findings: Finding[] = [];
  for (const avatar of root.querySelectorAll('[data-slot="avatar"]')) {
    const box = avatar.getBoundingClientRect();
    if (!AVATAR_SIZES.has(box.width) || box.height !== box.width) {
      findings.push({ gate: "G5", element: describe(avatar), detail: `size ${box.width}` });
    }
    const fallback = avatar.querySelector('[data-slot="avatar-fallback"]');
    if (fallback !== null && (fallback.textContent ?? "") !== "") {
      const range = document.createRange();
      range.selectNodeContents(fallback);
      const text = range.getBoundingClientRect();
      if (text.width > box.width || text.height > box.height) {
        findings.push({ gate: "G5", element: describe(avatar), detail: "initials overflow" });
      }
    }
  }
  return findings;
}

export function portraitFindings(root: Element): Finding[] {
  return Array.from(root.querySelectorAll('[data-slot="avatar"] img'))
    .filter((image) => GENERATED_PORTRAIT.test(image.getAttribute("src") ?? ""))
    .map((image) => ({ gate: "G5", element: describe(image), detail: "generated portrait" }));
}

const CLIP_TOLERANCE = 0.5;

function clipper(element: Element): Element | undefined {
  let node = element.parentElement;
  while (node !== null && node !== document.documentElement) {
    const style = getComputedStyle(node);
    if (style.overflowX !== "visible" || style.overflowY !== "visible") return node;
    node = node.parentElement;
  }
  return undefined;
}

function paintedBox(element: Element): DOMRect {
  const box = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  if (style.outlineStyle === "none" || style.outlineWidth === "0px") return box;
  const grow = Number.parseFloat(style.outlineOffset) + Number.parseFloat(style.outlineWidth);
  return new DOMRect(box.x - grow, box.y - grow, box.width + 2 * grow, box.height + 2 * grow);
}

function paddingBox(element: Element): DOMRect {
  const box = element.getBoundingClientRect();
  return new DOMRect(
    box.x + element.clientLeft,
    box.y + element.clientTop,
    element.clientWidth,
    element.clientHeight,
  );
}

function inside(inner: DOMRect, outer: DOMRect): boolean {
  return (
    inner.left >= outer.left - CLIP_TOLERANCE &&
    inner.top >= outer.top - CLIP_TOLERANCE &&
    inner.right <= outer.right + CLIP_TOLERANCE &&
    inner.bottom <= outer.bottom + CLIP_TOLERANCE
  );
}

function overlaps(inner: DOMRect, outer: DOMRect): boolean {
  return (
    inner.right > outer.left &&
    inner.left < outer.right &&
    inner.bottom > outer.top &&
    inner.top < outer.bottom
  );
}

export function clipFinding(element: Element): Finding | undefined {
  const container = clipper(element);
  if (container === undefined) return undefined;
  const painted = paintedBox(element);
  const bounds = paddingBox(container);
  if (!overlaps(element.getBoundingClientRect(), bounds) || inside(painted, bounds))
    return undefined;
  return { gate: "G1", element: describe(element), detail: `clipped by ${describe(container)}` };
}

const FOCUSABLE =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"]), input, [role="tab"]';

export async function focusClipFindings(
  root: Element,
  focus: (element: HTMLElement) => Promise<void>,
): Promise<Finding[]> {
  const findings: Finding[] = [];
  for (const element of root.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (!visible(element)) continue;
    await focus(element);
    const finding = clipFinding(element);
    if (finding !== undefined) findings.push(finding);
  }
  return findings;
}

export function accentFindings(root: Element, allowed: (element: Element) => boolean): Finding[] {
  const probe = document.createElement("span");
  probe.style.color = "var(--primary)";
  document.body.append(probe);
  const accent = getComputedStyle(probe).color;
  probe.remove();
  const findings: Finding[] = [];
  for (const element of root.querySelectorAll("*")) {
    if (!visible(element) || allowed(element)) continue;
    const style = getComputedStyle(element);
    const fill = style.backgroundColor === accent;
    const border = style.borderTopWidth !== "0px" && style.borderTopColor === accent;
    const ink =
      style.color === accent && (ownText(element) || element.tagName.toLowerCase() === "svg");
    if (fill || border || ink) {
      findings.push({ gate: "G8", element: describe(element), detail: "uses the accent" });
    }
  }
  return findings;
}
