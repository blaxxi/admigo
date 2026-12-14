import type { AdminResource, FieldDef } from "@admigo/core";
import { useCallback } from "react";
import { sameValue, useInlineSave } from "@/features/edit-record";
import { rowKey } from "@/entities/resource";
import { useLabel } from "@/shared/i18n";
import { useNotify } from "@/shared/lib";
import type { Row } from "./use-view";

export interface QuickEdit {
  readonly editable: (field: FieldDef | undefined) => boolean;
  readonly shown: (row: Row) => Row;
  readonly busy: (row: Row) => boolean;
  readonly edit: (row: Row, field: FieldDef, value: unknown) => Promise<boolean>;
  readonly patch: (row: Row, values: Row) => Promise<boolean>;
}

export function useQuickEdit(resource: AdminResource): QuickEdit {
  const { def } = resource;
  const inline = useInlineSave(resource);
  const label = useLabel();
  const notify = useNotify();
  const { pending, shown } = inline;

  const editable = useCallback(
    (field: FieldDef | undefined) => field !== undefined && inline.target(field) !== undefined,
    [inline],
  );

  const busy = useCallback(
    (row: Row) => pending.some((edit) => rowKey(def, edit.row) === rowKey(def, row)),
    [def, pending],
  );

  const patch = useCallback(
    async (row: Row, values: Row): Promise<boolean> => {
      const edits = Object.entries(values).flatMap(([name, value]) => {
        const field = def.fields.find((candidate) => candidate.name === name);
        const target = field === undefined ? undefined : inline.target(field);
        return target === undefined || sameValue(target.read(row), value)
          ? []
          : [{ target, value }];
      });
      if (edits.length === 0) return true;
      const failed = (message: string | undefined, edited: FieldDef) => {
        const field = label.field(def, edited);
        if (message === undefined) notify.error(($) => $.views.saveFailed, { field });
        else notify.error(($) => $.views.saveFailedWith, { field, message });
        return false;
      };
      for (const edit of edits) {
        const problem = await inline.check(edit);
        if (problem !== undefined) return failed(problem, edit.target.field);
      }
      const outcome = await inline.save(row, edits);
      return outcome.ok || failed(outcome.message, outcome.field);
    },
    [def, inline, label, notify],
  );

  const edit = useCallback(
    (row: Row, field: FieldDef, value: unknown) => patch(row, { [field.name]: value }),
    [patch],
  );

  return { editable, shown, busy, edit, patch };
}
