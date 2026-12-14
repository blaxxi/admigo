import { rowKey } from "@/entities/resource";
import type { AdminResource } from "@admigo/core";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { sameValue, useInlineSave } from "@/features/edit-record";
import type { InlineTarget } from "@/features/edit-record";
import { useLabel } from "@/shared/i18n";
import type { ColumnSpec, Row } from "./columns";

export interface EditingCell {
  readonly rowId: string;
  readonly columnId: string;
  readonly initialText?: string;
}

export interface CellState {
  readonly saving: boolean;
  readonly error: string | undefined;
}

export interface CellEditing {
  readonly target: (column: ColumnSpec) => InlineTarget | undefined;
  readonly editing: EditingCell | undefined;
  readonly issue: string | undefined;
  readonly announcement: string;
  readonly start: (rowId: string, columnId: string, initialText?: string) => void;
  readonly stop: () => void;
  readonly commit: (row: Row, column: ColumnSpec, value: unknown) => Promise<boolean>;
  readonly shown: (row: Row) => Row;
  readonly state: (rowId: string, columnId: string) => CellState;
}

const IDLE: CellState = { saving: false, error: undefined };

function cellKey(rowId: string, columnId: string): string {
  return `${rowId}\u0000${columnId}`;
}

function without<T>(map: ReadonlyMap<string, T>, key: string): ReadonlyMap<string, T> {
  if (!map.has(key)) return map;
  const next = new Map(map);
  next.delete(key);
  return next;
}

export function useCellEditing(resource: AdminResource): CellEditing {
  const { t } = useTranslation();
  const label = useLabel();
  const { def } = resource;
  const inline = useInlineSave(resource);
  const { pending, shown } = inline;
  const [editing, setEditing] = useState<EditingCell | undefined>(undefined);
  const [issue, setIssue] = useState<string | undefined>(undefined);
  const [errors, setErrors] = useState<ReadonlyMap<string, string>>(new Map());
  const [announcement, setAnnouncement] = useState("");
  const inlineTarget = inline.target;
  const target = useCallback(
    (column: ColumnSpec) => {
      if (column.locale === undefined) {
        return column.id === column.field.name ? inlineTarget(column.field) : undefined;
      }
      const whole = inlineTarget(column.field);
      return whole === undefined ? undefined : { ...whole, locale: column.locale };
    },
    [inlineTarget],
  );

  const start = useCallback((rowId: string, columnId: string, initialText?: string) => {
    setIssue(undefined);
    setErrors((current) => without(current, cellKey(rowId, columnId)));
    setEditing(initialText === undefined ? { rowId, columnId } : { rowId, columnId, initialText });
  }, []);

  const stop = useCallback(() => {
    setIssue(undefined);
    setEditing(undefined);
  }, []);

  const commit = useCallback(
    async (row: Row, column: ColumnSpec, value: unknown): Promise<boolean> => {
      const goal = target(column);
      if (goal === undefined) return true;
      if (sameValue(goal.read(shown(row)), value)) {
        stop();
        return true;
      }
      const problem = await inline.check({ target: goal, value });
      if (problem !== undefined) {
        setIssue(problem);
        return false;
      }
      const key = cellKey(rowKey(def, row), column.id);
      const name = label.field(def, goal.field);
      stop();
      setAnnouncement(t(($) => $.inlineEdit.saving, { field: name }));
      const outcome = await inline.save(row, [{ target: goal, value }], key);
      setErrors((current) => without(current, key));
      if (outcome.ok) {
        setAnnouncement(t(($) => $.inlineEdit.saved, { field: name }));
        return true;
      }
      const message =
        outcome.message === undefined
          ? t(($) => $.inlineEdit.failed, { field: name })
          : t(($) => $.inlineEdit.failedWith, { field: name, message: outcome.message });
      setErrors((current) => new Map(current).set(key, message));
      setAnnouncement(message);
      return true;
    },
    [def, inline, label, shown, stop, t, target],
  );

  const state = useCallback(
    (rowId: string, columnId: string): CellState => {
      const key = cellKey(rowId, columnId);
      const busy = pending.some((edit) => edit.cell === key);
      const error = errors.get(key);
      return busy || error !== undefined ? { saving: busy, error } : IDLE;
    },
    [errors, pending],
  );

  return { target, editing, issue, announcement, start, stop, commit, shown, state };
}
