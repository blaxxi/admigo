import type { ResourceDef } from "@admigo/core";
import { isContactList, isEvent, titleField } from "@/entities/resource";
import type { CellKind } from "@/entities/resource";
import { drivingDates, HIDE_TIERS, hideTiers, isAuditDate, sizingKind } from "./columns";
import type { ColumnSpec, Row } from "./columns";

export interface StackFact {
  readonly column: ColumnSpec;
  readonly labeled: boolean;
}

function isBlank(column: ColumnSpec, value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    value === "" ||
    (column.emptyAtZero === true && value === 0)
  );
}

export function rowFacts(facts: readonly StackFact[], row: Row): readonly StackFact[] {
  return facts.filter(({ column, labeled }) => !labeled || !isBlank(column, column.read(row)));
}

export interface StackPlan {
  readonly title: ColumnSpec | undefined;
  readonly trailing: ColumnSpec | undefined;
  readonly facts: readonly StackFact[];
}

const MAX_FACTS = 3;
const FACT_ORDER: readonly CellKind[] = [
  "status",
  "relation",
  "tag",
  "money",
  "number",
  "date",
  "datetime",
  "text",
  "code",
];
const DERIVED = ":";
const CONTACTS: ReadonlySet<CellKind> = new Set(["email", "phone"]);
const TIMES: ReadonlySet<CellKind> = new Set(["datetime"]);
const SELF_DESCRIBING: ReadonlySet<CellKind> = new Set(["status", "relation", "tag", "json"]);

function ownMoney(column: ColumnSpec): boolean {
  return column.kind === "money" && !column.id.includes(DERIVED);
}

function datedAsKey(tier: number): number {
  return tier === HIDE_TIERS.lead ? HIDE_TIERS.key : tier;
}

function rankedFacts(def: ResourceDef, rest: readonly ColumnSpec[]): readonly ColumnSpec[] {
  const tiers = hideTiers(def, rest);
  const contact = rest.some((column) => CONTACTS.has(sizingKind(column)))
    ? undefined
    : rest.find((column) => isContactList(column.field));
  const driving = drivingDates(def);
  const lead = (column: ColumnSpec) => (column.kind === "json" ? 1 : 0);
  const picked = rest
    .map((column, index) => ({
      column,
      index,
      tier:
        column === contact ? HIDE_TIERS.key : datedAsKey(tiers.get(column.id) ?? HIDE_TIERS.empty),
    }))
    .filter(({ tier }) => tier >= HIDE_TIERS.fact)
    .sort(
      (left, right) =>
        lead(right.column) - lead(left.column) ||
        right.tier - left.tier ||
        left.index - right.index,
    )
    .slice(0, MAX_FACTS)
    .map(({ column }) => column);
  const date = rest.find((column) => driving.has(column.field.name));
  if (date !== undefined && !picked.includes(date))
    return [...picked.slice(0, MAX_FACTS - 1), date];
  if (picked.length > 0) return picked;
  const spare = rest.find((column) => {
    const tier = tiers.get(column.id) ?? HIDE_TIERS.empty;
    return tier === HIDE_TIERS.spare || tier === HIDE_TIERS.audit;
  });
  return spare === undefined ? picked : [spare];
}

function eventLine(
  columns: readonly ColumnSpec[],
  def: ResourceDef | undefined,
): ColumnSpec | undefined {
  if (def === undefined || !isEvent(def) || titleField(def) !== undefined) return undefined;
  return columns.find((column) => column.kind === "json");
}

export function stackPlan(columns: readonly ColumnSpec[], def?: ResourceDef): StackPlan {
  const line = eventLine(columns, def);
  const title = line ?? columns.find((column) => column.kind === "primary") ?? columns[0];
  const trailing = columns.find((column) => column !== title && ownMoney(column));
  const rest = columns.filter(
    (column) =>
      column !== title && column !== trailing && (line === undefined || column.kind !== "primary"),
  );
  if (def !== undefined) {
    const facts = [
      ...rankedFacts(
        def,
        rest.filter((column) => column.actions !== true),
      ).map((column) => ({
        column,
        labeled: !SELF_DESCRIBING.has(column.kind) && !isContactList(column.field),
      })),
      ...rest
        .filter((column) => column.actions === true)
        .map((column) => ({ column, labeled: false })),
    ];
    return { title, trailing, facts };
  }
  const ordered = FACT_ORDER.flatMap((kind) => rest.filter((column) => column.kind === kind));
  const picked = ordered.slice(0, MAX_FACTS);
  const time = rest.find((column) => TIMES.has(column.kind) && !isAuditDate(column));
  const kept =
    time === undefined || picked.some((column) => TIMES.has(column.kind))
      ? picked
      : [...picked.slice(0, MAX_FACTS - 1), time];
  const facts = kept.map((column) => ({ column, labeled: !SELF_DESCRIBING.has(column.kind) }));
  return { title, trailing, facts };
}
