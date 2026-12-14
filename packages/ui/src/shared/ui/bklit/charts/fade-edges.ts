export type FadeEdges = boolean | "left" | "right" | { left?: number; right?: number };

export interface FadeSides {
  left: boolean;
  right: boolean;
  any: boolean;
  leftLength: number;
  rightLength: number;
}

export const DEFAULT_FADE_EDGES_LENGTH = 15;

export function clampFadeEdgesLength(length: number): number {
  return Math.min(50, Math.max(0, length));
}

function fadeSides(leftLength: number, rightLength: number): FadeSides {
  const l = clampFadeEdgesLength(leftLength);
  const r = clampFadeEdgesLength(rightLength);
  return {
    left: l > 0,
    right: r > 0,
    any: l > 0 || r > 0,
    leftLength: l,
    rightLength: r,
  };
}

export function resolveFadeSides(fade: FadeEdges): FadeSides {
  const d = DEFAULT_FADE_EDGES_LENGTH;
  if (fade === false) {
    return fadeSides(0, 0);
  }
  if (fade === "left") {
    return fadeSides(d, 0);
  }
  if (fade === "right") {
    return fadeSides(0, d);
  }
  if (typeof fade === "object" && fade !== null) {
    return fadeSides(fade.left ?? 0, fade.right ?? 0);
  }
  return fadeSides(d, d);
}

export interface FadeGradientStop {
  offset: string;
  opacity: number;
}

export function fadeGradientStops(sides: FadeSides): FadeGradientStop[] {
  return dedupeStops([
    { offset: "0%", opacity: sides.left ? 0 : 1 },
    { offset: `${sides.left ? sides.leftLength : 0}%`, opacity: 1 },
    { offset: `${100 - (sides.right ? sides.rightLength : 0)}%`, opacity: 1 },
    { offset: "100%", opacity: sides.right ? 0 : 1 },
  ]);
}

function dedupeStops<T extends { offset: string | number; opacity: number }>(stops: T[]): T[] {
  return stops.filter(
    (stop, i) =>
      i === 0 || stop.offset !== stops[i - 1]?.offset || stop.opacity !== stops[i - 1]?.opacity,
  );
}

export function areaVerticalFadeStops({
  topOpacity,
  fadeBottom,
  gradientToOpacity,
  gradientSpan = 1,
}: {
  topOpacity: number;
  fadeBottom?: number;
  gradientToOpacity: number;
  gradientSpan?: number;
}): { offset: number; opacity: number }[] {
  if (fadeBottom !== undefined) {
    const zone = Math.min(100, Math.max(0, fadeBottom)) / 100;
    if (zone <= 0) {
      return [
        { offset: 0, opacity: topOpacity },
        { offset: 1, opacity: topOpacity },
      ];
    }
    return dedupeStops([
      { offset: 0, opacity: topOpacity },
      { offset: 1 - zone, opacity: topOpacity },
      { offset: 1, opacity: 0 },
    ]);
  }
  const span = Math.min(1, Math.max(0.01, gradientSpan));
  const stops = [
    { offset: 0, opacity: topOpacity },
    { offset: span, opacity: gradientToOpacity },
  ];
  if (span < 1) {
    stops.push({ offset: 1, opacity: gradientToOpacity });
  }
  return stops;
}

export interface StrokeGradientStop {
  offset: number;
  color: string;
}

export type StrokeGradient = readonly string[] | readonly StrokeGradientStop[];

export interface PaintGradientStop {
  offset: string;
  color: string;
  opacity: number;
}

export function resolveStrokeGradientStops(
  gradient: StrokeGradient | undefined,
): StrokeGradientStop[] | null {
  if (!gradient || gradient.length === 0) {
    return null;
  }
  const last = Math.max(1, gradient.length - 1);
  return gradient
    .map((stop, index) =>
      typeof stop === "string"
        ? { offset: gradient.length === 1 ? 0 : index / last, color: stop }
        : {
            offset: Math.min(1, Math.max(0, stop.offset)),
            color: stop.color,
          },
    )
    .sort((a, b) => a.offset - b.offset);
}

function percentToFraction(offset: string): number {
  return Number.parseFloat(offset) / 100;
}

function roundPercent(value: number): number {
  return Math.round(value * 10_000) / 100;
}

function colorAt(stops: StrokeGradientStop[], t: number): string {
  const first = stops[0] as StrokeGradientStop;
  const last = stops.at(-1) as StrokeGradientStop;
  if (t <= first.offset) {
    return first.color;
  }
  if (t >= last.offset) {
    return last.color;
  }
  for (let i = 1; i < stops.length; i++) {
    const b = stops[i] as StrokeGradientStop;
    if (t > b.offset) {
      continue;
    }
    const a = stops[i - 1] as StrokeGradientStop;
    if (t === b.offset || b.offset === a.offset) {
      return b.color;
    }
    const mix = roundPercent((t - a.offset) / (b.offset - a.offset));
    return `color-mix(in srgb, ${b.color} ${mix}%, ${a.color})`;
  }
  return last.color;
}

function opacityAt(stops: FadeGradientStop[], t: number): number {
  let prev = stops[0] as FadeGradientStop;
  for (const stop of stops) {
    const offset = percentToFraction(stop.offset);
    const prevOffset = percentToFraction(prev.offset);
    if (t <= offset) {
      if (offset === prevOffset) {
        return stop.opacity;
      }
      const progress = (t - prevOffset) / (offset - prevOffset);
      return prev.opacity + (stop.opacity - prev.opacity) * progress;
    }
    prev = stop;
  }
  return prev.opacity;
}

export function horizontalPaintStops({
  color,
  colorStops,
  fadeStops,
}: {
  color: string;
  colorStops: StrokeGradientStop[] | null;
  fadeStops: FadeGradientStop[] | null;
}): PaintGradientStop[] {
  const offsets = new Set<number>();
  for (const stop of colorStops ?? []) {
    offsets.add(stop.offset);
  }
  for (const stop of fadeStops ?? []) {
    offsets.add(percentToFraction(stop.offset));
  }
  if (offsets.size === 0) {
    offsets.add(0);
  }
  return [...offsets]
    .sort((a, b) => a - b)
    .map((t) => ({
      offset: `${roundPercent(t)}%`,
      color: colorStops ? colorAt(colorStops, t) : color,
      opacity: fadeStops ? opacityAt(fadeStops, t) : 1,
    }));
}

export function viewportFadeGradientAttrs(innerWidth: number) {
  return {
    gradientUnits: "userSpaceOnUse" as const,
    x1: 0,
    x2: innerWidth,
    y1: 0,
    y2: 0,
  };
}
