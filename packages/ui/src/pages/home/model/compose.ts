import type { Admin, AdminResource, ResourceDef } from "@admigo/core";
import {
  breakdownField,
  navResources,
  createdField,
  eventField,
  isPerson,
  moneyFields,
  negativeMoney,
  relationResource,
} from "@/entities/resource";
import type { StatusLookup } from "@/entities/resource";
import type { DashboardSettings } from "@/shared/config";
import type {
  BreakdownResourceProps,
  LeaderboardResourceProps,
  MetricResourceProps,
} from "@/widgets/insights";

export type OverviewTile =
  | { readonly kind: "metric"; readonly props: MetricResourceProps }
  | { readonly kind: "breakdown"; readonly props: BreakdownResourceProps };

export type DashboardBlock =
  | { readonly kind: "today"; readonly leads: readonly MetricResourceProps[] }
  | { readonly kind: "overview"; readonly tiles: readonly OverviewTile[] }
  | {
      readonly kind: "lists";
      readonly recent: string;
      readonly ranking: LeaderboardResourceProps | undefined;
    };

const FULL_ROW = 3;
const FOREIGN_KEY = /(_id|Id)$/;

export function primaryScore(def: ResourceDef, statuses: StatusLookup): number {
  const time = eventField(def);
  if (time === undefined) return 0;
  const status = breakdownField(def, statuses) === undefined ? 0 : 2;
  const money = moneyFields(def).length > 0 ? 2 : 0;
  return (time.type === "date" ? 2 : 1) + status + money;
}

function pickPrimary(
  admin: Admin,
  statuses: StatusLookup,
  name: string | undefined,
): AdminResource | undefined {
  const candidates = navResources(admin);
  if (name !== undefined) return candidates.find(({ def }) => def.name === name);
  let best: AdminResource | undefined;
  let bestScore = 0;
  for (const resource of candidates) {
    const score = primaryScore(resource.def, statuses);
    if (score > bestScore) {
      best = resource;
      bestScore = score;
    }
  }
  return best;
}

function rankingKey(def: ResourceDef): string | undefined {
  const relations = def.fields.filter(
    (field) =>
      field.relation?.kind === "belongsTo" &&
      relationResource(field) !== undefined &&
      relationResource(field) !== def.name,
  );
  return (relations.find((field) => FOREIGN_KEY.test(field.name)) ?? relations[0])?.name;
}

function fullRows<T>(tiles: readonly T[]): readonly T[] {
  if (tiles.length <= FULL_ROW) return tiles;
  return tiles.slice(0, Math.floor(tiles.length / FULL_ROW) * FULL_ROW);
}

export function composeDashboard(
  admin: Admin,
  statuses: StatusLookup,
  settings: DashboardSettings | false | undefined,
): readonly DashboardBlock[] {
  if (settings === false) return [];
  const primary = pickPrimary(admin, statuses, settings?.primary);
  if (primary === undefined) return [];
  const { def } = primary;
  const name = def.name;
  const time = eventField(def);
  const [value] = moneyFields(def);
  const blocks: DashboardBlock[] = [];
  if (time !== undefined) {
    const volume: MetricResourceProps | undefined =
      value === undefined ? undefined : { resource: name, metric: `sum:${value.name}` };
    const count: MetricResourceProps = { resource: name };
    blocks.push({
      kind: "today",
      leads: volume === undefined ? [count] : [volume, count],
    });
    const negative = negativeMoney(def);
    const people = navResources(admin).find(
      (resource) => resource !== primary && isPerson(resource.def) && createdField(resource.def),
    );
    const joined = people === undefined ? undefined : createdField(people.def);
    const status = breakdownField(def, statuses);
    const tiles: OverviewTile[] = [
      ...(volume === undefined ? [] : [{ kind: "metric" as const, props: volume }]),
      { kind: "metric", props: count },
      ...(value === undefined
        ? []
        : [
            {
              kind: "metric" as const,
              props: { resource: name, metric: `average:${value.name}` as const },
            },
          ]),
      ...(negative === undefined
        ? []
        : [
            {
              kind: "metric" as const,
              props: {
                resource: name,
                metric: `sum:${negative.name}` as const,
                polarity: "down-good" as const,
              },
            },
          ]),
      ...(people === undefined || joined === undefined
        ? []
        : [
            {
              kind: "metric" as const,
              props: { resource: people.def.name, time: joined.name },
            },
          ]),
      ...(status === undefined
        ? []
        : [{ kind: "breakdown" as const, props: { resource: name, field: status.name } }]),
    ];
    blocks.push({ kind: "overview", tiles: fullRows(tiles) });
  }
  const key = rankingKey(def);
  blocks.push({
    kind: "lists",
    recent: name,
    ranking:
      key === undefined
        ? undefined
        : {
            resource: name,
            by: key,
            metric: value === undefined ? "count" : `sum:${value.name}`,
          },
  });
  return blocks;
}
