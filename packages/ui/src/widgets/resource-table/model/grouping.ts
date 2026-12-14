import { evaluateRule } from "@admigo/core";
import type { CutoffSettings } from "@/shared/config";
import type { Row } from "./columns";

export type GroupItem =
  | {
      readonly type: "group";
      readonly key: string;
      readonly value: unknown;
      readonly count: number;
    }
  | { readonly type: "cutoff"; readonly label: string }
  | {
      readonly type: "children";
      readonly key: string;
      readonly rows: readonly Row[];
      readonly parent: Row;
    }
  | {
      readonly type: "row";
      readonly row: Row;
      readonly rank?: number;
      readonly expand?: { readonly open: boolean; readonly count: number };
    };

export function withChildren(
  items: readonly GroupItem[],
  field: string | undefined,
  open: ReadonlySet<string>,
  rowId: (row: Row) => string,
  always?: number,
): GroupItem[] {
  if (field === undefined) return [...items];
  return items.flatMap((item): GroupItem[] => {
    if (item.type !== "row") return [item];
    const value = item.row[field];
    const rows = Array.isArray(value)
      ? value.filter(
          (child): child is Row =>
            typeof child === "object" && child !== null && !Array.isArray(child),
        )
      : [];
    const count = always ?? rows.length;
    if (count === 0) return [item];
    const key = rowId(item.row);
    const shown = open.has(key);
    const own: GroupItem = { ...item, expand: { open: shown, count } };
    return shown ? [own, { type: "children", key, rows, parent: item.row }] : [own];
  });
}

export function rankedRows(rows: readonly Row[], cutoff: CutoffSettings | undefined): GroupItem[] {
  if (cutoff === undefined) return rows.map((row) => ({ type: "row", row }));
  const rule = cutoff.countWhen;
  let rank = 0;
  return rows.flatMap((row): GroupItem[] => {
    const counted = rule === undefined || evaluateRule(rule, { ...row });
    if (!counted) return [{ type: "row", row }];
    rank += 1;
    const item: GroupItem = { type: "row", row, rank };
    return rank === cutoff.after ? [item, { type: "cutoff", label: cutoff.label }] : [item];
  });
}

const NO_VALUE = "null";

function groupKey(value: unknown): string {
  return value === null || value === undefined || value === "" ? NO_VALUE : String(value);
}

export function groupRows(
  rows: readonly Row[],
  read: (row: Row) => unknown,
  order: readonly unknown[],
  collapsed: ReadonlySet<string>,
): GroupItem[] {
  const keys = order.map(groupKey);
  const buckets = new Map<string, { value: unknown; rows: Row[] }>();
  for (const row of rows) {
    const value = read(row);
    const key = groupKey(value);
    const bucket = buckets.get(key) ?? { value: key === NO_VALUE ? null : value, rows: [] };
    bucket.rows.push(row);
    buckets.set(key, bucket);
  }
  const rank = (key: string) =>
    key === NO_VALUE
      ? Number.MAX_SAFE_INTEGER
      : keys.indexOf(key) === -1
        ? keys.length
        : keys.indexOf(key);
  return [...buckets.entries()]
    .sort(([left], [right]) => rank(left) - rank(right))
    .flatMap(([key, bucket]): GroupItem[] => [
      { type: "group", key, value: bucket.value, count: bucket.rows.length },
      ...(collapsed.has(key) ? [] : bucket.rows.map((row): GroupItem => ({ type: "row", row }))),
    ]);
}
