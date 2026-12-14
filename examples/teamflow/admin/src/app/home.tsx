import {
  Breakdown,
  Dashboard,
  DashboardRow,
  Metric,
  RecordList,
  useCurrentUser,
  Workload,
} from "@admigo/ui";
import type { ReactElement } from "react";

const DONE = [{ field: "status", op: "eq", value: "done" }] as const;
const RECENTLY_UPDATED = [{ field: "updated_at", dir: "desc" }] as const;

export function MyWork(): ReactElement {
  const user = useCurrentUser();
  const mine =
    user?.id === undefined ? [] : [{ field: "assignee_id", op: "eq" as const, value: user.id }];
  return (
    <Dashboard title="My work" period="30d">
      <DashboardRow columns="minmax(0, 1.5fr) minmax(0, 1fr)">
        <RecordList resource="tasks" variant="due" filters={mine} label="My tasks due soon" />
        <RecordList resource="comments" variant="feed" label="Latest comments" limit={7} />
      </DashboardRow>
      <DashboardRow title="Team" columns="minmax(0, 1fr) minmax(0, 1.5fr)" period>
        <Metric resource="tasks" time="completed_at" filters={DONE} label="Tasks completed" />
        <Workload resource="tasks" by="assignee_id" label="Open tasks by assignee" />
      </DashboardRow>
      <DashboardRow columns="minmax(0, 1.5fr) minmax(0, 1fr)">
        <RecordList
          resource="tasks"
          variant="feed"
          sort={RECENTLY_UPDATED}
          time="updated_at"
          label="Recently updated"
          limit={6}
        />
        <Breakdown resource="tasks" field="priority" label="Tasks by priority" />
      </DashboardRow>
    </Dashboard>
  );
}
