export interface TextRun {
  readonly text: string;
  readonly font: string;
  readonly tabular?: boolean;
}

const FALLBACK_CHAR = 7;
const CACHE_LIMIT = 20_000;
const DIGIT_PROBE = 10;
const DIGITS = /\d/g;

let canvas: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();
const tabularFonts = new Map<string, number | undefined>();

function context(): CanvasRenderingContext2D | null {
  canvas ??= document.createElement("canvas").getContext("2d");
  return canvas;
}

function probeWidth(font: string, text: string): number {
  const probe = document.createElement("span");
  probe.className = "tabular-nums";
  probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${font}`;
  probe.style.removeProperty("font-variant-numeric");
  probe.style.removeProperty("font-feature-settings");
  probe.textContent = text;
  document.body.append(probe);
  const measured = probe.getBoundingClientRect().width;
  probe.remove();
  return measured;
}

function tabularDigit(font: string, fonts: number): number | undefined {
  const key = `${fonts}|${font}`;
  if (tabularFonts.has(key)) return tabularFonts.get(key);
  const ones = probeWidth(font, "1".repeat(DIGIT_PROBE));
  const zeros = probeWidth(font, "0".repeat(DIGIT_PROBE));
  const digit = Math.abs(ones - zeros) < 1 ? zeros / DIGIT_PROBE : undefined;
  tabularFonts.set(key, digit);
  return digit;
}

function canvasWidth(ctx: CanvasRenderingContext2D, font: string, text: string, fonts: number) {
  const key = `${fonts}|${font}|${text}`;
  const known = widths.get(key);
  if (known !== undefined) return known;
  ctx.font = font;
  const measured = ctx.measureText(text).width;
  if (widths.size > CACHE_LIMIT) widths.clear();
  widths.set(key, measured);
  return measured;
}

export function textWidth(run: TextRun, fonts: number): number {
  const ctx = context();
  if (ctx === null) return run.text.length * FALLBACK_CHAR;
  const digit = run.tabular === true ? tabularDigit(run.font, fonts) : undefined;
  if (digit === undefined) return canvasWidth(ctx, run.font, run.text, fonts);
  const count = run.text.match(DIGITS)?.length ?? 0;
  const rest = run.text.replaceAll(DIGITS, "");
  return canvasWidth(ctx, run.font, rest, fonts) + count * digit;
}

export function themeFont(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name);
  const font = value.replaceAll(/\s+/g, " ").trim();
  return font === "" ? fallback : font;
}
