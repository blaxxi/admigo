import type { ResourceDef } from "@admigo/core";
import { useQuickEdit } from "./use-quick-edit";
import { useViewContext, useViewRows } from "./use-view";
import type { ResourceViewProps, Row, ViewContext } from "./use-view";

export interface ResourceViewState {
  readonly resource: ResourceDef;
  readonly records: readonly Row[];
  readonly total: number | undefined;
  readonly loading: boolean;
  readonly error: unknown;
  readonly more: boolean;
  readonly loadMore: () => void;
  readonly retry: () => void;
  readonly idOf: (record: Row) => string;
  readonly open: (id: string) => void;
  readonly save: (record: Row, values: Row) => Promise<boolean>;
  readonly saving: (record: Row) => boolean;
}

function useRequiredView(props: ResourceViewProps): ViewContext {
  const view = useViewContext(props);
  if (view === undefined) throw new Error(`The admin has no resource named "${props.resource}".`);
  return view;
}

export function useResourceView(props: ResourceViewProps): ResourceViewState {
  const view = useRequiredView(props);
  const rows = useViewRows(view.resource, view.query);
  const edit = useQuickEdit(view.resource);
  return {
    resource: view.def,
    records: rows.rows.map(edit.shown),
    total: rows.total,
    loading: rows.loading,
    error: rows.error,
    more: rows.more,
    loadMore: rows.loadMore,
    retry: rows.retry,
    idOf: view.idOf,
    open: view.open,
    save: edit.patch,
    saving: edit.busy,
  };
}
