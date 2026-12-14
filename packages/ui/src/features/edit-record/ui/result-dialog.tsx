import type { ActionDef, ResourceDef } from "@admigo/core";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { fillAction } from "@/shared/api";
import type { ActionScope, ScopeFormat } from "@/shared/api";
import { useNotify, webHref } from "@/shared/lib";
import { Callout } from "@/shared/ui/blocks";
import {
  Button,
  buttonVariants,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/shadcn";
import { useScopeLabel } from "../model/scope-label";

type ActionResult = NonNullable<ActionDef["result"]>;

export interface ShownResult {
  readonly name: string;
  readonly value: unknown;
  readonly result: ActionResult;
  readonly scope: ActionScope;
  readonly def?: ResourceDef;
}

function resultText(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

function OnceWarning({
  result,
  scope,
  labelOf,
}: {
  readonly result: ActionResult;
  readonly scope: ActionScope;
  readonly labelOf: ScopeFormat;
}): ReactElement | null {
  const { t } = useTranslation();
  if (result.once !== true) return null;
  const warning = result.warning;
  return (
    <Callout
      tone="warning"
      title={
        warning === undefined
          ? t(($) => $.actions.resultOnce)
          : fillAction(warning.title, scope, labelOf)
      }
    >
      {warning?.body === undefined ? null : fillAction(warning.body, scope, labelOf)}
    </Callout>
  );
}

export function ResultDialog({
  shown,
  onClose,
}: {
  readonly shown: ShownResult;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const notify = useNotify();
  const { result, scope } = shown;
  const labelOf = useScopeLabel(shown.def);
  const text = resultText(shown.value);
  const copy = result.copy !== false;
  const once = result.once === true;
  const link = webHref(shown.value);
  return (
    <Dialog
      open
      onOpenChange={(open, details) => {
        if (open || (once && details.reason !== "close-press")) return;
        onClose();
      }}
    >
      <DialogContent className="sm:max-w-md" data-slot="action-result">
        <DialogHeader>
          <DialogTitle>
            {result.title === undefined ? shown.name : fillAction(result.title, scope, labelOf)}
          </DialogTitle>
          <DialogDescription>
            {result.description === undefined
              ? t(($) => $.actions.result)
              : fillAction(result.description, scope, labelOf)}
          </DialogDescription>
        </DialogHeader>
        <OnceWarning result={result} scope={scope} labelOf={labelOf} />
        <pre className="max-h-64 overflow-auto rounded-md bg-fill-subtle px-3 py-2 font-mono text-xs break-all whitespace-pre-wrap text-text-strong select-all">
          {text}
        </pre>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {result.done ?? (once ? t(($) => $.actions.resultDone) : t(($) => $.actions.close))}
          </Button>
          {link === undefined ? null : (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: copy ? "outline" : "default" })}
            >
              {t(($) => $.actions.openResult)}
            </a>
          )}
          {copy && text !== "" ? (
            <Button
              autoFocus={once}
              onClick={() =>
                void navigator.clipboard
                  .writeText(text)
                  .then(() => notify.success(($) => $.actions.resultCopied))
              }
            >
              {t(($) => $.actions.copyResult)}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
