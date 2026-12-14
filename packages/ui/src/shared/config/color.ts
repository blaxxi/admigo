import {
  A98RGB,
  clone,
  ColorSpace,
  contrastWCAG21,
  getColor,
  HSL,
  HWB,
  inGamut,
  Lab,
  LCH,
  mix,
  OKLab,
  OKLCH,
  P3,
  ProPhoto,
  REC_2020,
  serialize,
  sRGB,
  sRGB_Linear,
  to,
  toGamut,
  XYZ_D50,
  XYZ_D65,
} from "colorjs.io/fn";
import type { PlainColorObject } from "colorjs.io/fn";

export type Color = PlainColorObject;

const CSS_SPACES = [XYZ_D65, XYZ_D50, sRGB_Linear, sRGB, HSL, HWB, Lab, LCH, OKLab, OKLCH];
for (const space of [...CSS_SPACES, P3, A98RGB, ProPhoto, REC_2020]) ColorSpace.register(space);

const MIX_SPACES = { oklch: OKLCH, srgb: sRGB } as const;

export function parseColor(value: string): Color {
  return getColor(value);
}

export function oklchColor(lightness: number, chroma: number, hue: number, alpha = 1): Color {
  return { space: OKLCH, coords: [lightness, chroma, hue], alpha };
}

export function oklchCoords(color: Color): readonly [number, number, number] {
  const [lightness, chroma, hue] = to(color, OKLCH).coords;
  return [lightness ?? 0, chroma ?? 0, hue ?? 0];
}

export function mixColors(
  from: Color,
  into: Color,
  share: number,
  space: keyof typeof MIX_SPACES,
): Color {
  return mix(from, into, share, { space: MIX_SPACES[space] });
}

export function withAlpha(color: Color, alpha: number): Color {
  return { ...clone(color), alpha };
}

export function contrastRatio(foreground: Color, background: Color): number {
  return contrastWCAG21(foreground, background);
}

export function inSrgbGamut(color: Color): boolean {
  return inGamut(color, sRGB);
}

export function toSrgbGamut(color: Color): Color {
  return toGamut(color, { space: sRGB });
}

export function formatColor(color: Color, format: "hex" | "oklch"): string {
  return format === "hex"
    ? serialize(toSrgbGamut(to(color, sRGB)), { format })
    : serialize(color, { format });
}

export function cssOklch(value: string): readonly [number, number, number] | undefined {
  try {
    return oklchCoords(parseColor(value));
  } catch {
    return undefined;
  }
}
