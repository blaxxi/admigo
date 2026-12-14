import type { AdminResource, Query } from "@admigo/core";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  breakdownField,
  dueField,
  RecordLine,
  relationResource,
  terminalValues,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import { useGroups } from "../model/series";
import { useWidgetPeriod } from "../model/period";
import { COUNT, fieldNamed, resourceNamed } from "../model/spec";
import { Chrome, Quiet, RowsPending, Unsupported, WidgetFrame, splitChrome } from "./frame";
import type { WidgetChrome } from "./frame";
import { Failed } from "./tiles";

export interface WorkloadProps extends WidgetChrome {
  readonly resource: string;
  readonly by: string;
  readonly filters?: Query["filters"];
  readonly limit?: number;
  readonly label?: string;
}

const DEFAULT_LIMIT = 8;

function useOpenFilters(resource: AdminResource): Query["filters"] {
  const { statuses } = useSettings();
  const status = breakdownField(resource.def, {
    has: (owner, field) => statuses[`${owner}.${field}`] !== undefined,
  });
  if (status === undefined || status.filterOps?.includes("in") !== true) return [];
  const terminal = terminalValues(status);
  const open = (status.enumValues ?? []).filter((value) => !terminal.includes(value));
  return terminal.length === 0 ? [] : [{ field: status.name, op: "in", value: open }];
}

function WorkloadBody({
  resource: name,
  by,
  filters = [],
  limit = DEFAULT_LIMIT,
  label: title,
}: Omit<WorkloadProps, keyof WidgetChrome>): ReactElement | null {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const format = useFormat();
  const { today } = useWidgetPeriod(false).windows;
  const resource = resourceNamed(admin, name, "Workload");
  const field = fieldNamed(resource, by, "Workload");
  const target = admin.findResource(relationResource(field));
  const open = [...filters, ...useOpenFilters(resource)];
  const due = dueField(resource.def);
  const late =
    due === undefined || due.filterOps?.includes("lt") !== true
      ? undefined
      : [...open, { field: due.name, op: "lt" as const, value: today }];
  const openGroups = useGroups(resource, field, COUNT, open);
  const lateGroups = useGroups(resource, field, COUNT, late ?? open);
  const heading =
    title ??
    t(($) => $.widgets.workload, {
      resource: label.resourceInline(resource.def),
      field: label.field(resource.def, field).toLocaleLowerCase(),
    });
  if (openGroups.status === "missing") return <Unsupported title={heading} slot="workload" />;
  if (openGroups.status !== "ready") {
    return (
      <WidgetFrame title={heading} slot="workload">
        {openGroups.status === "failed" ? (
          <Failed retry={openGroups.retry} />
        ) : (
          <RowsPending rows={5} />
        )}
      </WidgetFrame>
    );
  }
  const rows = [...openGroups.data]
    .filter((bucket) => bucket.value > 0)
    .sort((left, right) =>
      left.key === null ? 1 : right.key === null ? -1 : right.value - left.value,
    )
    .slice(0, limit);
  const peak = Math.max(1, ...rows.map((row) => row.value));
  const lateOf = (key: string | null) =>
    late !== undefined && lateGroups.status === "ready"
      ? (lateGroups.data.find((bucket) => bucket.key === key)?.value ?? 0)
      : 0;
  return (
    <WidgetFrame
      title={heading}
      slot="workload"
      aside={
        late === undefined ? undefined : (
          <span className="flex items-center gap-3 text-xs text-text-secondary">
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-[2px] bg-chart-1" />
              {t(($) => $.widgets.open)}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-[2px] bg-destructive" />
              {t(($) => $.widgets.overdue)}
            </span>
          </span>
        )
      }
    >
      {rows.length === 0 ? (
        <Quiet>{t(($) => $.widgets.empty)}</Quiet>
      ) : (
        <ul className="flex flex-col gap-1">
          {rows.map((row) => {
            const overdue = lateOf(row.key);
            const person =
              row.key === null || target === undefined ? (
                <span className="truncate text-sm text-text-secondary">
                  {t(($) => $.widgets.unassigned)}
                </span>
              ) : (
                <RecordLine resource={target} value={row.key} />
              );
            return (
              <li
                key={row.key ?? "none"}
                className="grid h-8 grid-cols-[minmax(0,11rem)_minmax(0,1fr)_3rem] items-center gap-3"
              >
                <span className="min-w-0">{person}</span>
                <span
                  aria-hidden
                  data-slot="workload-bar"
                  data-chart="stacked-bar"
                  className="flex h-2 overflow-hidden rounded-[2px]"
                  style={{ width: `${String((row.value / peak) * 100)}%` }}
                >
                  <span className="h-full bg-chart-1" style={{ flexGrow: row.value - overdue }} />
                  <span className="h-full bg-destructive" style={{ flexGrow: overdue }} />
                </span>
                <span className="text-end text-sm font-medium text-text-strong tabular-nums">
                  <span aria-hidden>{format.number(row.value)}</span>
                  <span className="sr-only">
                    {t(($) => $.widgets.workloadRow, { open: row.value, overdue })}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </WidgetFrame>
  );
}

export function Workload(props: WorkloadProps): ReactElement {
  const [chrome, rest] = splitChrome(props);
  return (
    <Chrome chrome={chrome}>
      <WorkloadBody {...rest} />
    </Chrome>
  );
}
