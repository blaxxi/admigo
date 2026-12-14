const TOKEN = /^today(?:([+-])(\d+)(d|w|mo|y))?$/;
const MONTHS_IN_YEAR = 12;
const DAYS_IN_WEEK = 7;
const PAD = 2;

function lastDay(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function shifted(today: Date, amount: number, unit: string): Date {
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();
  if (unit === "d" || unit === "w")
    return new Date(year, month, day + amount * (unit === "w" ? DAYS_IN_WEEK : 1));
  const months = unit === "y" ? amount * MONTHS_IN_YEAR : amount;
  const first = new Date(year, month + months, 1);
  const target = first.getMonth();
  return new Date(first.getFullYear(), target, Math.min(day, lastDay(first.getFullYear(), target)));
}

function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(PAD, "0");
  const day = String(date.getDate()).padStart(PAD, "0");
  return `${String(date.getFullYear())}-${month}-${day}`;
}

export function relativeDate(value: unknown, today: Date = new Date()): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = TOKEN.exec(value);
  if (match === null) return undefined;
  const [, sign, amount, unit] = match;
  const offset = amount === undefined ? 0 : Number(amount) * (sign === "-" ? -1 : 1);
  return isoDay(shifted(today, offset, unit ?? "d"));
}
