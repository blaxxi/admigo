import { isId } from "@admigo/core/primitives";
import type { AdminResource, Id } from "@admigo/core";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { RelationValue, relationKey, useRelatedRecord, RecordPicker } from "@/entities/resource";
import { Button } from "@/shared/ui/shadcn";
import type { FieldInputProps } from "./field-input";

export function idsOf(value: unknown): readonly Id[] {
  return Array.isArray(value) ? value.filter(isId) : [];
}

function PickedChip({
  target,
  id,
  valueKey,
  onRemove,
}: {
  readonly target: AdminResource;
  readonly id: Id;
  readonly valueKey: string | undefined;
  readonly onRemove: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const related = useRelatedRecord(target, id, true, valueKey);
  return (
    <span data-slot="picked-record" className="flex max-w-full min-w-0 items-center gap-0.5">
      {related.record === undefined ? (
        <span className="truncate text-sm text-text-secondary">#{String(id)}</span>
      ) : (
        <RelationValue resource={target} record={related.record} tight />
      )}
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t(($) => $.form.removeItem, { item: String(id) })}
        onClick={onRemove}
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
      </Button>
    </span>
  );
}

export function RelationListInput({
  target,
  props,
}: {
  readonly target: AdminResource;
  readonly props: FieldInputProps;
}): ReactElement {
  const ids = idsOf(props.value);
  const valueKey = relationKey(props.field, target.def);
  return (
    <div data-slot="relation-list" className="flex flex-col gap-1.5">
      {ids.length === 0 ? null : (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {ids.map((id) => (
            <PickedChip
              key={String(id)}
              target={target}
              id={id}
              valueKey={valueKey}
              onRemove={() => props.onChange(ids.filter((own) => own !== id))}
            />
          ))}
        </div>
      )}
      <RecordPicker
        id={props.id}
        target={target}
        value={undefined}
        invalid={props.invalid}
        describedBy={props.describedBy}
        compact={props.compact}
        valueKey={valueKey}
        onChange={(picked) => {
          if (picked !== null && !ids.includes(picked)) props.onChange([...ids, picked]);
        }}
        onBlur={props.onBlur}
      />
    </div>
  );
}
