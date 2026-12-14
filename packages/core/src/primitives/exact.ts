const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i;

export interface Exact {
  readonly units: bigint;
  readonly scale: number;
}

function parsed(text: string, exponent: boolean): Exact | undefined {
  const match = DECIMAL.exec(text);
  if (match === null) return undefined;
  const [, sign = "", whole = "", fraction = "", power] = match;
  if (power !== undefined && !exponent) return undefined;
  const scale = fraction.length - Number(power ?? 0);
  const units = BigInt(`${sign}${whole}${fraction}`);
  return scale >= 0 ? { units, scale } : { units: units * 10n ** BigInt(-scale), scale: 0 };
}

export function exactOf(value: unknown): Exact | undefined {
  if (typeof value === "number")
    return Number.isFinite(value) ? parsed(String(value), true) : undefined;
  return typeof value === "string" ? parsed(value, false) : undefined;
}

export function compareExact(left: Exact, right: Exact): number {
  const scale = Math.max(left.scale, right.scale);
  const a = left.units * 10n ** BigInt(scale - left.scale);
  const b = right.units * 10n ** BigInt(scale - right.scale);
  return a === b ? 0 : a > b ? 1 : -1;
}
