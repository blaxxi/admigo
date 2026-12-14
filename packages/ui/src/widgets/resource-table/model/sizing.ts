import { KIND_LIMITS } from "@/entities/resource";
import type { CellKind } from "@/entities/resource";

export interface SizedColumn {
  readonly id: string;
  readonly kind: CellKind;
  readonly ideal: number;
  readonly widest?: number;
  readonly content?: number;
  readonly snug?: number;
  readonly whole?: boolean;
  readonly least?: number;
  readonly header?: number;
  readonly tier?: number;
  readonly holdsActions?: true;
  readonly editable?: true;
}

export const ESSENTIAL = 9;

export const ACTIONS_FADE_PX = 24;

export const SLIVER_PX = 48;

export interface ColumnLayout {
  readonly widths: Readonly<Record<string, number>>;
  readonly spare: number;
  readonly floor: number;
  readonly grows?: readonly string[];
}

const CELL_PADDING = 16;
const P90 = 0.9;

export function percentile90(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * P90) - 1);
  return sorted[Math.max(0, index)] ?? 0;
}

export function widestWidth(kind: CellKind, header: number, contents: readonly number[]): number {
  const { min, max } = KIND_LIMITS[kind];
  const content = Math.max(header, ...contents) + CELL_PADDING;
  return Math.max(Math.round(Math.min(max, Math.max(min, content))), headerWidth(header));
}

export function headerWidth(header: number): number {
  return Math.ceil(header + CELL_PADDING);
}

const SNUG_MARGIN = 2;

export function snugWidth(header: number, contents: readonly number[]): number {
  return Math.ceil(Math.max(header, Math.max(0, ...contents)) + CELL_PADDING + SNUG_MARGIN);
}

export function contentWidth(header: number, contents: readonly number[]): number {
  return Math.round(
    Math.max(header + CELL_PADDING, Math.max(0, ...contents) + CELL_PADDING + MEASURE_MARGIN),
  );
}

export function idealWidth(kind: CellKind, header: number, contents: readonly number[]): number {
  const { min, max, grows } = KIND_LIMITS[kind];
  const widest = grows ? percentile90(contents) : Math.max(0, ...contents);
  const content = Math.max(header, widest) + CELL_PADDING;
  return Math.max(Math.round(Math.min(max, Math.max(min, content))), headerWidth(header));
}

const MEASURE_MARGIN = 12;

const TEXT: ReadonlySet<CellKind> = new Set([
  "primary",
  "relation",
  "text",
  "longText",
  "email",
  "url",
  "translation",
  "chips",
  "list",
  "object",
  "json",
]);

export function takesSpare(kind: CellKind): boolean {
  return TEXT.has(kind);
}

function isText(column: SizedColumn): boolean {
  return TEXT.has(column.kind) && column.whole !== true;
}

function isCode(column: SizedColumn): boolean {
  return column.kind === "code" && column.whole !== true;
}

function fitted(column: SizedColumn): number {
  return column.content ?? column.ideal;
}

const TITLE_FLOOR = 320;
const TITLE_SHARE = 0.4;
const NAME_FLOOR = 200;
const LONE_GROWTH = 32;
const NAMES: ReadonlySet<CellKind> = new Set(["email", "relation"]);
const LISTS: ReadonlySet<CellKind> = new Set(["list", "chips", "json", "object"]);

export function columnFloor(column: SizedColumn, panel = 0): number {
  return Math.max(textFloor(column, panel), column.header ?? 0);
}

function textFloor(column: SizedColumn, panel: number): number {
  const fit = fitted(column);
  if (isCode(column)) return Math.min(fit, Math.max(column.least ?? 0, column.ideal));
  if (!isText(column)) return fit;
  if (column.kind === "primary") {
    const readable = Math.max(KIND_LIMITS.primary.min, Math.min(TITLE_FLOOR, panel * TITLE_SHARE));
    return Math.min(fit, Math.max(column.least ?? 0, Math.round(readable)));
  }
  if (NAMES.has(column.kind))
    return Math.min(fit, Math.max(column.least ?? 0, NAME_FLOOR, column.ideal));
  return Math.min(fit, column.least ?? KIND_LIMITS[column.kind].min);
}

function tierOf(column: SizedColumn): number {
  return column.tier ?? ESSENTIAL;
}

function withTail(width: number, column: SizedColumn, tail: number): number {
  return column.holdsActions === true ? width + tail : Math.max(width, tail);
}

function besideTail(width: number, column: SizedColumn, tail: number): number {
  return column.editable === true && column.holdsActions !== true && tail > 0
    ? Math.max(width, tail + ACTIONS_FADE_PX + SLIVER_PX)
    : withTail(width, column, tail);
}

export function crowdColumns(
  columns: readonly SizedColumn[],
  container: number,
  fixed: number,
  tail = 0,
): readonly SizedColumn[] {
  const panel = container - fixed;
  const need = (kept: readonly SizedColumn[]) =>
    kept.reduce(
      (sum, column, index) =>
        sum +
        (index === kept.length - 1
          ? withTail(columnFloor(column, panel), column, tail)
          : columnFloor(column, panel)),
      fixed,
    );
  let kept = [...columns];
  while (need(kept) > container) {
    let drop = -1;
    kept.forEach((column, index) => {
      const tier = tierOf(column);
      if (tier >= ESSENTIAL) return;
      if (drop === -1 || tier <= tierOf(kept[drop] ?? column)) drop = index;
    });
    if (drop === -1) break;
    kept = kept.filter((_, index) => index !== drop);
  }
  return kept;
}

function share(
  open: readonly SizedColumn[],
  weight: (column: SizedColumn) => number,
  widths: Record<string, number>,
  room: number,
): void {
  const total = open.reduce((sum, column) => sum + weight(column), 0);
  const exact = open.map((column) => (room * weight(column)) / total);
  const whole = exact.map(Math.floor);
  let left = room - whole.reduce((sum, part) => sum + part, 0);
  const order = exact
    .map((part, index) => ({ index, rest: part - (whole[index] ?? 0) }))
    .sort((first, second) => second.rest - first.rest);
  for (const { index } of order) {
    if (left <= 0) break;
    whole[index] = (whole[index] ?? 0) + 1;
    left -= 1;
  }
  open.forEach((column, index) => {
    widths[column.id] = (widths[column.id] ?? 0) + (whole[index] ?? 0);
  });
}

function trim(
  open: readonly SizedColumn[],
  floorOf: (column: SizedColumn) => number,
  widths: Record<string, number>,
  deficit: number,
): number {
  const width = (column: SizedColumn) => widths[column.id] ?? 0;
  const cut = (level: number) =>
    open.reduce(
      (sum, column) =>
        sum + width(column) - Math.max(floorOf(column), Math.min(width(column), level)),
      0,
    );
  const most = cut(0);
  if (most <= deficit) {
    for (const column of open) widths[column.id] = Math.min(width(column), floorOf(column));
    return deficit - most;
  }
  let low = 0;
  let high = Math.max(0, ...open.map(width));
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (cut(middle) >= deficit) low = middle;
    else high = middle;
  }
  let extra = cut(low) - deficit;
  for (const column of open) {
    const next = Math.max(floorOf(column), Math.min(width(column), low));
    const back = next === low && width(column) > low && extra > 0 ? 1 : 0;
    extra -= back;
    widths[column.id] = next + back;
  }
  return 0;
}

const EMBEDDED_TITLE_SHARE = 0.6;

function embedded(column: SizedColumn, width: number): SizedColumn {
  if (column.kind === "relation") return { ...column, least: fitted(column) };
  if (column.kind !== "primary") return column;
  const readable = Math.min(TITLE_FLOOR, Math.round(width * EMBEDDED_TITLE_SHARE));
  return {
    ...column,
    least: Math.min(fitted(column), Math.max(KIND_LIMITS.primary.min, readable)),
  };
}

export function fitColumns(
  columns: readonly SizedColumn[],
  width: number,
  lead: number,
): readonly SizedColumn[] {
  return crowdColumns(
    columns.map((column) => embedded(column, width - lead)),
    width,
    lead,
  );
}

export function layoutColumns(
  columns: readonly SizedColumn[],
  container: number,
  fixed: number,
  overrides: Readonly<Record<string, number>> = {},
  tail = 0,
): ColumnLayout {
  const pinned = new Set(Object.keys(overrides).filter((id) => overrides[id] !== undefined));
  const last = columns.at(-1)?.id;
  const panel = container - fixed;
  const floorOf = (column: SizedColumn) =>
    column.id === last
      ? withTail(columnFloor(column, panel), column, tail)
      : columnFloor(column, panel);
  const free = columns.filter((column) => !pinned.has(column.id));
  const widths: Record<string, number> = Object.fromEntries(
    columns.map((column) => [
      column.id,
      overrides[column.id] ??
        (column.id === last ? besideTail(fitted(column), column, tail) : fitted(column)),
    ]),
  );
  const floor = columns.reduce(
    (sum, column) => sum + (overrides[column.id] ?? floorOf(column)),
    fixed,
  );
  const used = Object.values(widths).reduce((sum, width) => sum + width, fixed);
  const room = container - used;
  const text = free.filter(isText);
  if (room >= 0) {
    if (free.length === 0) return { widths, spare: room, floor };
    if (text.length > 1) share(text, fitted, widths, room);
    else if (text.length === 1) {
      const [lone] = text;
      const growth = Math.min(room, LONE_GROWTH);
      if (lone !== undefined) widths[lone.id] = (widths[lone.id] ?? 0) + growth;
      const even = free.filter((column) => column.kind !== "id");
      share(even, () => 1, widths, room - growth);
      return { widths, spare: 0, floor, grows: even.map((column) => column.id) };
    } else {
      const even = free.filter((column) => column.kind !== "id");
      if (even.length === 0) return { widths, spare: room, floor };
      share(even, () => 1, widths, room);
      return { widths, spare: 0, floor, grows: even.map((column) => column.id) };
    }
    return { widths, spare: 0, floor };
  }
  if (floor > container) return { widths, spare: 0, floor };
  const title = text.filter((column) => column.kind === "primary");
  const lists = text.filter((column) => LISTS.has(column.kind));
  const secondary = text.filter((column) => column.kind !== "primary" && !LISTS.has(column.kind));
  const snug = (column: SizedColumn) =>
    Math.max(floorOf(column), Math.min(widths[column.id] ?? 0, column.snug ?? Infinity));
  const codes = free.filter(isCode);
  const left = [lists, codes, secondary].reduce(
    (deficit, group) => trim(group, floorOf, widths, deficit),
    trim(text, snug, widths, -room),
  );
  trim(title, floorOf, widths, left);
  return { widths, spare: 0, floor };
}
