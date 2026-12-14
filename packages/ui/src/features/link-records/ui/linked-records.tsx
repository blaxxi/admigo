import type { AdminResource, FieldDef, Id } from "@admigo/core";
import { Add01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { lowerFirst } from "es-toolkit/string";
import { useMemo } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  RecordOptions,
  LinkChip,
  linkedRefs,
  linkedTarget,
  linkOperations,
  useLinkMark,
  useRecordFace,
} from "@/entities/resource";
import type { LinkedRef } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useLabel } from "@/shared/i18n";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/shadcn";
import { useLinks } from "../model/use-links";

export interface LinkedRecordsProps {
  readonly resource: AdminResource;
  readonly recordId: Id;
  readonly field: FieldDef;
  readonly value: unknown;
}

function LinkPicker({
  target,
  refs,
  label,
  action,
  onToggle,
}: {
  readonly target: AdminResource;
  readonly refs: readonly LinkedRef[];
  readonly label: string;
  readonly action: string;
  readonly onToggle: (ref: LinkedRef, linked: boolean) => void;
}): ReactElement {
  const recordFace = useRecordFace();
  const picked = (id: Id, row: Readonly<Record<string, unknown>>): LinkedRef => ({
    id,
    title: recordFace(target.def, row).title ?? `#${String(id)}`,
    record: row,
  });
  return (
    <Popover>
      <PopoverTrigger
        render={<Button type="button" variant="ghost" size="sm" className="text-text-secondary" />}
      >
        <HugeiconsIcon icon={Add01Icon} strokeWidth={1.5} />
        {action}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <RecordOptions
          target={target}
          selected={refs.map((ref) => String(ref.id))}
          label={label}
          multiple
          onPick={(id, row) => {
            const known = refs.find((ref) => String(ref.id) === String(id));
            onToggle(known ?? picked(id, row), known !== undefined);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export function LinkedRecords({
  resource,
  recordId,
  field,
  value,
}: LinkedRecordsProps): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const { def } = resource;
  const refs = useMemo(() => linkedRefs(value), [value]);
  const target = linkedTarget(admin, def, field);
  const operations = useMemo(() => linkOperations(admin, def, field.name), [admin, def, field]);
  const fieldLabel = label.field(def, field);
  const links = useLinks(resource, recordId, refs, operations, fieldLabel);
  const mark = useLinkMark(def, field);
  const item =
    (target === undefined ? undefined : label.resourceOneInline(target.def)) ??
    lowerFirst(field.items?.label ?? fieldLabel);
  return (
    <div
      role="group"
      aria-label={fieldLabel}
      data-slot="linked-records"
      className="flex flex-wrap items-center gap-1"
    >
      {refs.length === 0 ? (
        <span className="text-sm text-text-secondary">{t(($) => $.links.empty)}</span>
      ) : null}
      {refs.map((ref) => (
        <span
          key={ref.id}
          data-busy={links.busy.has(String(ref.id)) || undefined}
          className="flex min-w-0 items-center transition-opacity duration-fast data-busy:opacity-50"
        >
          <LinkChip
            mark={mark(ref)}
            title={ref.title}
            action={
              links.editable ? (
                <button
                  type="button"
                  aria-label={t(($) => $.links.remove, { title: ref.title })}
                  onClick={() => links.toggle(ref, true)}
                  className="relative -me-0.5 grid size-4 shrink-0 cursor-pointer place-items-center rounded-xs text-icon transition-colors duration-instant before:absolute before:-inset-1 before:content-[''] hover:bg-fill hover:text-text-strong focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-3.5"
                >
                  <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.75} />
                </button>
              ) : undefined
            }
          />
        </span>
      ))}
      {links.editable && target !== undefined ? (
        <LinkPicker
          target={target}
          refs={refs}
          label={t(($) => $.links.choose, { field: fieldLabel })}
          action={t(($) => $.links.add, { item })}
          onToggle={links.toggle}
        />
      ) : null}
    </div>
  );
}
