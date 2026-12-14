import {
  Breakdown,
  Chart,
  Dashboard,
  DashboardRow,
  DataTable,
  Dialog,
  Funnel,
  Metric,
  SegmentedControl,
  useEndpoint,
  usePeriod,
  useWorkspace,
} from "@admigo/ui";
import type { DataTableColumn, PeriodRange } from "@admigo/ui";
import { useState } from "react";
import type { ReactElement } from "react";

const STATUSES = ["backlog", "todo", "in_progress", "review", "done"] as const;
type Status = (typeof STATUSES)[number];

const LABELS: Readonly<Record<Status, string>> = {
  backlog: "Backlog",
  todo: "To do",
  in_progress: "In progress",
  review: "Review",
  done: "Done",
};

const STARTED: readonly Status[] = ["in_progress", "review", "done"];

const POLARITY = { backlog: "down-good" } as const;

interface UsageRow {
  readonly day: string;
  readonly status: Status;
  readonly count: number;
}

interface DayRow {
  readonly day: string;
  readonly total: number;
  readonly backlog: number;
  readonly todo: number;
  readonly in_progress: number;
  readonly review: number;
  readonly done: number;
}

function isStatus(value: unknown): value is Status {
  return STATUSES.some((status) => status === value);
}

function readUsage(raw: unknown): readonly UsageRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry: unknown) => {
    if (typeof entry !== "object" || entry === null) return [];
    const day: unknown = Reflect.get(entry, "day");
    const status: unknown = Reflect.get(entry, "status");
    const count = Number(Reflect.get(entry, "task_count"));
    return typeof day === "string" && isStatus(status) && Number.isFinite(count)
      ? [{ day, status, count }]
      : [];
  });
}

function total(rows: readonly UsageRow[] | undefined, statuses: readonly Status[] = STATUSES) {
  if (rows === undefined) return undefined;
  return rows.reduce((sum, row) => (statuses.includes(row.status) ? sum + row.count : sum), 0);
}

const DAY_MS = 86_400_000;

function daysBetween(from: string, to: string): readonly string[] {
  const days: string[] = [];
  for (let at = Date.parse(from); at <= Date.parse(to); at += DAY_MS) {
    days.push(new Date(at).toISOString().slice(0, 10));
  }
  return days;
}

function emptyDay(day: string): DayRow {
  return { day, total: 0, backlog: 0, todo: 0, in_progress: 0, review: 0, done: 0 };
}

function byDay(rows: readonly UsageRow[], from: string, to: string): readonly DayRow[] {
  const days = new Map<string, DayRow>(daysBetween(from, to).map((day) => [day, emptyDay(day)]));
  for (const row of rows) {
    const current = days.get(row.day) ?? emptyDay(row.day);
    days.set(row.day, {
      ...current,
      total: current.total + row.count,
      [row.status]: current[row.status] + row.count,
    });
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

function runningTotals(rows: readonly DayRow[]): readonly DayRow[] {
  let sum: DayRow | undefined;
  return rows.map((row) => {
    const next: DayRow = {
      day: row.day,
      total: (sum?.total ?? 0) + row.total,
      backlog: (sum?.backlog ?? 0) + row.backlog,
      todo: (sum?.todo ?? 0) + row.todo,
      in_progress: (sum?.in_progress ?? 0) + row.in_progress,
      review: (sum?.review ?? 0) + row.review,
      done: (sum?.done ?? 0) + row.done,
    };
    sum = next;
    return next;
  });
}

function share(part: number | undefined, whole: number | undefined): number | null | undefined {
  if (part === undefined || whole === undefined) return undefined;
  return whole === 0 ? null : part / whole;
}

function useUsage(organization: string | undefined, range: PeriodRange | undefined) {
  return useEndpoint("usage_aggregates", {
    body: {
      p_organization_id: organization ?? "",
      p_from: range?.from ?? "",
      p_to: range?.to ?? "",
    },
    enabled: organization !== undefined && range?.from !== undefined && range.from !== null,
    select: readUsage,
  });
}

const DAY_COLUMNS: readonly DataTableColumn<DayRow>[] = [
  { key: "day", label: "Day", format: "date", sortable: true },
  ...STATUSES.map((status) => ({
    key: status,
    label: LABELS[status],
    format: "number" as const,
    total: true,
  })),
  { key: "total", label: "Created", format: "number", total: true, sortable: true },
];

interface StatusRow {
  readonly key: Status;
  readonly status: string;
  readonly count: number;
  readonly before: number;
}

const STATUS_COLUMNS: readonly DataTableColumn<StatusRow>[] = [
  { key: "status", label: "Status now" },
  {
    key: "count",
    label: "Tasks",
    format: "number",
    previous: "before",
    metric: (row) => row.key,
    total: true,
  },
];

function statusRows(
  current: readonly UsageRow[] | undefined,
  previous: readonly UsageRow[] | undefined,
): readonly StatusRow[] | undefined {
  if (current === undefined) return undefined;
  return STATUSES.map((status) => ({
    key: status,
    status: LABELS[status],
    count: total(current, [status]) ?? 0,
    before: total(previous, [status]) ?? 0,
  }));
}

function TaskFlow(): ReactElement {
  const period = usePeriod();
  const { currentId } = useWorkspace();
  const current = useUsage(currentId, period);
  const previous = useUsage(currentId, period.previous);
  const [view, setView] = useState("day");
  const rows = current.data;
  const before = period.previous === undefined ? undefined : previous.data;
  const status = current.status;
  const retry = current.refetch;
  const days =
    rows === undefined || period.from === null ? undefined : byDay(rows, period.from, period.to);
  const created = total(rows);
  const done = total(rows, ["done"]);
  const started = total(rows, STARTED);
  const createdBefore = total(before);
  const doneBefore = total(before, ["done"]);
  const startedBefore = total(before, STARTED);

  return (
    <>
      <DashboardRow title="Tasks created" columns={4} period>
        <Metric
          label="Created"
          value={created}
          previous={createdBefore}
          trend={days?.map((day) => day.total)}
          status={status}
          onRetry={retry}
        />
        <Metric
          label="Done since"
          value={done}
          previous={doneBefore}
          hint="Of the tasks created in the period"
          status={status}
          onRetry={retry}
        />
        <Metric
          label="Done share"
          value={share(done, created)}
          previous={share(doneBefore, createdBefore)}
          format="percent"
          delta="points"
          status={status}
          onRetry={retry}
        />
        <Metric
          label="Still in backlog"
          name="backlog"
          value={total(rows, ["backlog"])}
          previous={total(before, ["backlog"])}
          status={status}
          onRetry={retry}
        />
      </DashboardRow>
      <DashboardRow columns="minmax(0, 2fr) minmax(0, 1fr)">
        <Chart
          kind="stacked-bar"
          label="Tasks created per day, by status now"
          data={days === undefined ? undefined : view === "day" ? days : runningTotals(days)}
          status={status === "error" ? "error" : "ready"}
          onRetry={retry}
          x="day"
          series={STATUSES.map((key) => ({ key, label: LABELS[key] }))}
          actions={
            <SegmentedControl
              label="Chart values"
              value={view}
              onValueChange={setView}
              options={[
                { value: "day", label: "Per day" },
                { value: "running", label: "Running total" },
              ]}
            />
          }
        />
        <Funnel
          label="From created to done"
          status={status}
          onRetry={retry}
          steps={
            rows === undefined
              ? undefined
              : [
                  { label: "Created", value: created ?? 0, previous: createdBefore ?? 0 },
                  { label: "Started", value: started ?? 0, previous: startedBefore ?? 0 },
                  { label: "Done", value: done ?? 0, previous: doneBefore ?? 0 },
                ]
          }
        />
      </DashboardRow>
      <DashboardRow columns={2}>
        <Breakdown
          label="Where they are now"
          status={status}
          onRetry={retry}
          items={STATUSES.map((key) => ({ label: LABELS[key], value: total(rows, [key]) ?? 0 }))}
        />
        <DataTable
          label="By status"
          rows={statusRows(rows, before)}
          columns={STATUS_COLUMNS}
          totals
          status={status}
          onRetry={retry}
          actions={
            <Dialog
              title="Daily data"
              description="Tasks created each day of the period, by their status now."
              size="lg"
              trigger="View daily data"
            >
              <DataTable
                label="Daily data"
                heading={false}
                rows={days}
                columns={DAY_COLUMNS}
                sort={{ key: "day", dir: "desc" }}
                pageSize={10}
                totals
              />
            </Dialog>
          }
        />
      </DashboardRow>
    </>
  );
}

export function Insights(): ReactElement {
  return (
    <Dashboard
      title="Insights"
      period="30d"
      presets={["today", "7d", "30d", "90d", "month", "last_month", "custom"]}
      polarity={POLARITY}
    >
      <TaskFlow />
    </Dashboard>
  );
}
