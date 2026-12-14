import type { ReactElement } from "react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { FIELD_SURFACE } from "@/shared/ui/data";
import { CopyButton } from "@/shared/ui/identity";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/shadcn";
import { cn } from "cn";
import type { RevealedSecret } from "../model/secret";

export interface SecretDialogProps {
  readonly secret: RevealedSecret | undefined;
  readonly item: string | undefined;
  readonly onDone: () => void;
}

export function SecretDialog({ secret, item, onDone }: SecretDialogProps): ReactElement {
  const { t } = useTranslation();
  const input = useId();
  return (
    <AlertDialog open={secret !== undefined}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {item === undefined
              ? t(($) => $.secrets.titlePlain)
              : t(($) => $.secrets.title, { item })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t(($) => $.secrets.body)}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={input} className="text-xs font-medium text-text-strong">
            {t(($) => $.secrets.label)}
          </label>
          <div className="flex min-w-0 items-center gap-1.5">
            <input
              id={input}
              readOnly
              value={secret?.value ?? ""}
              autoComplete="off"
              spellCheck={false}
              onFocus={(event) => event.target.select()}
              className={cn(
                FIELD_SURFACE,
                "h-(--field-h) min-w-0 flex-1 px-2 font-mono text-xs text-text-strong outline-none focus-visible:focus-ring",
              )}
            />
            <CopyButton
              value={secret?.value ?? ""}
              label={t(($) => $.secrets.copy)}
              copiedLabel={t(($) => $.secrets.copied)}
            />
          </div>
        </div>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onDone}>{t(($) => $.secrets.done)}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
