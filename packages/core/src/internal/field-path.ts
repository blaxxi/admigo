import { isRecord } from "../primitives/value.js";

const EACH = "[]";
const SEPARATOR = ".";
const COUNT = "#";

const POSITION = /^\d+$/;

function member(value: unknown, key: string): unknown {
  if (Array.isArray(value)) {
    const item: unknown = POSITION.test(key) ? value[Number(key)] : undefined;
    return item;
  }
  return isRecord(value) && Object.hasOwn(value, key) ? value[key] : undefined;
}

function collect(value: unknown, path: readonly string[]): readonly unknown[] {
  const [head, ...rest] = path;
  if (head === undefined) return [value];
  if (!head.endsWith(EACH)) return collect(member(value, head), rest);
  const items = member(value, head.slice(0, -EACH.length));
  if (!Array.isArray(items)) return [];
  return items.flatMap((item: unknown) => collect(item, rest));
}

export interface FieldRead {
  readonly each: boolean;
  readonly values: readonly unknown[];
}

export function readField(values: Record<string, unknown>, field: string): FieldRead {
  if (Object.hasOwn(values, field)) return { each: false, values: [values[field]] };
  if (field.startsWith(COUNT)) {
    const read = readField(values, field.slice(COUNT.length));
    const items = read.each ? read.values : read.values[0];
    return { each: false, values: [Array.isArray(items) ? items.length : undefined] };
  }
  const path = field.split(SEPARATOR);
  if (!field.includes(EACH)) return { each: false, values: [collect(values, path)[0]] };
  return { each: true, values: collect(values, path) };
}
