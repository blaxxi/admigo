import type { Query } from "@admigo/core";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { defaultQuery, rowKey } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS } from "@/shared/config";
import type { ListState } from "../model/use-list-state";
import { useTableModel } from "../model/use-table-model";
import { ResourceTable } from "./resource-table";

export interface TableViewProps {
  readonly resource: string;
  readonly query?: Query;
  readonly activeId?: string;
  readonly onOpen?: (id: string) => void;
  readonly className?: string;
  readonly empty?: ReactNode;
}

const NO_DROPPED: readonly string[] = [];

function useLocalList(start: Query): ListState {
  const key = JSON.stringify(start);
  const [state, setState] = useState({ key, query: start });
  if (state.key !== key) setState({ key, query: start });
  return {
    query: state.key === key ? state.query : start,
    dropped: NO_DROPPED,
    setQuery: (query) => setState({ key, query }),
    dismissDropped: () => undefined,
  };
}

export function TableView({
  resource: name,
  query,
  activeId,
  onOpen,
  className,
  empty,
}: TableViewProps): ReactElement {
  const admin = useAdmin();
  const resource = admin.findResource(name);
  if (resource === undefined) throw new Error(`TableView: there is no resource "${name}".`);
  const { def } = resource;
  const state = useLocalList(query ?? defaultQuery(def));
  const model = useTableModel(resource, state);
  const navigate = useNavigate();
  const router = useRouter();
  const open =
    onOpen ??
    (def.operations.get
      ? (id: string) =>
          void navigate({ to: ROUTE_PATHS.record, params: { resource: def.name, id } })
      : undefined);
  const nothing = empty !== undefined && model.rows.total === 0 && !model.rows.loading;
  return (
    <div data-slot="table-view" className={cn("flex min-h-0 min-w-0 flex-1 flex-col", className)}>
      {nothing ? (
        empty
      ) : (
        <ResourceTable
          model={model}
          {...(activeId === undefined ? {} : { activeId })}
          onOpen={open}
          {...(def.operations.get
            ? {
                rowHref: (row: Readonly<Record<string, unknown>>) =>
                  router.buildLocation({
                    to: ROUTE_PATHS.record,
                    params: { resource: def.name, id: rowKey(def, row) },
                  }).href,
              }
            : {})}
        />
      )}
    </div>
  );
}
