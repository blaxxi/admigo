import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./button";
import { Callout } from "./callout";

export interface ChangedGuard {
  readonly changed: boolean;
  readonly accept: () => void;
}

export function useChangedSince(identity: string, dirty: boolean): ChangedGuard {
  const [since, setSince] = useState<string | undefined>(undefined);
  if (dirty && since === undefined) setSince(identity);
  if (!dirty && since !== undefined) setSince(undefined);
  return {
    changed: dirty && since !== undefined && since !== identity,
    accept: () => setSince(identity),
  };
}

export interface ChangedNoticeProps {
  readonly guard: ChangedGuard;
  readonly title?: string;
  readonly children?: ReactNode;
  readonly actionLabel?: string;
  readonly onAccept?: () => void;
  readonly className?: string;
}

export function ChangedNotice({
  guard,
  title,
  children,
  actionLabel,
  onAccept,
  className,
}: ChangedNoticeProps): ReactElement | null {
  const { t } = useTranslation();
  if (!guard.changed) return null;
  return (
    <Callout
      tone="warning"
      title={title ?? t(($) => $.blocks.changed.title)}
      {...(className === undefined ? {} : { className })}
      action={
        <Button
          variant="secondary"
          onClick={() => {
            guard.accept();
            onAccept?.();
          }}
        >
          {actionLabel ?? t(($) => $.blocks.changed.accept)}
        </Button>
      }
    >
      {children ?? t(($) => $.blocks.changed.body)}
    </Callout>
  );
}
