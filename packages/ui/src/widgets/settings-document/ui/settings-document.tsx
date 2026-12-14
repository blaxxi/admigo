import { isEmptyValue, isRecord } from "@admigo/core/primitives";
import { listText } from "@/shared/lib";
import type { OperationDef } from "@admigo/core";
import { cn } from "cn";
import { get } from "es-toolkit/compat";
import { useId, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { FieldRow, ActionButton, OperationForm } from "@/features/edit-record";
import { FormRow } from "@/shared/ui/blocks";
import { useAdmin, useEndpoint } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import { Button, Skeleton } from "@/shared/ui/shadcn";
import { ErrorState } from "@/shared/ui/states";

type Row = Readonly<Record<string, unknown>>;
type OperationParam = OperationDef["params"][number];

export interface SettingsDocumentProps {
  readonly document: string;
  readonly keys?: Row;
  readonly poll?: number | false;
  readonly className?: string;
}

interface Snapshot {
  readonly at: number;
  readonly values: Row;
}

function firstKeys(params: readonly OperationParam[], given: Row | undefined): Row {
  return Object.fromEntries(
    params.flatMap((param) => {
      const value = given?.[param.name] ?? param.field.default;
      return isEmptyValue(value) ? [] : [[param.name, value]];
    }),
  );
}

function KeyBar({
  params,
  keys,
  locked,
  onChange,
}: {
  readonly params: readonly OperationParam[];
  readonly keys: Row;
  readonly locked: boolean;
  readonly onChange: (name: string, value: unknown) => void;
}): ReactElement {
  const base = useId();
  return (
    <fieldset disabled={locked} data-slot="document-keys" className="min-w-0 disabled:opacity-60">
      <FormRow>
        {params.map((param) => (
          <FieldRow
            key={param.name}
            id={`${base}-${param.name}`}
            field={param.field}
            label={param.field.label}
            value={keys[param.name] ?? null}
            error={undefined}
            invalid={false}
            compact
            className="min-w-40"
            enumLabel={(value) => param.field.enumLabels?.[String(value)] ?? String(value)}
            onChange={(value) => onChange(param.name, value)}
            onBlur={() => undefined}
          />
        ))}
      </FormRow>
    </fieldset>
  );
}

function Facts({ values }: { readonly values: Row }): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const text = (value: unknown): string => {
    if (typeof value === "boolean")
      return value ? t(($) => $.documents.yes) : t(($) => $.documents.no);
    if (typeof value === "number") return format.number(value);
    if (typeof value === "string") return value;
    return value === null || value === undefined ? "—" : JSON.stringify(value);
  };
  return (
    <dl
      data-slot="document-facts"
      className="grid max-w-180 grid-cols-[minmax(8rem,auto)_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm"
    >
      {Object.entries(values).map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-text-secondary">{name.replaceAll("_", " ")}</dt>
          <dd className="min-w-0 wrap-break-word text-text-strong">{text(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Loading(): ReactElement {
  return (
    <div aria-busy className="flex max-w-120 flex-col gap-3">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-8 w-full" />
    </div>
  );
}

export function SettingsDocument({
  document: name,
  keys: given,
  poll,
  className,
}: SettingsDocumentProps): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const settings = useSettings();
  const format = useFormat();
  const document = admin.config.documents.find((candidate) => candidate.name === name);
  if (document === undefined) throw new Error(`No settings document named "${name}".`);
  const read = admin.config.operations.find((operation) => operation.id === document.read);
  const params = (read?.params ?? []).filter((param) => param.in === "query" && param.required);
  const [keys, setKeys] = useState<Row>(() => firstKeys(params, given));
  const [dirty, setDirty] = useState(false);
  const [round, setRound] = useState(0);
  const ready = params.every((param) => !isEmptyValue(keys[param.name]));
  const interval = poll ?? settings.documents?.[name]?.poll ?? false;
  const state = useEndpoint(document.read, {
    query: keys,
    enabled: ready,
    refetchInterval: dirty ? false : interval,
  });
  const raw: unknown =
    document.itemPath === undefined ? state.data : get(state.data, document.itemPath);
  const values = isRecord(raw) ? raw : undefined;
  const at = state.updatedAt ?? 0;
  const [snapshot, setSnapshot] = useState<Snapshot | undefined>(undefined);
  if (!dirty && values !== undefined && !state.stale && snapshot?.at !== at) {
    setSnapshot({ at, values });
  }
  const names = listText(
    format.locale,
    params.map((param) => param.field.label),
    { type: "conjunction" },
  );
  const discard = () => {
    setDirty(false);
    setRound((count) => count + 1);
  };
  const body = (() => {
    if (!ready) {
      return (
        <p className="text-sm text-text-secondary">
          {t(($) => $.documents.chooseKeys, { keys: names })}
        </p>
      );
    }
    if (state.status === "error") {
      return <ErrorState error={state.error} level={2} onRetry={state.refetch} />;
    }
    if (snapshot === undefined || state.stale) return <Loading />;
    if (document.write === undefined) return <Facts values={snapshot.values} />;
    return (
      <OperationForm
        key={`${String(round)}:${String(snapshot.at)}`}
        operation={document.write}
        input={{ query: keys }}
        values={snapshot.values}
        label={document.label}
        submitLabel={t(($) => $.form.save)}
        success={t(($) => $.notifications.update.success)}
        className="max-w-180"
        onDirtyChange={setDirty}
        onDone={() => setDirty(false)}
        actions={
          dirty ? (
            <Button type="button" variant="ghost" size="sm" onClick={discard}>
              {t(($) => $.documents.discard)}
            </Button>
          ) : undefined
        }
      />
    );
  })();
  return (
    <div
      data-slot="settings-document"
      className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-(--gutter)", className)}
    >
      <header className="flex min-w-0 flex-wrap items-center gap-3">
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-text-strong">
          {document.label}
        </h1>
        {document.actions.length === 0 ? null : (
          <div className="flex flex-wrap items-center gap-2">
            {document.actions.map((action) => (
              <ActionButton key={action} operation={action} input={{ query: keys }} size="sm" />
            ))}
          </div>
        )}
      </header>
      {params.length === 0 ? null : (
        <div className="flex flex-col gap-1.5">
          <KeyBar
            params={params}
            keys={keys}
            locked={dirty}
            onChange={(param, value) =>
              setKeys((current) => {
                const next: Record<string, unknown> = { ...current };
                if (isEmptyValue(value)) delete next[param];
                else next[param] = value;
                return next;
              })
            }
          />
          {dirty ? (
            <p className="text-xs text-text-secondary">
              {t(($) => $.documents.keysLocked, { keys: names })}
            </p>
          ) : null}
        </div>
      )}
      {body}
    </div>
  );
}
