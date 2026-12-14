import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import type { OperationDef } from "@admigo/core";
import { invokeInput } from "../model/invoke-input";
import { useOperationRun } from "../model/use-action";
import type { ActionInput, ActionOptions } from "../model/use-action";
import { OperationFields } from "./operation-fields";

type Row = Readonly<Record<string, unknown>>;

function asked(
  operation: OperationDef | undefined,
  input: Omit<ActionInput, "body">,
  only: readonly string[] | undefined,
): readonly string[] | undefined {
  const filled = new Set([...Object.keys(input.path ?? {}), ...Object.keys(input.query ?? {})]);
  const body = new Set((operation?.body?.fields ?? []).map((field) => field.name));
  const skipped = (operation?.params ?? [])
    .map((param) => param.name)
    .filter((name) => filled.has(name) && !body.has(name));
  if (skipped.length === 0) return only;
  const names = operation?.params.map((param) => param.name) ?? [];
  return (only ?? [...body, ...names]).filter((name) => !skipped.includes(name));
}

function request(
  operation: OperationDef | undefined,
  input: Omit<ActionInput, "body">,
  values: Row,
): ActionInput {
  if (operation === undefined) return { ...input, body: values };
  const parts = invokeInput(operation, { kind: "none" }, values);
  const path = { ...input.path, ...parts.path };
  const query = { ...input.query, ...parts.query };
  return {
    ...(Object.keys(path).length === 0 ? {} : { path }),
    ...(Object.keys(query).length === 0 ? {} : { query }),
    ...(parts.body === undefined ? {} : { body: parts.body }),
  };
}

export interface OperationFormProps extends Omit<ActionOptions, "confirm"> {
  readonly operation: string;
  readonly input?: Omit<ActionInput, "body">;
  readonly values?: Row;
  readonly record?: Row;
  readonly only?: readonly string[];
  readonly layout?: "stack" | "row";
  readonly label?: string;
  readonly submitLabel?: string;
  readonly pendingLabel?: string;
  readonly submitWhen?: OperationDef["submitWhen"];
  readonly dirtyHint?: string;
  readonly actions?: ReactNode;
  readonly onDone?: (answer: unknown) => void;
  readonly onCancel?: () => void;
  readonly onDirtyChange?: (dirty: boolean) => void;
  readonly className?: string;
}

export function OperationForm({
  operation: operationId,
  input = {},
  values,
  record,
  only,
  layout,
  label,
  submitLabel,
  pendingLabel,
  submitWhen,
  dirtyHint,
  actions,
  onDone,
  onCancel,
  onDirtyChange,
  className,
  ...options
}: OperationFormProps): ReactElement {
  const run = useOperationRun(operationId, options);
  const client = useQueryClient();
  const [saved, setSaved] = useState<
    { readonly values: Row; readonly round: number; readonly bound: string } | undefined
  >(undefined);
  const bound = JSON.stringify(input);
  const kept = saved?.bound === bound ? saved : undefined;
  const ids = Object.values(input.path ?? {});
  const recordId = ids.length === 1 ? ids[0] : undefined;
  return (
    <div data-slot="operation-form" className={cn("min-w-0", className)}>
      <OperationFields
        key={`${bound}:${String(kept?.round ?? 0)}`}
        operationId={operationId}
        {...(recordId === undefined ? {} : { recordId })}
        values={kept?.values ?? values}
        {...(record === undefined ? {} : { subject: record })}
        only={asked(run.operation, input, only)}
        layout={layout}
        label={label}
        submitLabel={submitLabel ?? run.name}
        pendingLabel={pendingLabel}
        submitWhen={submitWhen}
        dirtyHint={dirtyHint}
        destructive={run.operation?.caution === "destructive"}
        extraAction={actions}
        onCancel={onCancel}
        onDirtyChange={onDirtyChange}
        describeError={run.describe}
        onReload={() => void client.invalidateQueries()}
        onSubmit={async (body) => {
          const outcome = await run.execute(request(run.operation, input, body), "form");
          if (!outcome.ok) return;
          setSaved((current) => ({ values: body, round: (current?.round ?? 0) + 1, bound }));
          onDone?.(outcome.answer);
        }}
      />
    </div>
  );
}
