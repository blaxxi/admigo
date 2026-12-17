import { AdminError } from "@admigo/core";
import { listText } from "@/shared/lib";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/ui/shadcn";
import { ErrorState } from "@/shared/ui/states";
import { BOUNDS_ORDER } from "../model/use-rows";

export interface ListErrorProps {
  readonly error: unknown;
  readonly resourceLabel: string;
  readonly fieldLabel: (name: string) => string | undefined;
  readonly onRetry: () => void;
  readonly onReset: () => void;
}

const PAGE_STATES: ReadonlySet<AdminError["kind"]> = new Set([
  "unauthorized",
  "forbidden",
  "network",
]);
const RETRYABLE: ReadonlySet<AdminError["kind"]> = new Set(["server", "conflict"]);

function rejectedLabels(error: AdminError, fieldLabel: ListErrorProps["fieldLabel"]): string[] {
  const keys = Object.keys(error.fieldErrors ?? {});
  const labels = keys.flatMap((key) => {
    const label = fieldLabel(key.split(".").at(-1) ?? key);
    return label === undefined ? [] : [label];
  });
  return [...new Set(labels)];
}

export interface ListErrorText {
  readonly title: string;
  readonly description: string | undefined;
  readonly retryable: boolean;
}

export function useListErrorText(
  error: unknown,
  resourceLabel: string,
  fieldLabel: ListErrorProps["fieldLabel"],
): ListErrorText {
  const { t } = useTranslation();
  const format = useFormat();
  const loadFailed = t(($) => $.list.loadFailed, { resource: resourceLabel });
  if (!(error instanceof AdminError) || PAGE_STATES.has(error.kind)) {
    return { title: loadFailed, description: undefined, retryable: true };
  }
  if (error.code === BOUNDS_ORDER) {
    return { title: error.message, description: undefined, retryable: RETRYABLE.has(error.kind) };
  }
  const labels = error.kind === "validation" ? rejectedLabels(error, fieldLabel) : [];
  const description =
    labels.length > 0
      ? t(($) => $.list.filterRejected, {
          fields: listText(format.locale, labels, { type: "conjunction" }),
          count: labels.length,
        })
      : error.kind === "validation"
        ? t(($) => $.list.queryRejected)
        : error.kind === "server"
          ? t(($) => $.states.server.description)
          : error.kind === "conflict"
            ? t(($) => $.states.conflict.description)
            : t(($) => $.states.generic.description);
  return { title: loadFailed, description, retryable: RETRYABLE.has(error.kind) };
}

export function ListError({
  error,
  resourceLabel,
  fieldLabel,
  onRetry,
  onReset,
}: ListErrorProps): ReactElement {
  const { t } = useTranslation();
  const text = useListErrorText(error, resourceLabel, fieldLabel);
  if (!(error instanceof AdminError) || PAGE_STATES.has(error.kind)) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <ErrorState error={error} onRetry={onRetry} />
      </div>
    );
  }
  return (
    <div data-slot="list-error" className="flex flex-1 items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HugeiconsIcon icon={Alert02Icon} strokeWidth={1.5} />
          </EmptyMedia>
          <EmptyTitle role="heading" aria-level={2}>
            {text.title}
          </EmptyTitle>
          {text.description === undefined ? null : (
            <EmptyDescription>{text.description}</EmptyDescription>
          )}
        </EmptyHeader>
        <EmptyContent className="flex-row justify-center gap-2">
          {text.retryable ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t(($) => $.states.server.action)}
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={onReset}>
            {t(($) => $.list.resetView)}
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}
