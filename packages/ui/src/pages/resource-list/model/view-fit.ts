const MORE_WIDTH = 72;

export const REGION_GAP = 8;

export const TAB_GAP = 2;

const SEGMENT_PAD = 16;

const SEGMENT_GAP = 6;

export function fitCount(widths: readonly number[], available: number): number {
  let used = 0;
  let fits = 0;
  for (const width of widths) {
    const reserve = fits === widths.length - 1 ? 0 : MORE_WIDTH;
    if (used + width + reserve > available) break;
    used += width + TAB_GAP;
    fits += 1;
  }
  return fits;
}

export function labelsNeed(toolbar: Element): number {
  return [...toolbar.querySelectorAll<HTMLElement>("[data-folded] > [data-view-label]")].reduce(
    (sum, label) => {
      const segment = label.parentElement;
      const icon = segment?.querySelector("svg")?.getBoundingClientRect().width ?? 0;
      const square = segment?.offsetHeight ?? 0;
      return sum + SEGMENT_PAD + icon + SEGMENT_GAP + label.scrollWidth - square;
    },
    0,
  );
}

function contentWidth(element: HTMLElement): number {
  const { flex, width } = element.style;
  element.style.flex = "none";
  element.style.width = "max-content";
  const natural = element.getBoundingClientRect().width;
  element.style.flex = flex;
  element.style.width = width;
  return natural;
}

function partWidth(part: Element): number {
  const full = part instanceof HTMLElement ? Number(part.dataset["need"]) : Number.NaN;
  return Number.isFinite(full) && full > 0 ? full : part.getBoundingClientRect().width;
}

export function startSpare(start: HTMLElement, bar: HTMLElement): number {
  const parts = [...start.children].filter((child) => child !== bar);
  const gap = Number.parseFloat(getComputedStyle(start).columnGap) || 0;
  const used = parts.reduce((sum, part) => sum + partWidth(part) + gap, 0);
  return start.clientWidth - used - contentWidth(bar) - REGION_GAP;
}
