import type { AdminResource, FieldDef } from "@admigo/core";
import { Alert02Icon, Copy01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { get } from "es-toolkit/compat";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useAdmin } from "@/shared/api";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/shadcn";
import { RecordOptions } from "@/entities/resource";

type Row = Readonly<Record<string, unknown>>;

export interface FieldAssistProps {
  readonly field: FieldDef;
  readonly record: Row | undefined;
  readonly value: unknown;
  readonly onChange: (value: unknown) => void;
  readonly onFill: (values: Row) => void;
}

function shown(value: unknown): string | undefined {
  if (typeof value === "string") return value === "" ? undefined : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return undefined;
}

function texts(value: unknown): readonly string[] {
  if (typeof value === "string") return value === "" ? [] : [value];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function CopyFrom({
  target,
  fields,
  onFill,
}: {
  readonly target: AdminResource;
  readonly fields: Readonly<Record<string, string>>;
  readonly onFill: (values: Row) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button type="button" variant="ghost" size="sm" className="text-xs" />}
      >
        <HugeiconsIcon icon={Copy01Icon} strokeWidth={1.5} className="size-3.5" />
        {t(($) => $.form.copyFrom)}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-0 overflow-hidden p-0">
        <RecordOptions
          target={target}
          selected={[]}
          label={t(($) => $.form.copyFrom)}
          onPick={(_id, row) => {
            onFill(
              Object.fromEntries(
                Object.entries(fields).map(([into, from]) => [into, get(row, from) ?? null]),
              ),
            );
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export function FieldAssist({
  field,
  record,
  value,
  onChange,
  onFill,
}: FieldAssistProps): ReactElement | null {
  const { t } = useTranslation();
  const admin = useAdmin();
  const row = record ?? {};
  const suggestion = field.suggestFrom === undefined ? undefined : get(row, field.suggestFrom);
  const suggested = shown(suggestion);
  const fallback = field.defaultFrom === undefined ? undefined : shown(get(row, field.defaultFrom));
  const overridden =
    field.overriddenFrom === undefined
      ? value !== null && value !== undefined && shown(value) !== fallback
      : get(row, field.overriddenFrom) === true && value !== null;
  const warnings = field.warningsFrom === undefined ? [] : texts(get(row, field.warningsFrom));
  const source = field.fillFrom;
  const target = admin.findResource(source?.resource);
  const offersSuggestion = suggested !== undefined && suggested !== shown(value);
  const offersDefault = fallback !== undefined && overridden;
  if (!offersSuggestion && !offersDefault && warnings.length === 0 && target === undefined)
    return null;
  return (
    <div data-slot="field-assist" className="flex flex-col gap-1 text-xs text-text-secondary">
      {offersSuggestion ? (
        <p className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{t(($) => $.form.suggested, { value: suggested })}</span>
          <Button
            type="button"
            variant="link"
            size="xs"
            className="h-auto px-0"
            onClick={() => onChange(suggestion)}
          >
            {t(($) => $.form.useSuggestion)}
          </Button>
        </p>
      ) : null}
      {offersDefault ? (
        <p className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{t(($) => $.form.defaultValue, { value: fallback })}</span>
          <Button
            type="button"
            variant="link"
            size="xs"
            className="h-auto px-0"
            onClick={() => onChange(null)}
          >
            {t(($) => $.form.resetDefault)}
          </Button>
        </p>
      ) : null}
      {warnings.length === 0 ? null : (
        <ul className="flex flex-col gap-0.5 text-warning-foreground">
          {warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-1">
              <HugeiconsIcon
                icon={Alert02Icon}
                strokeWidth={1.5}
                aria-hidden
                className="mt-px size-3.5 shrink-0"
              />
              {warning}
            </li>
          ))}
        </ul>
      )}
      {target === undefined || source === undefined ? null : (
        <div>
          <CopyFrom target={target} fields={source.fields} onFill={onFill} />
        </div>
      )}
    </div>
  );
}
