import type { AdminResource } from "@admigo/core";
import { useDeferredValue, useMemo, useState } from "react";
import { hasCustomCell, relationResource } from "@/entities/resource";
import { useCellActionLabels } from "@/features/edit-record";
import { useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { useMediaQuery } from "@/shared/lib";
import { actionColumns, availableColumns, pickColumns, relatedColumnIds } from "./columns";
import type { ColumnSpec, Row } from "./columns";
import { fillRates, demotedColumnIds } from "./density";
import { ACTIONS_PX, HOVER_QUERY } from "./grid";
import type { RelationDef } from "./use-related-list";
import { useColumnLayout } from "./use-column-layout";

const SURFACE: LabelSurface = "list";

type Layout = ReturnType<typeof useColumnLayout>;

export interface RelatedColumns extends Pick<Layout, "columns" | "layout" | "hidden" | "settling"> {
  readonly header: (column: ColumnSpec) => string;
  readonly trailing: ReturnType<typeof useCellActionLabels>;
  readonly resize: (id: string, width: number | undefined) => void;
}

function pointsBack(field: ColumnSpec["field"], relation: RelationDef, parent: string): boolean {
  return field.name === relation.foreignKey || relationResource(field) === parent;
}

export function useRelatedColumns(
  child: AdminResource,
  relation: RelationDef,
  parent: string,
  rows: readonly Row[],
  acts: boolean,
  measured: number,
): RelatedColumns {
  const label = useLabel();
  const settings = useSettings();
  const { statuses } = settings;
  const { def } = child;
  const [resized, setResized] = useState<Readonly<Record<string, number>>>({});
  const hover = useMediaQuery(HOVER_QUERY);
  const deferred = useDeferredValue(measured);
  const width = deferred === 0 ? measured : deferred;
  const header = useMemo(
    () => (column: ColumnSpec) => label.field(def, column.field, SURFACE),
    [label, def],
  );
  const candidates = useMemo(() => {
    const own = availableColumns(
      def,
      statuses,
      (field) => hasCustomCell(settings, def, field),
      settings.fields?.[def.name],
    ).filter((column) => !pointsBack(column.field, relation, parent));
    const listed = pickColumns(own, relatedColumnIds(def, own, relation.columns));
    const acting = actionColumns(def, settings.fields, statuses);
    if (relation.columns !== undefined) return [...listed, ...acting];
    const empty = demotedColumnIds(listed, rows, def);
    return [...listed.filter((column) => !empty.has(column.id)), ...acting];
  }, [def, statuses, settings, relation, parent, rows]);
  const trailing = useCellActionLabels(child);
  const buttons = useMemo(
    () =>
      new Set(
        Object.entries(settings.fields?.[def.name] ?? {}).flatMap(([name, display]) =>
          display.opens === undefined ? [] : [name],
        ),
      ),
    [settings.fields, def.name],
  );
  const fill = useMemo(() => fillRates(candidates, rows), [candidates, rows]);
  const { columns, layout, hidden, settling } = useColumnLayout({
    def,
    tail: acts && hover ? ACTIONS_PX : 0,
    ...(trailing === undefined ? {} : { trailing }),
    buttons,
    candidates,
    fill,
    rows,
    width,
    lead: 0,
    fit: true,
    resized,
    header,
    ...(relation.columns === undefined ? {} : { pinned: relation.columns }),
  });
  return {
    header,
    trailing,
    columns,
    layout,
    hidden,
    settling,
    resize: (id, next) =>
      setResized((current) => {
        const widths = { ...current };
        if (next === undefined) delete widths[id];
        else widths[id] = next;
        return widths;
      }),
  };
}
