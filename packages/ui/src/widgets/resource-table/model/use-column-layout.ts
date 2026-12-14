import { useSettings } from "@/shared/config";
import type { ResourceDef } from "@admigo/core";
import { isEqual } from "es-toolkit/predicate";
import { useQueryClient } from "@tanstack/react-query";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildTree,
  isHierarchical,
  KIND_LIMITS,
  optionsQuery,
  pathTo,
  relationKey,
  relationResource,
  titleField,
  useContentLocale,
  useRecordNames,
  useTimedTemplates,
} from "@/entities/resource";
import { keys, useAdmin, useCacheValue } from "@/shared/api";
import type { CacheEventFilter } from "@/shared/api";
import { useFormat, useLabel } from "@/shared/i18n";
import { useFontsLoaded, useMinute } from "@/shared/lib";
import { hideTiers, sizingKind } from "./columns";
import type { ColumnSpec, Row } from "./columns";
import { measureIdeal, ratchetIdeals, tableFonts } from "./measure";
import type { Measured } from "./measure";
import { crowdColumns, ESSENTIAL, fitColumns, layoutColumns } from "./sizing";
import type { ColumnLayout, SizedColumn } from "./sizing";

const UNNAMED = /#\S*$/;
const HOUR_MS = 3_600_000;

export interface ColumnLayoutInput {
  readonly def: ResourceDef;
  readonly candidates: readonly ColumnSpec[];
  readonly rows: readonly Row[];
  readonly stable?: readonly Row[];
  readonly keep?: ReadonlySet<string>;
  readonly fill?: ReadonlyMap<string, number>;
  readonly beside?: string;
  readonly width: number;
  readonly lead: number;
  readonly fit?: boolean;
  readonly tail?: number;
  readonly resized: Readonly<Record<string, number>>;
  readonly pinned?: readonly string[];
  readonly header: (column: ColumnSpec) => string;
  readonly trailing?: (field: string, row: Row) => readonly string[];
  readonly editable?: (column: ColumnSpec) => boolean;
  readonly buttons?: ReadonlySet<string>;
}

export interface ColumnFit {
  readonly columns: readonly ColumnSpec[];
  readonly layout: ColumnLayout;
  readonly hidden: readonly string[];
  readonly pending: boolean;
  readonly settling: boolean;
}

const SETTLE_CAP_MS = 5000;

function useSettling(ready: boolean, pending: boolean): boolean {
  const [settled, setSettled] = useState(false);
  if (!settled && ready && !pending) setSettled(true);
  useEffect(() => {
    if (settled || !ready) return undefined;
    const timer = window.setTimeout(() => setSettled(true), SETTLE_CAP_MS);
    return () => window.clearTimeout(timer);
  }, [settled, ready]);
  return !settled && pending;
}

const NOTHING_PINNED: readonly string[] = [];

const RECORD = "record";
const LIST = "list";

type Lookup = (key: QueryKey) => boolean;

function loadedCount(client: QueryClient, lookup: Lookup): number {
  return client
    .getQueryCache()
    .findAll({ predicate: (query) => lookup(query.queryKey) })
    .filter((query) => query.state.status === "success").length;
}

function recordsOf(client: QueryClient, count: number): ReadonlyMap<string, unknown> {
  if (count === 0) return new Map();
  return new Map(
    client
      .getQueryCache()
      .findAll({ predicate: (query) => query.queryKey[1] === RECORD })
      .map((query) => [JSON.stringify(query.queryKey), query.state.data]),
  );
}

function useLoaded(lookup: Lookup): number {
  const touches = useCallback<CacheEventFilter>(
    (event) => event.type === "updated" && lookup(event.query.queryKey),
    [lookup],
  );
  return useCacheValue((client) => loadedCount(client, lookup), touches);
}

const isRecord: Lookup = (key) => key[1] === RECORD;

function useAncestors(): (name: string, id: string | number) => readonly string[] | undefined {
  const admin = useAdmin();
  const client = useQueryClient();
  const trees = useMemo(() => {
    const names = new Set(
      admin.resources
        .filter(({ def: target }) => isHierarchical(target))
        .map(({ def: target }) => target.name),
    );
    return (key: QueryKey) => key[1] === LIST && typeof key[0] === "string" && names.has(key[0]);
  }, [admin]);
  const branches = useLoaded(trees);
  return useMemo(() => {
    const forest = new Map(
      admin.resources.flatMap((target) => {
        if (branches === 0 || !isHierarchical(target.def)) return [];
        const rows = client.getQueryData(optionsQuery(target).queryKey)?.items;
        return rows === undefined ? [] : [[target.def.name, buildTree(target.def, rows)] as const];
      }),
    );
    return (name: string, id: string | number): readonly string[] | undefined => {
      const tree = forest.get(name);
      if (tree === undefined) return undefined;
      return pathTo(tree, String(id))
        .slice(0, -1)
        .map((node) => node.label);
    };
  }, [admin, client, branches]);
}

interface MeasureInput {
  readonly def: ResourceDef;
  readonly candidates: readonly ColumnSpec[];
  readonly header: (column: ColumnSpec) => string;
  readonly title: (row: Row) => string | undefined;
  readonly records: ReadonlyMap<string, unknown>;
  readonly ancestors: (name: string, id: string | number) => readonly string[] | undefined;
  readonly trailing?: (field: string, row: Row) => readonly string[];
  readonly buttons?: ReadonlySet<string>;
}

function useMeasure({
  def,
  candidates,
  header,
  title,
  records,
  ancestors,
  trailing,
  buttons,
}: MeasureInput): (source: readonly Row[]) => Map<string, Measured> {
  const admin = useAdmin();
  const label = useLabel();
  const format = useFormat();
  const widths = useSettings().fields?.[def.name];
  const { fill: template } = useTimedTemplates(false);
  const relative = candidates.some((column) => column.field.format === "relative");
  const now = useMinute((minute) => (relative ? minute : Math.floor(minute / HOUR_MS) * HOUR_MS));
  const fonts = useFontsLoaded();
  const { locale } = useContentLocale();
  return useMemo(() => {
    const { family, mono } = tableFonts();
    const ctx = {
      def,
      names: admin.resources.map((resource) => resource.def.name),
      cached: (resource: string, id: string | number): unknown =>
        records.get(JSON.stringify(keys.record(resource, id))),
      ancestors,
      related: (name: string) => admin.findResource(name)?.def,
      format,
      label,
      family,
      now: new Date(now),
      fonts,
      locale,
      title,
      ...(trailing === undefined ? {} : { trailing }),
      ...(buttons === undefined ? {} : { buttons }),
      ...(widths === undefined ? {} : { display: widths }),
      fill: template,
    };
    return (source: readonly Row[]) =>
      new Map(
        candidates.map((column) => [
          column.id,
          measureIdeal(column, header(column), source, ctx, mono),
        ]),
      );
  }, [
    candidates,
    def,
    admin,
    format,
    label,
    now,
    header,
    fonts,
    locale,
    records,
    ancestors,
    title,
    trailing,
    buttons,
    widths,
    template,
  ]);
}

function sizedColumn(
  base: Pick<SizedColumn, "id" | "kind" | "tier" | "holdsActions" | "editable">,
  measured: Measured | undefined,
  asked: number | undefined,
): SizedColumn {
  if (asked !== undefined && measured !== undefined)
    return {
      ...base,
      ideal: Math.max(measured.ideal, asked),
      widest: Math.max(measured.widest, asked),
      content: Math.max(measured.content, asked),
      header: Math.max(measured.header ?? 0, asked),
      ...(measured.whole === true ? { whole: true } : {}),
    };
  const least = KIND_LIMITS[base.kind].min;
  return {
    ...base,
    ideal: measured?.ideal ?? least,
    widest: measured?.widest ?? least,
    content: measured?.content ?? least,
    ...(measured?.snug === undefined ? {} : { snug: measured.snug }),
    ...(measured?.whole === true ? { whole: true } : {}),
    ...(measured?.least === undefined ? {} : { least: measured.least }),
    ...(measured?.header === undefined ? {} : { header: measured.header }),
  };
}

export function useColumnLayout({
  def,
  candidates,
  rows,
  stable = rows,
  keep,
  fill,
  beside,
  width,
  lead,
  fit = false,
  tail = 0,
  resized,
  pinned = NOTHING_PINNED,
  header,
  trailing,
  editable,
  buttons,
}: ColumnLayoutInput): ColumnFit {
  const admin = useAdmin();
  const widths = useSettings().fields?.[def.name];
  const fonts = useFontsLoaded();
  const names = useRecordNames(def, rows);
  const title = useCallback(
    (row: Row): string | undefined => {
      const name = names(row);
      return UNNAMED.test(name) ? undefined : name;
    },
    [names],
  );
  const named = titleField(def) !== undefined || rows.some((row) => title(row) !== undefined);
  const client = useQueryClient();
  const loaded = useLoaded(isRecord);
  const records = useMemo(() => recordsOf(client, loaded), [client, loaded]);
  const ancestors = useAncestors();
  const measure = useMeasure({
    def,
    candidates,
    header,
    title,
    records,
    ancestors,
    ...(trailing === undefined ? {} : { trailing }),
    ...(buttons === undefined ? {} : { buttons }),
  });
  const fresh = useMemo(() => measure(rows), [measure, rows]);
  const waiting = useCallback(
    (shown: readonly ColumnSpec[]) =>
      shown.some((column) => {
        const target = column.kind === "relation" ? relationResource(column.field) : undefined;
        const resource = admin.findResource(target);
        if (target === undefined || resource === undefined) return false;
        if (relationKey(column.field, resource.def) !== undefined) return false;
        return rows.some((row) => {
          const value = column.read(row);
          return (
            (typeof value === "string" || typeof value === "number") &&
            records.get(JSON.stringify(keys.record(target, value))) === undefined &&
            client.getQueryState(keys.record(target, value))?.status !== "error"
          );
        });
      }),
    [rows, records, admin, client],
  );
  const settled = useMemo(
    () => (stable === rows ? undefined : measure(stable)),
    [measure, stable, rows],
  );
  const key = [
    def.name,
    candidates.map((column) => column.id).join(","),
    width,
    fonts,
    JSON.stringify(resized),
  ].join("|");
  const [kept, setKept] = useState<{
    readonly key: string;
    readonly ideals: ReadonlyMap<string, Measured>;
  }>(() => ({ key, ideals: fresh }));
  const ideals = kept.key === key ? ratchetIdeals(kept.ideals, fresh) : fresh;
  if (kept.key !== key || ideals !== kept.ideals) setKept({ key, ideals });
  const tiers = useMemo(
    () =>
      hideTiers(def, candidates, {
        ...(keep === undefined ? {} : { keep }),
        ...(fill === undefined ? {} : { fill }),
        ...(beside === undefined ? {} : { beside }),
      }),
    [def, candidates, keep, fill, beside],
  );
  const acting = useMemo(
    () =>
      new Set(
        candidates
          .filter(
            (column) =>
              column.actions === true ||
              (trailing !== undefined &&
                rows.some((row) => trailing(column.field.name, row).length > 0)),
          )
          .map((column) => column.id),
      ),
    [candidates, trailing, rows],
  );
  const sizedBy = useCallback(
    (source: ReadonlyMap<string, Measured>) =>
      (column: ColumnSpec): SizedColumn => {
        const kind = column.kind === "primary" && !named ? "id" : sizingKind(column);
        const kept = pinned.includes(column.id) || resized[column.id] !== undefined;
        return sizedColumn(
          {
            id: column.id,
            kind,
            tier: kept ? ESSENTIAL : (tiers.get(column.id) ?? ESSENTIAL),
            ...(acting.has(column.id) ? { holdsActions: true } : {}),
            ...(editable?.(column) === true ? { editable: true } : {}),
          },
          source.get(column.id),
          widths?.[column.id]?.width,
        );
      },
    [named, pinned, resized, tiers, widths, acting, editable],
  );
  const settling = useSettling(fit && rows.length > 0, waiting(candidates));
  const next = useMemo(() => {
    const sized = sizedBy(ideals);
    const result = (ids: ReadonlySet<string>): ColumnFit => {
      const kept = candidates.filter((column) => ids.has(column.id));
      return {
        columns: kept,
        layout: layoutColumns(kept.map(sized), width, lead, resized, tail),
        hidden: candidates.filter((column) => !ids.has(column.id)).map((column) => column.id),
        pending: waiting(kept),
        settling,
      };
    };
    const idsOf = (columns: readonly SizedColumn[]) => new Set(columns.map((column) => column.id));
    if (width === 0) return result(idsOf(candidates.map(sized)));
    if (fit) return result(idsOf(fitColumns(candidates.map(sized), width, lead)));
    const decide = settled === undefined ? sized : sizedBy(settled);
    return result(idsOf(crowdColumns(candidates.map(decide), width, lead, tail)));
  }, [candidates, ideals, settled, fit, width, lead, sizedBy, resized, tail, waiting, settling]);
  const [last, setLast] = useState(next);
  const same = last === next || isEqual(last, next);
  if (!same) setLast(next);
  return same ? last : next;
}
