import type { AdminResource } from "@admigo/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useEditCopy, useRecordNames } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { rowUpdate } from "../model/placement";
import { useActionLauncher } from "./action-launcher";

type Row = Readonly<Record<string, unknown>>;
type Parent = Readonly<Record<string, string>>;

export interface EditInPlace {
  readonly edit: ((id: string, record: Row, parent?: Parent) => void) | undefined;
  readonly dialog: ReactNode;
}

const NO_ROWS: readonly Row[] = [];

export function useEditInPlace(resource: AdminResource): EditInPlace {
  const { t } = useTranslation();
  const admin = useAdmin();
  const launcher = useActionLauncher(resource);
  const editCopy = useEditCopy(resource.def);
  const name = useRecordNames(resource.def, NO_ROWS);
  const operation = rowUpdate(admin, resource);
  if (operation === undefined) return { edit: undefined, dialog: launcher.dialog };
  return {
    edit: (id, record, parent) => {
      const copy = editCopy(record);
      launcher.launch(
        {
          action: {
            operationId: operation.id,
            label: t(($) => $.record.edit),
            placement: ["row"],
            destructive: false,
          },
          worded: {
            title: copy.title(name(record)),
            submit: copy.submit,
            ...(copy.description === undefined ? {} : { body: copy.description }),
          },
          operation,
          needsForm: true,
          disabled: false,
        },
        { kind: "record", id, record, ...(parent === undefined ? {} : { parent }) },
      );
    },
    dialog: launcher.dialog,
  };
}
