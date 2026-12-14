import type { AdminResource } from "@admigo/core";
import { labelFromName } from "@admigo/core/primitives";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  activeView,
  defaultQuery,
  defaultView,
  featuredRelations,
  listViews,
  recordRelations,
  hasCustomCell,
  kindField,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { useRelationColumns } from "./aggregates";
import { actionColumns, availableColumns, defaultColumnIds, pickColumns } from "./columns";
import type { ColumnSpec } from "./columns";
import { demotedColumnIds, fillRates, namingRelation } from "./density";
import { useRows } from "./use-rows";
import type { Row } from "./columns";
import type { Rows } from "./use-rows";
import type { ListState } from "./use-list-state";
import { useViewSettings } from "./view-settings";
import type { ViewSettings } from "./view-settings";

const SURFACE: LabelSurface = "list";

const DEFAULT_VIEW = "default";

export interface TableModel {
  readonly resource: AdminResource;
  readonly state: ListState;
  readonly available: readonly ColumnSpec[];
  readonly preferred: readonly string[];
  readonly sparse: ReadonlySet<string>;
  readonly rows: Rows;
  readonly stable: readonly Row[];
  readonly fill: ReadonlyMap<string, number>;
  readonly keep: ReadonlySet<string>;
  readonly explicit: boolean;
  readonly settings: ViewSettings;
  readonly update: (next: Partial<ViewSettings>) => void;
  readonly selected: ReadonlySet<string>;
  readonly setSelected: (next: ReadonlySet<string>) => void;
  readonly crowded: readonly string[];
  readonly setCrowded: (ids: readonly string[]) => void;
  readonly label: (column: ColumnSpec) => string;
}

const NONE_CROWDED: readonly string[] = [];
const NOTHING_SPARSE: ReadonlySet<string> = new Set();

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => right[index] === id);
}

export function useTableModel(resource: AdminResource, state: ListState): TableModel {
  const display = useSettings();
  const { statuses } = display;
  const label = useLabel();
  const { def } = resource;
  const matched = activeView(def, state.query);
  const [lastView, setLastView] = useState(matched?.id);
  if (matched !== undefined && matched.id !== lastView) setLastView(matched.id);
  const view =
    matched ?? listViews(def).find((candidate) => candidate.id === lastView) ?? defaultView(def);
  const { settings, update } = useViewSettings(def.name, view?.id ?? DEFAULT_VIEW);
  const admin = useAdmin();
  const relations = useRelationColumns(resource, label);
  const featured = useMemo(
    () =>
      featuredRelations(
        {
          ...def,
          relations: recordRelations(
            def,
            admin.resources.map((candidate) => candidate.def),
          ),
        },
        (name) => admin.findResource(name)?.def,
      ),
    [admin, def],
  );
  const own = useMemo(
    () =>
      availableColumns(
        def,
        statuses,
        (field) => hasCustomCell(display, def, field),
        display.fields?.[def.name],
      ),
    [def, statuses, display],
  );
  const acting = useMemo(
    () => actionColumns(def, display.fields, statuses),
    [def, display.fields, statuses],
  );
  const available = useMemo(() => [...own, ...relations, ...acting], [own, relations, acting]);
  const configured = view?.columns;
  const preferred = useMemo(() => {
    if (settings.shown !== undefined) return settings.shown;
    if (configured !== undefined)
      return [
        ...configured,
        ...acting.map((column) => column.id).filter((id) => !configured.includes(id)),
      ];
    const ids = defaultColumnIds(def, own);
    const firstDate = ids.findIndex((id) =>
      own.find((column) => column.id === id)?.kind.startsWith("date"),
    );
    const at = firstDate === -1 ? ids.length : firstDate;
    const counts = relations
      .filter((column) => featured.has(column.id.slice(0, column.id.lastIndexOf(":"))))
      .map((column) => column.id);
    return [...ids.slice(0, at), ...counts, ...ids.slice(at), ...acting.map((column) => column.id)];
  }, [settings.shown, configured, def, own, relations, featured, acting]);
  const rows = useRows(resource, state.query);
  const baseQuery = useMemo(() => view?.query ?? defaultQuery(def), [view, def]);
  const base = useRows(resource, baseQuery);
  const stable = base.rows.length > 0 ? base.rows : rows.rows;
  const pinned = settings.pinned;
  const keep = useMemo(
    () =>
      new Set([
        ...keptColumns(available, state.query, baseQuery, pinned ?? []),
        ...acting.map((column) => column.id),
      ]),
    [available, state.query, baseQuery, pinned, acting],
  );
  const named = settings.shown ?? configured;
  const sparse = useMemo(() => {
    if (named !== undefined) return NOTHING_SPARSE;
    const candidates = pickColumns(available, preferred).filter(
      (column) => !keep.has(column.id) && column.locale === undefined,
    );
    return demotedColumnIds(candidates, stable, def);
  }, [named, available, preferred, keep, stable, def]);
  const fill = useMemo(() => fillRates(available, stable), [available, stable]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [crowded, keepCrowded] = useState<readonly string[]>(NONE_CROWDED);
  const setCrowded = useCallback(
    (ids: readonly string[]) => keepCrowded((current) => (sameIds(current, ids) ? current : ids)),
    [],
  );
  const { t } = useTranslation();
  const naming = useMemo(() => {
    const name = namingRelation(def, stable);
    return def.fields.find((field) => field.name === name);
  }, [def, stable]);
  const columnLabel = useCallback(
    (column: ColumnSpec) => {
      const named = column.kind === "primary" && column.field.name === def.idField;
      if (named && naming === undefined && kindField(def) !== undefined)
        return label.resourceOne(def) ?? labelFromName(label.nouns(def).one);
      const shown = named && naming !== undefined ? naming : column.field;
      const name =
        own.some((candidate) => candidate.id === column.id) && def.fields.includes(shown)
          ? label.field(def, shown, SURFACE)
          : shown.label;
      return column.locale === undefined
        ? name
        : t(($) => $.content.column, { field: name, code: column.locale.toUpperCase() });
    },
    [own, def, label, t, naming],
  );
  return {
    resource,
    state,
    available,
    preferred,
    sparse,
    rows,
    stable,
    fill,
    keep,
    explicit: named !== undefined,
    settings,
    update,
    selected,
    setSelected,
    crowded,
    setCrowded,
    label: columnLabel,
  };
}

function keptColumns(
  columns: readonly ColumnSpec[],
  query: TableModel["state"]["query"],
  base: TableModel["state"]["query"],
  pinned: readonly string[],
): ReadonlySet<string> {
  const chosen = query.sort.filter(
    (sort) => !base.sort.some((own) => own.field === sort.field && own.dir === sort.dir),
  );
  const fields = new Set([
    ...chosen.map((sort) => sort.field),
    ...query.filters.map((filter) => filter.field),
  ]);
  return new Set([
    ...pinned,
    ...columns
      .filter(
        (column) =>
          fields.has(column.id) ||
          fields.has(column.field.name) ||
          fields.has(`${column.field.name}_id`),
      )
      .map((column) => column.id),
  ]);
}

export function visibleColumns(model: TableModel): ColumnSpec[] {
  return pickColumns(
    model.available,
    model.preferred.filter((id) => !model.sparse.has(id)),
  );
}
