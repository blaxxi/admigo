import { createContext, use, useCallback, useId, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { AlertCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useTranslation } from "react-i18next";
import { Consent } from "./consent";
import type { FormFailure } from "./record-form";
import { Alert, AlertDescription } from "@/shared/ui/reui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from "@/shared/ui/shadcn";
import { useAdmin } from "@/shared/api";
import { Facts } from "@/shared/ui/blocks";
import type { FactItem } from "@/shared/ui/blocks";
import { dialogWidth } from "../model/dialog-width";
import { OperationFields } from "./operation-fields";
import { ResultDialog } from "./result-dialog";
import type { ShownResult } from "./result-dialog";

type Body = Readonly<Record<string, unknown>>;

export interface Prompt {
  readonly title: string;
  readonly body?: string;
  readonly confirmLabel: string;
  readonly pendingLabel?: string;
  readonly typeToConfirm?: string;
  readonly acknowledge?: string;
  readonly facts?: readonly FactItem[];
  readonly factsLayout?: "rows" | "stacked";
  readonly destructive: boolean;
}

function PromptFacts({ prompt }: { readonly prompt: Prompt }): ReactElement | null {
  if (prompt.facts === undefined) return null;
  return (
    <Facts
      items={prompt.facts}
      label={prompt.title}
      {...(prompt.factsLayout === undefined ? {} : { layout: prompt.factsLayout })}
      className="rounded-lg bg-fill-subtle px-3 py-2.5"
    />
  );
}

export interface Recovery {
  readonly describeError?: (error: unknown) => FormFailure | undefined;
  readonly onReload?: () => void;
}

export function FormPrompt({
  prompt,
  operationId,
  variant,
  recordId,
  values,
  subject,
  scope,
  onSubmit,
  onClose,
  describeError,
  onReload,
  after,
}: Recovery & {
  readonly prompt: Prompt;
  readonly after?: ReactNode;
  readonly operationId: string;
  readonly variant?: string;
  readonly recordId?: string | number;
  readonly values?: Body;
  readonly subject?: Body;
  readonly scope?: Body;
  readonly onSubmit: (values: Body) => Promise<unknown>;
  readonly onClose: () => void;
}): ReactElement {
  const operation = useAdmin().config.operations.find((candidate) => candidate.id === operationId);
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className={dialogWidth(operation)}>
        <DialogHeader>
          <DialogTitle>{prompt.title}</DialogTitle>
          {prompt.body === undefined ? null : <DialogDescription>{prompt.body}</DialogDescription>}
        </DialogHeader>
        <PromptFacts prompt={prompt} />
        <OperationFields
          operationId={operationId}
          {...(variant === undefined ? {} : { variant })}
          {...(recordId === undefined ? {} : { recordId })}
          {...(values === undefined ? {} : { values })}
          {...(subject === undefined ? {} : { subject })}
          {...(scope === undefined ? {} : { scope })}
          submitLabel={prompt.confirmLabel}
          pendingLabel={prompt.pendingLabel}
          destructive={prompt.destructive}
          onCancel={onClose}
          describeError={describeError}
          onReload={onReload}
          onSubmit={async (values) => {
            await onSubmit(values);
            onClose();
          }}
        />
        {after}
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmPrompt({
  prompt,
  busy,
  onConfirm,
  onClose,
  onReload,
}: {
  readonly prompt: Prompt;
  readonly busy: boolean;
  readonly onConfirm: () => Promise<FormFailure | undefined>;
  readonly onClose: () => void;
  readonly onReload?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const inputId = useId();
  const [typed, setTyped] = useState("");
  const [failure, setFailure] = useState<FormFailure | undefined>(undefined);
  const [consented, setConsented] = useState(false);
  const needed = prompt.typeToConfirm;
  const ready =
    (needed === undefined || typed === needed) && (prompt.acknowledge === undefined || consented);
  return (
    <AlertDialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{prompt.title}</AlertDialogTitle>
          {prompt.body === undefined ? null : (
            <AlertDialogDescription>{prompt.body}</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <PromptFacts prompt={prompt} />
        {failure === undefined ? null : (
          <Alert variant="destructive" data-slot="confirm-error">
            <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={1.5} />
            <AlertDescription>
              <p>{failure.message}</p>
              {!failure.reload || onReload === undefined ? null : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setFailure(undefined);
                    onReload();
                  }}
                >
                  {failure.reloadLabel ?? t(($) => $.actions.reload)}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}
        {needed === undefined ? null : (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-sm text-text-secondary">
              {t(($) => $.actions.typeToConfirm, { text: needed })}
            </label>
            <Input
              id={inputId}
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
        )}
        {prompt.acknowledge === undefined ? null : (
          <Consent label={prompt.acknowledge} checked={consented} onChange={setConsented} />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t(($) => $.form.cancel)}</AlertDialogCancel>
          <AlertDialogAction
            variant={prompt.destructive ? "destructive" : "default"}
            disabled={!ready || busy}
            onClick={() => {
              setFailure(undefined);
              void onConfirm().then((failed) =>
                failed === undefined ? onClose() : setFailure(failed),
              );
            }}
          >
            {busy ? (prompt.pendingLabel ?? prompt.confirmLabel) : prompt.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export type DialogRequest =
  | {
      readonly kind: "confirm";
      readonly prompt: Prompt;
      readonly run: () => Promise<FormFailure | undefined>;
      readonly onReload?: () => void;
    }
  | (Recovery & {
      readonly kind: "form";
      readonly prompt: Prompt;
      readonly operationId: string;
      readonly recordId?: string | number;
      readonly run: (values: Body) => Promise<unknown>;
    });

type Open = DialogRequest & { readonly done: () => void };

type Ask = (request: DialogRequest) => Promise<void>;

const DialogsContext = createContext<Ask | undefined>(undefined);

type ShowResult = (shown: ShownResult) => void;

const ResultContext = createContext<ShowResult | undefined>(undefined);

export function ActionDialogsProvider({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  const [request, setRequest] = useState<Open | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<ShownResult | undefined>(undefined);
  const ask = useCallback<Ask>(
    (next) =>
      new Promise<void>((resolve) => {
        setRequest({ ...next, done: resolve });
      }),
    [],
  );
  const close = () => {
    request?.done();
    setRequest(undefined);
  };
  const confirm = async (run: () => Promise<FormFailure | undefined>) => {
    setBusy(true);
    try {
      return await run();
    } finally {
      setBusy(false);
    }
  };
  return (
    <DialogsContext value={ask}>
      <ResultContext value={setShown}>{children}</ResultContext>
      {request === undefined ? null : request.kind === "form" ? (
        <FormPrompt
          prompt={request.prompt}
          operationId={request.operationId}
          {...(request.recordId === undefined ? {} : { recordId: request.recordId })}
          onSubmit={request.run}
          onClose={close}
          describeError={request.describeError}
          onReload={request.onReload}
        />
      ) : (
        <ConfirmPrompt
          prompt={request.prompt}
          busy={busy}
          onConfirm={() => confirm(request.run)}
          onClose={close}
          onReload={request.onReload}
        />
      )}
      {shown === undefined ? null : (
        <ResultDialog shown={shown} onClose={() => setShown(undefined)} />
      )}
    </DialogsContext>
  );
}

export function useActionDialogs(): Ask {
  const ask = use(DialogsContext);
  if (ask === undefined) throw new Error("ActionDialogsProvider is missing above this component.");
  return ask;
}

export function useShowResult(): ShowResult | undefined {
  return use(ResultContext);
}
