import type { AdminResource } from "@admigo/core";
import { useState } from "react";
import type { ReactElement } from "react";
import {
  recordId,
  relationKey,
  relationResource,
  titleField,
  usePermissions,
  useCreateCopy,
  RecordPicker,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { RelationListInput } from "./relation-list-input";
import { QuickCreate } from "./quick-create";
import type { PickerExclude } from "@/entities/resource";
import { ListInput } from "./list-input";
import type { FieldInputProps } from "./field-input";
import { placeholderOf } from "../model/input-values";
import { TextInput } from "./text-input";

function excluded(props: FieldInputProps): PickerExclude | undefined {
  const relation = props.field.relation;
  if (relation === undefined || !("resource" in relation) || relation.exclude === undefined)
    return undefined;
  if (props.recordId === undefined || relation.resource !== props.resource) return undefined;
  return { id: String(props.recordId), descendants: relation.exclude === "self-and-descendants" };
}

function RelationPicker({
  target,
  props,
}: {
  readonly target: AdminResource;
  readonly props: FieldInputProps;
}): ReactElement {
  const labels = useCreateCopy(target.def);
  const [creating, setCreating] = useState<Readonly<Record<string, unknown>> | undefined>(
    undefined,
  );
  const title = titleField(target.def)?.name;
  const value = props.value;
  const canCreate = usePermissions(target).create.allowed && props.field.picker?.create !== false;
  const key = relationKey(props.field, target.def);
  return (
    <>
      <RecordPicker
        id={props.id}
        target={target}
        value={typeof value === "string" || typeof value === "number" ? value : null}
        invalid={props.invalid}
        describedBy={props.describedBy}
        compact={props.compact}
        defaultOpen={props.inline === true}
        filters={props.filters}
        createLabel={canCreate ? labels.createNew : undefined}
        exclude={excluded(props)}
        picker={props.field.picker}
        valueKey={key}
        placeholder={placeholderOf(props.field, undefined)}
        onChange={props.onChange}
        onBlur={props.onBlur}
        onCreate={
          canCreate
            ? (term) => setCreating(term === "" || title === undefined ? {} : { [title]: term })
            : undefined
        }
      />
      {canCreate ? (
        <QuickCreate
          resource={target}
          open={creating !== undefined}
          initial={creating}
          onOpenChange={(open) => {
            if (!open) setCreating(undefined);
          }}
          onCreated={(record) => {
            const keyed = key === undefined ? undefined : record[key];
            const id =
              typeof keyed === "string" || typeof keyed === "number"
                ? keyed
                : recordId(target.def, record);
            if (id !== undefined) props.onChange(id);
          }}
        />
      ) : null}
    </>
  );
}

export function IdOrValueList(props: FieldInputProps): ReactElement {
  const admin = useAdmin();
  const item = props.field.items;
  const relation = item?.relation;
  const byId =
    relation !== undefined &&
    "resource" in relation &&
    (relation.embedding === undefined || relation.embedding === "id");
  const name = item === undefined || !byId ? undefined : relationResource(item);
  const target = admin.findResource(name);
  if (target === undefined) return <ListInput {...props} />;
  return <RelationListInput target={target} props={props} />;
}

export function RelationInput(props: FieldInputProps): ReactElement {
  const admin = useAdmin();
  const target = admin.findResource(relationResource(props.field));
  if (target === undefined) return <TextInput {...props} />;
  return <RelationPicker target={target} props={props} />;
}
