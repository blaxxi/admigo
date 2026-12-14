import { mixColors, oklchColor, oklchCoords, parseColor } from "./color";
import type { Color } from "./color";

export const NUMBER_KNOBS = {
  "neutral-hue": 265,
  "neutral-chroma": 1,
  "surface-inset": 0,
  "surface-border": 0,
  "surface-shadow": 0,
  "sidebar-invert": 0,
  "sidebar-tint": 0,
  "chart-hue-3": 325,
  "chart-hue-4": 150,
  "chart-hue-5": 40,
  "icon-stroke": 1.5,
  "nav-accent": 0,
} as const;

export type NumberKnob = keyof typeof NUMBER_KNOBS;
export type ColorKnob = "accent" | "accent-dark" | "on-accent" | "on-accent-dark";
export type NumberKnobs = Readonly<Record<NumberKnob, number>>;
export type ColorKnobs = Readonly<Record<ColorKnob, Formula>>;

export type Amount =
  number | { readonly knob: NumberKnob; readonly times?: number; readonly plus?: number };

export interface Channel {
  readonly set?: Amount;
  readonly chroma?: number;
  readonly add?: number;
  readonly times?: Amount;
  readonly limit?: number;
}

export type Formula =
  | {
      readonly kind: "oklch";
      readonly l: Amount;
      readonly c: Amount;
      readonly h: Amount;
      readonly alpha?: Amount;
    }
  | { readonly kind: "knob"; readonly knob: ColorKnob }
  | { readonly kind: "token"; readonly token: string }
  | { readonly kind: "mix"; readonly from: Formula; readonly to: Formula; readonly share: Amount }
  | {
      readonly kind: "relative";
      readonly base: Formula;
      readonly l?: Channel;
      readonly c?: Channel;
    }
  | { readonly kind: "literal"; readonly value: string };

export function oklch(l: Amount, c: Amount, h: Amount, alpha?: Amount): Formula {
  return alpha === undefined ? { kind: "oklch", l, c, h } : { kind: "oklch", l, c, h, alpha };
}

export function knob(name: ColorKnob): Formula {
  return { kind: "knob", knob: name };
}

export function token(name: string): Formula {
  return { kind: "token", token: name };
}

export function literal(value: string): Formula {
  return { kind: "literal", value };
}

export function mix(from: Formula, to: Formula, share: Amount): Formula {
  return { kind: "mix", from, to, share };
}

export function relative(base: Formula, l?: Channel, c?: Channel): Formula {
  return { kind: "relative", base, ...(l && { l }), ...(c && { c }) };
}

export function between(name: NumberKnob, from: number, to: number): Amount {
  return from === to ? from : { knob: name, times: round(to - from), plus: from };
}

const DIGITS = 4;
const PERCENT = 100;

function round(value: number): number {
  return Number(value.toFixed(DIGITS));
}

export function knobVariable(name: NumberKnob | ColorKnob): string {
  return `--admigo-${name}`;
}

export function amountCss(amount: Amount): string {
  if (typeof amount === "number") return String(amount);
  const value = `var(${knobVariable(amount.knob)})`;
  const scaled =
    amount.times === undefined || amount.times === 1 ? value : `${value} * ${amount.times}`;
  if (amount.plus === undefined || amount.plus === 0) {
    return scaled === value ? value : `calc(${scaled})`;
  }
  return `calc(${amount.plus} + ${scaled})`;
}

function channelCss(channel: Channel | undefined, name: string): string {
  if (channel === undefined) return name;
  if (channel.limit !== undefined) return `min(${name}, ${String(channel.limit)})`;
  if (channel.set !== undefined) {
    if (channel.chroma === undefined) return amountCss(channel.set);
    const slope = `c * ${Math.abs(channel.chroma)}`;
    return `calc(${amountCss(channel.set)} ${channel.chroma < 0 ? "-" : "+"} ${slope})`;
  }
  const scaled = channel.times === undefined ? name : `${name} * ${amountCss(channel.times)}`;
  if (channel.add === undefined) return channel.times === undefined ? name : `calc(${scaled})`;
  const sum = `${scaled} ${channel.add < 0 ? "-" : "+"} ${Math.abs(channel.add)}`;
  return name === "c" ? `max(0, ${sum})` : `calc(${sum})`;
}

export function formulaCss(formula: Formula): string {
  switch (formula.kind) {
    case "oklch": {
      const channels = [formula.l, formula.c, formula.h].map(amountCss).join(" ");
      return formula.alpha === undefined
        ? `oklch(${channels})`
        : `oklch(${channels} / ${amountCss(formula.alpha)})`;
    }
    case "knob":
      return `var(${knobVariable(formula.knob)})`;
    case "token":
      return `var(--${formula.token})`;
    case "literal":
      return formula.value;
    case "mix": {
      const share =
        typeof formula.share === "number"
          ? `${round(formula.share * PERCENT)}%`
          : `calc(${amountCss(formula.share)} * 100%)`;
      return `color-mix(in oklch, ${formulaCss(formula.from)}, ${formulaCss(formula.to)} ${share})`;
    }
    case "relative":
      return `oklch(from ${formulaCss(formula.base)} ${channelCss(formula.l, "l")} ${channelCss(formula.c, "c")} h)`;
  }
}

export interface Scope {
  readonly numbers: NumberKnobs;
  readonly colors: ColorKnobs;
  readonly tokens: Readonly<Record<string, Formula>>;
}

export function amountValue(amount: Amount, numbers: NumberKnobs): number {
  if (typeof amount === "number") return amount;
  return (amount.plus ?? 0) + numbers[amount.knob] * (amount.times ?? 1);
}

function channelValue(
  channel: Channel | undefined,
  value: number,
  numbers: NumberKnobs,
  chroma = 0,
): number {
  if (channel === undefined) return value;
  if (channel.limit !== undefined) return Math.min(value, channel.limit);
  if (channel.set !== undefined)
    return amountValue(channel.set, numbers) + (channel.chroma ?? 0) * chroma;
  const scaled = channel.times === undefined ? value : value * amountValue(channel.times, numbers);
  return scaled + (channel.add ?? 0);
}

export function formulaColor(formula: Formula, scope: Scope, seen: readonly string[] = []): Color {
  switch (formula.kind) {
    case "oklch": {
      return oklchColor(
        amountValue(formula.l, scope.numbers),
        Math.max(0, amountValue(formula.c, scope.numbers)),
        amountValue(formula.h, scope.numbers),
        formula.alpha === undefined ? undefined : amountValue(formula.alpha, scope.numbers),
      );
    }
    case "knob":
      return formulaColor(scope.colors[formula.knob], scope, seen);
    case "token": {
      const next = scope.tokens[formula.token];
      if (next === undefined || seen.includes(formula.token))
        throw new Error(`Token --${formula.token} cannot be resolved.`);
      return formulaColor(next, scope, [...seen, formula.token]);
    }
    case "literal":
      return parseColor(formula.value);
    case "mix":
      return mixColors(
        formulaColor(formula.from, scope, seen),
        formulaColor(formula.to, scope, seen),
        amountValue(formula.share, scope.numbers),
        "oklch",
      );
    case "relative": {
      const base = formulaColor(formula.base, scope, seen);
      const [l, c, h] = oklchCoords(base);
      return {
        ...oklchColor(
          channelValue(formula.l, l, scope.numbers, c),
          Math.max(0, channelValue(formula.c, c, scope.numbers)),
          h,
        ),
        alpha: base.alpha,
      };
    }
  }
}
