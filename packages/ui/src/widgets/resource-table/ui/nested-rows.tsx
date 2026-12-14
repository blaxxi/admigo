import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, ResourceDef } from "@admigo/core";
import { get } from "es-toolkit/compat";
import { useMemo, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { rowKey, useRowName } from "@/entities/resource";
import { invokeInput, RecordMenu, useHasRowActions } from "@/features/edit-record";
import { useAdmin, useEndpoint } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { Dialog } from "@/shared/ui/blocks";
import type { Row } from "../model/columns";
import type { GridProps } from "../model/grid";
import { RowsTable } from "./preview-table";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];

const NO_ROWS: readonly Row[] = [];
const SKELETON_ROWS = 3;

function rowsOf(answer: unknown): readonly Row[] {
  const list: unknown = isRecord(answer) && Array.isArray(answer.data) ? answer.data : answer;
  return Array.isArray(list) ? list.filter(isRecord) : NO_ROWS;
}

function nestedLists(def: ResourceDef): readonly RelationDef[] {
  if (def.operations.get) return [];
  return (def.relations ?? []).filter(
    (relation) => relation.kind === "hasMany" && relation.operationId !== undefined,
  );
}

interface NestedRowsTarget {
  readonly relation: RelationDef;
  readonly id: string;
  readonly row: Row;
  readonly parent?: Readonly<Record<string, string>>;
}

function routeId(target: NestedRowsTarget): string {
  const param = target.relation.param;
  const value: unknown = param === undefined ? undefined : get(target.row, param);
  return typeof value === "string" || typeof value === "number" ? String(value) : target.id;
}

function NestedRows({
  child,
  operationId,
  target,
}: {
  readonly child: AdminResource;
  readonly operationId: string;
  readonly target: NestedRowsTarget;
}): ReactElement {
  const columns = target.relation.columns;
  const admin = useAdmin();
  const operation = admin.config.operations.find((candidate) => candidate.id === operationId);
  const input =
    operation === undefined
      ? {}
      : invokeInput(
          operation,
          {
            kind: "record",
            id: routeId(target),
            record: target.row,
            ...(target.parent === undefined ? {} : { parent: target.parent }),
          },
          {},
        );
  const state = useEndpoint(operationId, {
    ...(input.path === undefined ? {} : { path: input.path }),
    select: rowsOf,
  });
  return (
    <RowsTable
      resource={child}
      rows={state.data ?? NO_ROWS}
      loading={state.status === "loading"}
      skeletonRows={SKELETON_ROWS}
      {...(columns === undefined ? {} : { columns })}
    />
  );
}

function NestedRowsDialog({
  target,
  onClose,
}: {
  readonly target: NestedRowsTarget;
  readonly onClose: () => void;
}): ReactElement | null {
  const admin = useAdmin();
  const { relation } = target;
  if (relation.operationId === undefined) return null;
  return (
    <Dialog
      open
      size="lg"
      title={relation.label ?? relation.name}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <NestedRows
        child={admin.resource(relation.resource)}
        operationId={relation.operationId}
        target={target}
      />
    </Dialog>
  );
}

export interface NestedActions {
  readonly acts: boolean;
  readonly grid: Pick<GridProps, "rowActions" | "cellOpen">;
  readonly dialog: ReactNode;
}

export function useNestedActions(
  child: AdminResource,
  parent: Readonly<Record<string, string>> | undefined,
): NestedActions {
  const settings = useSettings();
  const { def } = child;
  const lists = useMemo(() => nestedLists(def), [def]);
  const opened = useMemo(
    () =>
      new Set(
        Object.values(settings.fields?.[def.name] ?? {}).flatMap((display) =>
          display.opens === undefined ? [] : [display.opens],
        ),
      ),
    [settings.fields, def.name],
  );
  const [nested, setNested] = useState<NestedRowsTarget | undefined>(undefined);
  const acts = (useHasRowActions(child) || lists.length > 0) && parent !== undefined;
  const rowName = useRowName();
  const dialog =
    nested === undefined ? null : (
      <NestedRowsDialog target={nested} onClose={() => setNested(undefined)} />
    );
  return {
    acts,
    dialog,
    grid: {
      ...(parent === undefined || !lists.some((item) => opened.has(item.name))
        ? {}
        : {
            cellOpen: (row: Row, field: FieldDef) => {
              const named = settings.fields?.[def.name]?.[field.name]?.opens;
              const list = lists.find((item) => item.name === named);
              return list === undefined
                ? undefined
                : () => setNested({ relation: list, id: rowKey(def, row), row, parent });
            },
          }),
      ...(acts
        ? {
            rowActions: (row: Row, focused: boolean) => (
              <RecordMenu
                resource={child}
                id={rowKey(def, row)}
                title={rowName(def, row)}
                record={row}
                placement="row"
                variant="ghost"
                tabbable={focused}
                lists={lists.map((relation) => ({
                  label: relation.label ?? relation.name,
                  open: () =>
                    setNested({
                      relation,
                      id: rowKey(def, row),
                      row,
                      ...(parent === undefined ? {} : { parent }),
                    }),
                }))}
                {...(parent === undefined ? {} : { parent })}
              />
            ),
          }
        : {}),
    },
  };
}
