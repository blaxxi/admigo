import type { FieldDef, ResourceDef } from "@admigo/core";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { InlineEditor } from "@/features/edit-record";
import { useLabel } from "@/shared/i18n";
import type { QuickEdit } from "../model/use-quick-edit";
import type { Row } from "../model/use-view";

export interface QuickFieldProps {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly row: Row;
  readonly edit: QuickEdit;
  readonly children: ReactNode;
  readonly className?: string;
}

export function QuickField({
  def,
  field,
  row,
  edit,
  children,
  className,
}: QuickFieldProps): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const [editing, setEditing] = useState(false);
  if (!edit.editable(field)) {
    return <span className={cn("flex min-w-0 items-center", className)}>{children}</span>;
  }
  return (
    <span
      data-slot="quick-field"
      className={cn("relative flex min-w-0 items-center [--row-h:28px]", className)}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setEditing(true);
        }}
        onKeyDown={(event) => event.stopPropagation()}
        className="-mx-1 flex min-h-7 min-w-0 cursor-pointer items-center rounded-sm px-1 outline-none transition-colors duration-fast hover:bg-fill-subtle focus-visible:focus-ring"
      >
        <span className="sr-only">
          {t(($) => $.views.change, { field: label.field(def, field) })}
        </span>
        <span className="flex min-w-0 items-center truncate">{children}</span>
      </button>
      {editing ? (
        <InlineEditor
          def={def}
          field={field}
          value={row[field.name]}
          onCommit={async (value) => {
            setEditing(false);
            await edit.edit(row, field, value);
            return true;
          }}
          onCancel={() => setEditing(false)}
          onTab={async (_back, value) => {
            setEditing(false);
            await edit.edit(row, field, value);
            return true;
          }}
        />
      ) : null}
    </span>
  );
}
