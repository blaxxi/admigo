import { isBrowsable } from "@/entities/resource";
import { Database01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Navigate } from "@tanstack/react-router";
import { useMemo } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/shared/ui/shadcn";
import {
  Breakdown,
  Dashboard,
  DashboardRow,
  Leaderboard,
  Metric,
  OmitUnsupported,
  Queues,
  RecordList,
} from "@/widgets/insights";
import { composeDashboard } from "../model/compose";
import type { DashboardBlock } from "../model/compose";

const OVERVIEW_COLUMNS = 3;
const TODAY_VARIANT = { variant: "today" } as const;
const TODAY_PAIR = "1.2fr 1fr 1.5fr";
const TODAY_SINGLE = "1fr 1.5fr";
const LISTS = "minmax(0, 2fr) minmax(0, 1fr)";

function NoResources(): ReactElement {
  const { t } = useTranslation();
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HugeiconsIcon icon={Database01Icon} strokeWidth={1.5} />
        </EmptyMedia>
        <EmptyTitle role="heading" aria-level={1}>
          {t(($) => $.states.noResources.title)}
        </EmptyTitle>
        <EmptyDescription>{t(($) => $.states.noResources.description)}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function Block({ block }: { readonly block: DashboardBlock }): ReactElement {
  const { t } = useTranslation();
  switch (block.kind) {
    case "today":
      return (
        <DashboardRow
          title={t(($) => $.dashboard.today)}
          columns={block.leads.length > 1 ? TODAY_PAIR : TODAY_SINGLE}
        >
          {block.leads.map((lead) => (
            <Metric key={lead.metric ?? "count"} {...lead} {...TODAY_VARIANT} />
          ))}
          <Queues />
        </DashboardRow>
      );
    case "overview":
      return (
        <DashboardRow title={t(($) => $.dashboard.overview)} columns={OVERVIEW_COLUMNS} period>
          {block.tiles.map((tile) =>
            tile.kind === "metric" ? (
              <Metric
                key={`${tile.props.resource}:${tile.props.metric ?? "count"}`}
                {...tile.props}
              />
            ) : (
              <Breakdown key={`${tile.props.resource}:breakdown`} {...tile.props} />
            ),
          )}
        </DashboardRow>
      );
    case "lists":
      return (
        <DashboardRow columns={block.ranking === undefined ? undefined : LISTS}>
          <RecordList resource={block.recent} />
          {block.ranking === undefined ? null : <Leaderboard {...block.ranking} />}
        </DashboardRow>
      );
    default: {
      const never: never = block;
      return never;
    }
  }
}

export function HomePage(): ReactElement {
  const admin = useAdmin();
  const { statuses, dashboard, home: Home } = useSettings();
  const blocks = useMemo(
    () =>
      composeDashboard(
        admin,
        { has: (resource, field) => statuses[`${resource}.${field}`] !== undefined },
        dashboard,
      ),
    [admin, statuses, dashboard],
  );
  if (Home !== undefined) return <Home />;
  const first = admin.resources.find(({ def }) => isBrowsable(def));
  if (first === undefined) return <NoResources />;
  if (blocks.length === 0) {
    return <Navigate to={ROUTE_PATHS.list} params={{ resource: first.def.name }} replace />;
  }
  return (
    <Dashboard
      {...(dashboard === false || dashboard?.period === undefined
        ? {}
        : { period: dashboard.period })}
      {...(dashboard === false || dashboard?.presets === undefined
        ? {}
        : { presets: dashboard.presets })}
      {...(dashboard === false || dashboard?.compare === undefined
        ? {}
        : { compare: dashboard.compare })}
    >
      {blocks.map((block) => (
        <OmitUnsupported key={block.kind}>
          <Block block={block} />
        </OmitUnsupported>
      ))}
    </Dashboard>
  );
}
