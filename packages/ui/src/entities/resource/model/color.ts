import type { FieldDef } from "@admigo/core";
import { cssOklch, ENTITY_HUES, HUE_PALETTE, NEUTRAL_HUE } from "@/shared/config";
import type { EntityHue } from "@/shared/config";

export type ColorField =
  { readonly kind: "free" } | { readonly kind: "palette"; readonly values: readonly string[] };

const COLOR_NAMES = /(^|_|[a-z])(colou?r|hex|hue)$/i;
const COLOR_FORMATS: ReadonlySet<string> = new Set(["color", "colour", "hex", "hex-color", "rgb"]);
const CSS_COLOR =
  /^(#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^)]*\))$/i;
const HUE_TOKENS: ReadonlySet<string> = new Set([...ENTITY_HUES, NEUTRAL_HUE]);
const SWATCH_LIGHTNESS = 0.64;
const SWATCH_CHROMA = 0.15;

const GRAYS: Readonly<Record<string, string>> = {
  slate: "oklch(0.6 0.03 255)",
  gray: "oklch(0.62 0.015 265)",
  grey: "oklch(0.62 0.015 265)",
  zinc: "oklch(0.58 0.008 285)",
  neutral: "oklch(0.6 0 0)",
  stone: "oklch(0.6 0.012 60)",
};

const NAMED_HUES: Readonly<Record<string, number>> = {
  red: 25,
  rose: 10,
  orange: 50,
  amber: 78,
  yellow: 95,
  lime: 125,
  green: 150,
  emerald: 160,
  teal: 180,
  cyan: 205,
  sky: 230,
  blue: 250,
  indigo: 275,
  violet: 305,
  purple: 300,
  fuchsia: 325,
  pink: 350,
};

function isNamedHue(value: unknown): value is string {
  return (
    typeof value === "string" && (value.toLowerCase() in NAMED_HUES || value.toLowerCase() in GRAYS)
  );
}

export function isCssColor(value: unknown): value is string {
  return typeof value === "string" && CSS_COLOR.test(value.trim());
}

function hueEnum(field: FieldDef): readonly string[] | undefined {
  const values = field.enumValues ?? [];
  if (field.type !== "enum" || values.length < 2) return undefined;
  const names = values.filter((value): value is string => typeof value === "string");
  if (names.length !== values.length) return undefined;
  const ours = names.every((name) => HUE_TOKENS.has(name));
  const named = COLOR_NAMES.test(field.name) && names.every(isNamedHue);
  return ours || named ? names : undefined;
}

export function colorField(
  field: FieldDef,
  override?: boolean,
  sample?: unknown,
): ColorField | undefined {
  if (override === false) return undefined;
  const palette = hueEnum(field);
  if (palette !== undefined) return { kind: "palette", values: palette };
  if (field.type !== "string" && field.type !== "text") return undefined;
  if (override === true) return { kind: "free" };
  const named = COLOR_NAMES.test(field.name);
  const formatted = field.format !== undefined && COLOR_FORMATS.has(field.format.toLowerCase());
  return named || formatted || isCssColor(sample) ? { kind: "free" } : undefined;
}

export function swatchColor(value: unknown): string | undefined {
  if (isCssColor(value)) return value.trim();
  if (!isNamedHue(value)) return undefined;
  const name = value.toLowerCase();
  const gray = GRAYS[name];
  if (gray !== undefined) return gray;
  const hue = NAMED_HUES[name];
  return hue === undefined ? undefined : `oklch(${SWATCH_LIGHTNESS} ${SWATCH_CHROMA} ${hue})`;
}

const GRAY_CHROMA = 0.03;
const TURN = 360;

function hueOf(value: string): readonly [chroma: number, hue: number] | undefined {
  const found = cssOklch(value);
  return found === undefined ? undefined : [found[1], found[2]];
}

function gap(left: number, right: number): number {
  const turn = Math.abs(left - right) % TURN;
  return Math.min(turn, TURN - turn);
}

const PALETTE_HUES = HUE_PALETTE.flatMap((swatch) => {
  const found = hueOf(swatch.hex);
  return found === undefined ? [] : [{ hue: swatch.hue, angle: found[1] }];
});

export function colorHue(value: unknown): EntityHue | "gray" | undefined {
  if (!isCssColor(value)) return undefined;
  const found = hueOf(value.trim());
  if (found === undefined) return undefined;
  const [chroma, angle] = found;
  if (chroma < GRAY_CHROMA) return "gray";
  return nearestHue(angle);
}

export type ColorWords =
  | { readonly name: "white" | "black" | "gray" | "lightGray" | "darkGray" | "beige" | "brown" }
  | { readonly hue: EntityHue; readonly shade: "light" | "base" | "dark" };

const WHITE_FROM = 0.95;
const BLACK_BELOW = 0.25;
const LIGHT_FROM = 0.78;
const DARK_BELOW = 0.42;
const LIGHT_GRAY_FROM = 0.75;
const DARK_GRAY_BELOW = 0.45;
const EARTH_CHROMA = 0.1;
const EARTH_HUES = [40, 110] as const;

function nearestHue(angle: number): EntityHue | undefined {
  return PALETTE_HUES.reduce<{ hue: EntityHue; angle: number } | undefined>(
    (best, next) =>
      best === undefined || gap(next.angle, angle) < gap(best.angle, angle) ? next : best,
    undefined,
  )?.hue;
}

export function colorWords(value: unknown): ColorWords | undefined {
  if (!isCssColor(value)) return undefined;
  const found = cssOklch(value.trim());
  if (found === undefined) return undefined;
  const [lightness, chroma, angle] = found;
  if (chroma < GRAY_CHROMA) {
    if (lightness >= WHITE_FROM) return { name: "white" };
    if (lightness < BLACK_BELOW) return { name: "black" };
    if (lightness >= LIGHT_GRAY_FROM) return { name: "lightGray" };
    if (lightness < DARK_GRAY_BELOW) return { name: "darkGray" };
    return { name: "gray" };
  }
  if (chroma < EARTH_CHROMA && angle >= EARTH_HUES[0] && angle <= EARTH_HUES[1])
    return { name: lightness >= LIGHT_GRAY_FROM ? "beige" : "brown" };
  const hue = nearestHue(angle);
  if (hue === undefined) return undefined;
  const shade = lightness >= LIGHT_FROM ? "light" : lightness < DARK_BELOW ? "dark" : "base";
  return { hue, shade };
}
