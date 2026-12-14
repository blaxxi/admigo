import type { AdminResource, FieldDef, Id, Query } from "@admigo/core";
import { UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { RelationValue } from "./cells/record-cells";
import { FIELD_SURFACE } from "@/shared/ui/data";
import { Popover, PopoverContent, PopoverTrigger, Skeleton } from "@/shared/ui/shadcn";
import { useQueryClient } from "@tanstack/react-query";
import { lookupQuery } from "../model/record-queries";
import { useRelatedRecord } from "../model/use-relation";
import { RecordOptions, useNesting } from "./record-options";
import { useAdmin } from "@/shared/api";
import type { PickerExclude, PickerSelectable } from "./record-options";

export type { PickerSelectable } from "./record-options";

export interface RecordPickerProps {
  readonly id: string;
  readonly target: AdminResource;
  readonly value: Id | null | undefined;
  readonly invalid: boolean;
  readonly describedBy: string | undefined;
  readonly compact: boolean;
  readonly defaultOpen?: boolean;
  readonly selectable?: PickerSelectable;
  readonly filters?: Query["filters"];
  readonly createLabel?: string;
  readonly exclude?: PickerExclude | undefined;
  readonly picker?: FieldDef["picker"] | undefined;
  readonly valueKey?: string | undefined;
  readonly placeholder?: string | undefined;
  readonly onChange: (value: Id | null) => void;
  readonly onBlur: () => void;
  readonly onCreate?: (term: string) => void;
}

export function RecordPicker({
  id,
  target,
  value,
  invalid,
  describedBy,
  compact,
  defaultOpen = false,
  selectable = "any",
  filters,
  createLabel,
  exclude,
  picker,
  valueKey,
  placeholder,
  onChange,
  onBlur,
  onCreate,
}: RecordPickerProps): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);
  const chosen = value === null || value === undefined ? undefined : String(value);
  const admin = useAdmin();
  const client = useQueryClient();
  const nesting = useNesting(target);
  const shown =
    nesting === undefined
      ? target
      : (admin.resources.find((resource) => resource.def === nesting.def) ?? target);
  const related = useRelatedRecord(shown, value ?? "", chosen !== undefined, valueKey);
  const selected = chosen === undefined ? undefined : related.record;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onBlur();
      }}
    >
      <PopoverTrigger
        id={id}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        data-slot="record-picker"
        className={cn(
          FIELD_SURFACE,
          "flex w-full min-w-0 items-center gap-1.5 px-1.5 text-start outline-none",
          compact ? "h-(--control-h)" : "h-(--field-h)",
        )}
      >
        {selected === undefined && chosen !== undefined && related.loading ? (
          <Skeleton className="ms-0.5 h-3 w-24 rounded-xs" />
        ) : selected === undefined ? (
          <span className="truncate ps-0.5 text-text-tertiary">
            {placeholder ?? t(($) => $.form.choose)}
          </span>
        ) : (
          <RelationValue resource={shown} record={selected} tight={false} />
        )}
        <HugeiconsIcon
          icon={UnfoldMoreIcon}
          strokeWidth={1.5}
          className="ms-auto size-3.5 shrink-0 text-icon"
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-max max-w-[max(26.25rem,min(var(--anchor-width,0px),30rem))] min-w-[clamp(17.5rem,var(--anchor-width,0px),30rem)] gap-0 overflow-hidden p-0"
      >
        <RecordOptions
          target={target}
          selected={chosen === undefined ? [] : [chosen]}
          label={t(($) => $.form.options)}
          selectable={selectable}
          filters={filters}
          createLabel={createLabel}
          exclude={exclude}
          picker={picker}
          valueKey={valueKey}
          onPick={(picked, row) => {
            if (shown === target)
              client.setQueryData(lookupQuery(target, picked, valueKey).queryKey, row);
            onChange(picked);
            setOpen(false);
          }}
          onCreate={
            onCreate === undefined
              ? undefined
              : (term) => {
                  setOpen(false);
                  onCreate(term);
                }
          }
        />
      </PopoverContent>
    </Popover>
  );
}
