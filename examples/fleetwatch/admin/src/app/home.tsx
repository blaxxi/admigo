import { Breakdown, Dashboard, DashboardRow, MapView, Metric, RecordList } from "@admigo/ui";
import type { ReactElement } from "react";

const NEWEST = [{ field: "occurredAt", dir: "desc" }] as const;

export function Operations(): ReactElement {
  return (
    <Dashboard title="Operations" period="30d">
      <DashboardRow columns="minmax(0, 1.6fr) minmax(0, 1fr)">
        <MapView resource="vehicles" list={false} />
        <RecordList resource="incidents" variant="feed" sort={NEWEST} label="Alerts" limit={9} />
      </DashboardRow>
      <DashboardRow title="Fleet" columns={3} period>
        <Breakdown resource="vehicles" field="status" label="Fleet utilization" />
        <Metric resource="trips" time="scheduledStart" label="Trips scheduled" />
        <Metric resource="incidents" time="occurredAt" label="Incidents" polarity="down-good" />
      </DashboardRow>
      <DashboardRow columns="minmax(0, 1.6fr) minmax(0, 1fr)">
        <RecordList
          resource="trips"
          variant="due"
          time="scheduledEnd"
          label="Arrivals due"
          limit={10}
        />
        <Breakdown resource="trips" field="status" label="Trips by status" />
      </DashboardRow>
    </Dashboard>
  );
}
