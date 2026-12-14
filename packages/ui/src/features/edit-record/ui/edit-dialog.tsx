import { isRecord } from "@admigo/core/primitives";
import type { AdminResource } from "@admigo/core";
import type { ReactElement } from "react";
import {
  useEditCopy,
  useRecord,
  useIdName,
  useRecordName,
  useRecordParam,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { Dialog } from "@/shared/ui/blocks";
import { ResourceForm } from "./resource-form";

function EditDialog({
  resource,
  id,
  onClose,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly onClose: () => void;
}): ReactElement {
  const { def } = resource;
  const { record } = useRecord(resource, id);
  const row = isRecord(record) ? record : {};
  const idName = useIdName();
  const name = useRecordName(def, isRecord(record) ? record : undefined) ?? idName(def, id);
  const copy = useEditCopy(def)(row);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={copy.title(name)}
      {...(copy.description === undefined ? {} : { description: copy.description })}
    >
      <ResourceForm resource={def.name} id={id} onSaved={onClose} onCancel={onClose} />
    </Dialog>
  );
}

export function EditDialogHost(): ReactElement | null {
  const admin = useAdmin();
  const { record: edited, close } = useRecordParam("edit");
  const resource = admin.findResource(edited?.resource);
  if (edited === undefined || resource === undefined) return null;
  return <EditDialog resource={resource} id={edited.id} onClose={close} />;
}
