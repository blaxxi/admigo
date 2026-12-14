import type { FieldDef, ResourceDef } from "@admigo/core";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useSettings } from "@/shared/config";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import { cellKind } from "../model/cell-kind";
import type { CellKind } from "../model/cell-kind";
import { Cell } from "./cells";
import { FieldIcon } from "./field-icon";
import { isPhone } from "../model/presentation";

const SELF_EVIDENT: ReadonlySet<CellKind> = new Set([
  "status",
  "tag",
  "relation",
  "chips",
  "color",
  "boolean",
]);

const CONTACT: ReadonlySet<CellKind> = new Set(["email", "phone", "url"]);

export interface FieldChipProps {
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Readonly<Record<string, unknown>>;
  readonly label: string;
  readonly value?: unknown;
  readonly className?: string;
}

export function FieldChip({
  def,
  field,
  record,
  label,
  value,
  className,
}: FieldChipProps): ReactElement {
  const { statuses } = useSettings();
  const kind = cellKind(def, field, statuses);
  const contact = CONTACT.has(kind) || isPhone(field);
  const named = !SELF_EVIDENT.has(kind) && !contact;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            data-slot="field-chip"
            className={cn(
              "inline-flex h-6 max-w-full min-w-0 items-center gap-1 text-sm text-text [&>*]:min-w-0",
              className,
            )}
          />
        }
      >
        {named ? (
          <span className="shrink-0 text-text-secondary">{label}</span>
        ) : (
          <>
            {contact ? <FieldIcon field={field} /> : null}
            <span className="sr-only">{label}</span>
          </>
        )}
        <span className="flex min-w-0 items-center truncate">
          <Cell
            def={def}
            field={field}
            record={record}
            {...(value === undefined ? {} : { value })}
          />
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
