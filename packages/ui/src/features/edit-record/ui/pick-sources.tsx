import type { Id } from "@admigo/core";
import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import { useState } from "react";
import type { FormEvent, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { useNotify } from "@/shared/lib";
import { Dialog } from "@/shared/ui/blocks";
import { Button, Checkbox, Input } from "@/shared/ui/shadcn";
import {
  addPicked,
  pickInput,
  pickRows,
  pickText,
  pickValue,
  preselected,
  RecordPicker,
} from "@/entities/resource";
import type { PickSource } from "@/entities/resource";
import { FallbackImage } from "@/shared/ui/media";

type Scalar = string | number;

export interface PickSourcesProps {
  readonly sources: readonly PickSource[];
  readonly value: unknown;
  readonly onChange: (value: unknown) => void;
}

function useLoad(source: PickSource) {
  const admin = useAdmin();
  return useMutation({
    mutationFn: async (term: Scalar) => {
      const operation = admin.config.operations.find(({ id }) => id === source.operationId);
      if (operation === undefined) return [];
      const body = await admin.invoke(source.operationId, pickInput(source, operation, term));
      return pickRows(body, source.path);
    },
  });
}

function Option({
  source,
  row,
  render,
}: {
  readonly source: PickSource;
  readonly row: unknown;
  readonly render: ((row: unknown) => ReactNode) | undefined;
}): ReactNode {
  if (render !== undefined) return render(row);
  const image = pickText(row, source.imageField);
  const description = pickText(row, source.descriptionField);
  return (
    <span className="flex min-w-0 items-center gap-2">
      {image === "" ? null : (
        <FallbackImage src={image} alt="" className="size-8 shrink-0 rounded-sm object-cover" />
      )}
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm text-text-strong">
          {pickText(row, source.labelField) || String(pickValue(source, row))}
        </span>
        {description === "" ? null : (
          <span className="truncate text-xs text-text-secondary">{description}</span>
        )}
      </span>
    </span>
  );
}

function Choices({
  source,
  rows,
  picked,
  onPicked,
}: {
  readonly source: PickSource;
  readonly rows: readonly unknown[];
  readonly picked: readonly unknown[];
  readonly onPicked: (picked: readonly unknown[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { picks } = useSettings();
  const render = picks?.[source.operationId]?.option;
  const values = rows.map((row) => pickValue(source, row));
  return (
    <div data-slot="pick-choices" className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-xs text-text-secondary tabular-nums">
          {t(($) => $.form.pick.found, { count: rows.length, selected: picked.length })}
        </span>
        <Button variant="ghost" size="sm" onClick={() => onPicked(values)}>
          {t(($) => $.form.pick.selectAll)}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onPicked([])}>
          {t(($) => $.form.pick.clear)}
        </Button>
      </div>
      <ul className="flex flex-col divide-y divide-border-subtle rounded-md border border-border-subtle">
        {rows.map((row, index) => {
          const value = values[index];
          const checked = picked.includes(value);
          return (
            <li key={String(value)}>
              <label
                data-slot="pick-choice"
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 px-2.5 py-2 transition-colors duration-instant hover:bg-fill-subtle",
                  checked && "bg-fill-subtle",
                )}
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={(next) =>
                    onPicked(
                      next === true
                        ? [...picked, value]
                        : picked.filter((candidate) => candidate !== value),
                    )
                  }
                />
                <Option source={source} row={row} render={render} />
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PickDialog({
  source,
  value,
  onChange,
}: {
  readonly source: PickSource;
  readonly value: unknown;
  readonly onChange: (value: unknown) => void;
}): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const notify = useNotify();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState<readonly unknown[] | undefined>(undefined);
  const [picked, setPicked] = useState<readonly unknown[]>([]);
  const load = useLoad(source);
  const choosing = source.labelField !== undefined;
  const target = admin.findResource(source.from?.resource);
  const add = (values: readonly unknown[]) => {
    const before = Array.isArray(value) ? value.length : 0;
    const next = addPicked(source, value, values);
    onChange(next);
    notify.success(($) => $.form.pick.added, { count: next.length - before });
    setOpen(false);
  };
  const run = (input: Scalar) => {
    load.mutate(input, {
      onSuccess: (found) => {
        if (!choosing) {
          add(found.map((row) => pickValue(source, row)));
          return;
        }
        setRows(found);
        setPicked(preselected(source, found));
      },
    });
  };
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (term.trim() !== "") run(term.trim());
  };
  return (
    <Dialog
      title={source.label}
      trigger={
        <Button variant="outline" size="sm" data-slot="pick-source">
          {source.label}
        </Button>
      }
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) return;
        setRows(undefined);
        setPicked([]);
        setTerm("");
        load.reset();
      }}
      footer={
        choosing && rows !== undefined && rows.length > 0 ? (
          <Button size="sm" disabled={picked.length === 0} onClick={() => add(picked)}>
            {t(($) => $.form.pick.add, { count: picked.length })}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        {source.search === undefined ? (
          target === undefined ? null : (
            <RecordPicker
              id={`pick-${source.operationId}`}
              target={target}
              value={undefined}
              invalid={false}
              describedBy={undefined}
              compact
              onChange={(id: Id | null) => {
                if (id !== null) run(id);
              }}
              onBlur={() => undefined}
            />
          )
        ) : (
          <form className="flex gap-2" onSubmit={search}>
            <Input
              aria-label={t(($) => $.form.pick.term)}
              value={term}
              autoFocus
              onChange={(event) => setTerm(event.target.value)}
            />
            <Button type="submit" variant="outline" size="sm" disabled={load.isPending}>
              <HugeiconsIcon icon={Search01Icon} strokeWidth={1.5} />
              {t(($) => $.form.pick.search)}
            </Button>
          </form>
        )}
        {load.isError ? (
          <p role="alert" className="text-sm text-destructive-foreground">
            {t(($) => $.form.pick.failed)}
          </p>
        ) : null}
        {rows === undefined ? null : rows.length === 0 ? (
          <p className="text-sm text-text-secondary">{t(($) => $.form.pick.empty)}</p>
        ) : (
          <Choices source={source} rows={rows} picked={picked} onPicked={setPicked} />
        )}
      </div>
    </Dialog>
  );
}

export function PickSources({ sources, value, onChange }: PickSourcesProps): ReactElement {
  return (
    <div data-slot="pick-sources" className="flex flex-wrap gap-1.5">
      {sources.map((source) => (
        <PickDialog
          key={`${source.operationId}:${source.label}`}
          source={source}
          value={value}
          onChange={onChange}
        />
      ))}
    </div>
  );
}
