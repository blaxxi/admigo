import { memoize } from "es-toolkit/function";

type Numeric = number | bigint | Intl.StringNumericLiteral;

export interface NumberFormat {
  readonly format: (value: Numeric) => string;
  readonly formatToParts: (value: Numeric) => Intl.NumberFormatPart[];
  readonly formatRange: (start: Numeric, end: Numeric) => string;
  readonly resolvedOptions: () => Intl.ResolvedNumberFormatOptions;
}

const NARROW_SPACE = /[\u2009\u202f]/u;
const SPACE = /^\s$/u;
const NO_BREAK_SPACE = "\u00a0";

function spacedGroup<T extends { readonly type: string; readonly value: string }>(part: T): T {
  return part.type === "group" && SPACE.test(part.value)
    ? { ...part, value: NO_BREAK_SPACE }
    : part;
}

type FormatKey = readonly [Intl.LocalesArgument, Intl.NumberFormatOptions | undefined];

const cachedFormat = memoize(
  ([language, options]: FormatKey): NumberFormat => {
    const native = new Intl.NumberFormat(language, options);
    const formatToParts = (value: Numeric) => native.formatToParts(value).map(spacedGroup);
    const joined = (parts: readonly { readonly value: string }[]) =>
      parts.map((part) => part.value).join("");
    return {
      format: (value) => {
        const text = native.format(value);
        if (!NARROW_SPACE.test(text)) return text;
        return joined(formatToParts(value));
      },
      formatToParts,
      formatRange: (start, end) => {
        const text = native.formatRange(start, end);
        if (!NARROW_SPACE.test(text)) return text;
        return joined(native.formatRangeToParts(start, end).map(spacedGroup));
      },
      resolvedOptions: () => native.resolvedOptions(),
    };
  },
  { getCacheKey: ([language, options]) => `${String(language)} ${JSON.stringify(options)}` },
);

export function numberFormat(
  language?: Intl.LocalesArgument,
  options?: Intl.NumberFormatOptions,
): NumberFormat {
  return cachedFormat([language, options]);
}
