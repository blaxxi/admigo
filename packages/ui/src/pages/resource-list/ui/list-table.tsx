import type { AdminResource } from "@admigo/core";
import type { ReactElement } from "react";
import { rowKey, useRowName } from "@/entities/resource";
import { RowActionGroup, useReorder, useRowActionsWidth } from "@/features/edit-record";
import type { usePeek } from "@/widgets/record-view";
import { ResourceTable } from "@/widgets/resource-table";
import type { TableModel } from "@/widgets/resource-table";
import type { ListOpening } from "../model/use-list-opening";

type Row = Readonly<Record<string, unknown>>;

export function ListTable({
  resource,
  model,
  opening,
  peek,
  activeId,
  beside,
}: {
  readonly resource: AdminResource;
  readonly model: TableModel;
  readonly opening: ListOpening;
  readonly peek: ReturnType<typeof usePeek>;
  readonly activeId: string | undefined;
  readonly beside: string | undefined;
}): ReactElement {
  const { def } = resource;
  const order = useReorder(resource, model.rows.rows);
  const actionsWidth = useRowActionsWidth(resource);
  const rowName = useRowName();
  const { canOpen, canPreview, rowHref } = opening;
  return (
    <ResourceTable
      model={model}
      activeId={activeId}
      {...(beside === undefined ? {} : { beside })}
      onOpen={opening.linked ? opening.openAt : canPreview ? peek.open : undefined}
      onOpenPage={canOpen ? peek.openPage : undefined}
      rowActionsWidth={actionsWidth}
      {...(rowHref === undefined ? {} : { rowHref })}
      {...(def.reorder === undefined
        ? {}
        : { onReorder: (row: Row, over: Row) => order(row).drop?.(over) ?? false })}
      rowActions={(row, focused) => {
        const id = rowKey(def, row);
        return (
          <RowActionGroup
            resource={resource}
            id={id}
            title={rowName(def, row)}
            record={row}
            tabbable={focused}
            onPeek={canPreview ? () => peek.open(id) : undefined}
            order={order(row)}
          />
        );
      }}
    />
  );
}
