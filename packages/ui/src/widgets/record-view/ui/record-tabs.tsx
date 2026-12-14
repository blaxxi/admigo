import type { AdminResource, ResourceDef } from "@admigo/core";
import { get } from "es-toolkit/compat";
import { Fragment } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useListedRelations, useRecordRelations } from "@/entities/resource";
import { recordSettings, useSettings } from "@/shared/config";
import type { RecordTabItem, RecordTabSetting } from "@/shared/config";
import { Tabs as LocalTabs, TabStrip } from "@/shared/ui/blocks";
import { Tabs, TabsContent } from "@/shared/ui/shadcn";
import type { RecordLayout, SectionKind } from "../model/layout";
import { useRailPlan } from "../model/use-rail-plan";
import { useRecordTab } from "../model/use-record-tab";
import { useRelationCounts } from "../model/use-relation-counts";
import type { RelationCount } from "../model/use-relation-counts";
import { RecordActions } from "./record-actions";
import { Sections } from "./record-body";
import { Timeline } from "./record-timeline";
import { Facts, TitleLine } from "./record-header";
import { KeyNumbers } from "./key-numbers";
import { RecordRail } from "./record-rail";
import type { RelatedMore } from "./record-view";

type Row = Readonly<Record<string, unknown>>;
type RelationDef = NonNullable<ResourceDef["relations"]>[number];

export interface TabPanel {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
  readonly content: ReactNode;
}

export interface TabbedProps {
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
  readonly layout: RecordLayout;
  readonly title: string;
  readonly related:
    ((relation: RelationDef, limit: number, more?: RelatedMore) => ReactNode) | undefined;
  readonly header?: ReactNode;
  readonly siblings?: ReactNode;
}

const LIMIT = 8;
const PROSE: readonly SectionKind[] = ["text"];
const REST: readonly SectionKind[] = ["items", "list", "object", "gallery"];
const EVERY: readonly SectionKind[] = [...PROSE, ...REST];
const PANEL =
  "grid content-start gap-6 p-(--gutter) min-[1100px]:grid-cols-[minmax(0,1fr)_320px] min-[1100px]:has-[>[data-main]:empty]:grid-cols-1 min-[1100px]:has-[>aside:empty]:grid-cols-1";

export function RecordTabs({
  slot,
  title,
  header,
  panels,
}: {
  readonly slot: string;
  readonly title: string;
  readonly header: ReactNode;
  readonly panels: readonly TabPanel[];
}): ReactElement {
  const { t } = useTranslation();
  const { tab, setTab } = useRecordTab();
  const first = panels[0]?.value;
  const current = panels.some((panel) => panel.value === tab) ? tab : first;
  return (
    <Tabs
      value={current}
      onValueChange={(next) => setTab(next === first ? undefined : String(next))}
      render={<article data-slot={slot} />}
      className="flex min-h-0 flex-1 flex-col gap-0 overflow-y-auto"
    >
      <header className="flex flex-col gap-3 border-b border-border px-(--gutter) pt-(--gutter) has-[>[data-slot=tabs-list]]:pb-0 pb-(--gutter)">
        {header}
        {panels.length < 2 ? null : (
          <TabStrip
            label={t(($) => $.record.sections, { record: title })}
            items={panels.map(({ value, label, count }) => ({
              value,
              label,
              ...(count === undefined ? {} : { count }),
            }))}
            className="-mt-2 -mb-px border-b-0"
          />
        )}
      </header>
      {panels.map((panel) => (
        <TabsContent key={panel.value} value={panel.value} className={PANEL}>
          {panel.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}

function tabCount(
  setting: RecordTabSetting,
  record: Row,
  counts: readonly RelationCount[],
): number | undefined {
  if (setting.count === false) return undefined;
  if (typeof setting.count === "function") return setting.count(record);
  if (typeof setting.count === "string") {
    const value: unknown = get(record, setting.count);
    return typeof value === "number" ? value : undefined;
  }
  const [only, ...more] = setting.items ?? [];
  if (typeof only !== "string" || more.length > 0) return undefined;
  return counts.find(({ relation }) => relation.name === only)?.count;
}

function itemName(item: RecordTabItem): string {
  if (typeof item === "string") return item;
  return "relation" in item ? item.relation : item.id;
}

function itemNames(item: RecordTabItem): readonly string[] {
  if (typeof item === "string") return [item];
  return "relation" in item ? [item.relation] : item.tabs.flatMap((tab) => tab.items);
}

export function useConfiguredTabs(def: ResourceDef): readonly RecordTabSetting[] {
  const { records } = useSettings();
  return recordSettings(records, def.name).tabs ?? [];
}

function useKnownItems(def: ResourceDef, layout: RecordLayout): ReadonlySet<string> {
  const { sections } = useSettings();
  const relations = useRecordRelations(def);
  const own = sections?.[def.name];
  return new Set([
    ...layout.sections.map((section) => section.field.name),
    ...(own?.add ?? []).map((slot) => slot.id),
    ...(own?.reads ?? []).map((source) => source.operation),
    ...relations.map((relation) => relation.name),
  ]);
}

export function useTabPanels({
  resource,
  id,
  record,
  layout,
  title,
  related,
  lead,
  side,
  siblings,
}: TabbedProps & {
  readonly lead?: ReactNode;
  readonly side?: ReactNode;
}): readonly TabPanel[] {
  const { def } = resource;
  const tabs = useConfiguredTabs(def);
  const known = useKnownItems(def, layout);
  const relations = useListedRelations(def);
  const counts = useRelationCounts(resource, id, related === undefined ? [] : relations);
  const { setTab } = useRecordTab();
  const placed = new Set(tabs.flatMap((tab) => (tab.items ?? []).flatMap(itemNames)));
  for (const tab of tabs) {
    for (const name of (tab.items ?? []).flatMap(itemNames)) {
      if (!known.has(name)) {
        throw new Error(
          `Record tab "${tab.id}" of ${def.name}: there is no section, relation or read "${name}".`,
        );
      }
    }
  }
  const unplaced = (name: string) => !placed.has(name);
  const open = (tab: string) => setTab(tab === tabs[0]?.id ? undefined : tab);
  const item = (entry: RecordTabItem): ReactNode => {
    if (typeof entry !== "string" && "tabs" in entry)
      return (
        <section data-slot="record-tab-group" aria-label={entry.label} className="min-w-0">
          <LocalTabs
            label={entry.label}
            items={entry.tabs.map(({ id: value, label }) => ({ value, label }))}
          >
            {(current) => (
              <div className="flex min-w-0 flex-col gap-5">
                {(entry.tabs.find((tab) => tab.id === current)?.items ?? []).map((name) => (
                  <Fragment key={name}>{item(name)}</Fragment>
                ))}
              </div>
            )}
          </LocalTabs>
        </section>
      );
    const name = itemName(entry);
    const relation = relations.find((candidate) => candidate.name === name);
    if (relation !== undefined && typeof entry !== "string") {
      const { limit = LIMIT, more, columns } = entry;
      return (
        related?.(
          columns === undefined ? relation : { ...relation, columns },
          limit,
          more === undefined ? undefined : { label: more.label, onOpen: () => open(more.tab) },
        ) ?? null
      );
    }
    if (relation !== undefined) return related?.(relation, LIMIT) ?? null;
    return (
      <Sections
        def={def}
        layout={layout}
        record={record}
        limit={LIMIT}
        kinds={EVERY}
        heading={title}
        pick={(candidate) => candidate === name}
      />
    );
  };
  return tabs.map((tab, index) => {
    const items = tab.items ?? [];
    const names = items.flatMap(itemNames);
    const opening = index === 0;
    const inTab = (name: string) => names.includes(name) || (opening && unplaced(name));
    return {
      value: tab.id,
      label: tab.label,
      ...countOf(tabCount(tab, record, counts)),
      content: (
        <>
          <div data-panel data-main className="peer flex min-w-0 flex-col gap-5 empty:hidden">
            {opening ? lead : null}
            {items.map((entry) => (
              <Fragment key={itemName(entry)}>{item(entry)}</Fragment>
            ))}
            {opening ? (
              <>
                <Sections
                  def={def}
                  layout={layout}
                  record={record}
                  limit={LIMIT}
                  kinds={PROSE}
                  heading={title}
                  pick={unplaced}
                />
                <Sections
                  def={def}
                  layout={layout}
                  record={record}
                  limit={LIMIT}
                  kinds={REST}
                  pick={unplaced}
                />
                {related === undefined
                  ? null
                  : relations
                      .filter((relation) => unplaced(relation.name))
                      .map((relation) => (
                        <Fragment key={relation.name}>{related(relation, LIMIT)}</Fragment>
                      ))}
                {siblings}
                <Timeline def={def} layout={layout} record={record} limit={LIMIT} />
              </>
            ) : null}
          </div>
          <aside
            data-panel
            data-slot="record-rail-panel"
            className="flex min-w-0 flex-col gap-5 empty:hidden"
          >
            <Sections
              def={def}
              layout={layout}
              record={record}
              limit={LIMIT}
              kinds={[]}
              column="side"
              pick={inTab}
            />
            {opening ? side : null}
          </aside>
        </>
      ),
    };
  });
}

function countOf(count: number | undefined): { readonly count?: number } {
  return count === undefined ? {} : { count };
}

export function TabbedLayout(props: TabbedProps): ReactElement {
  const { resource, id, record, layout, title, header } = props;
  const { def } = resource;
  const plan = useRailPlan(def, layout);
  const panels = useTabPanels({
    ...props,
    side: (
      <RecordRail resource={resource} layout={layout} plan={plan} record={record} variant="page" />
    ),
  });
  return (
    <RecordTabs
      slot="record-page"
      title={title}
      panels={panels}
      header={
        <>
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
            <TitleLine
              resource={resource}
              layout={layout}
              record={record}
              variant="page"
              heading={title}
            />
            <RecordActions resource={resource} id={id} title={title} record={record} />
          </div>
          <Facts
            def={def}
            layout={{ ...layout, status: undefined, facts: plan.facts }}
            record={record}
          />
          <KeyNumbers resource={def.name} id={id} />
          {header}
        </>
      }
    />
  );
}
