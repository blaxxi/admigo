import type { ResourceDef } from "@admigo/core";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAdmin } from "@/shared/api";
import type { OperationSectionSource } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import type { RenderSectionPreview } from "@/shared/ui/record-preview";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/shared/ui/shadcn";

type Row = Readonly<Record<string, unknown>>;

const OPEN_DELAY_MS = 250;

export function FieldPeek({
  def,
  record,
  source,
  preview,
  children,
}: {
  readonly def: ResourceDef;
  readonly record: Row;
  readonly source: OperationSectionSource;
  readonly preview: RenderSectionPreview;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const [open, setOpen] = useState(false);
  const resource = admin.resources.find((candidate) => candidate.def === def);
  const operation = admin.config.operations.find((candidate) => candidate.id === source.operation);
  const title =
    source.label ?? (operation === undefined ? source.operation : label.operation(operation));
  if (resource === undefined) return <>{children}</>;
  return (
    <HoverCard open={open} onOpenChange={setOpen}>
      <HoverCardTrigger
        delay={OPEN_DELAY_MS}
        render={
          <button
            type="button"
            data-slot="field-peek-trigger"
            onClick={(event) => {
              event.stopPropagation();
              setOpen(!open);
            }}
            className="-mx-1 inline-flex min-w-0 cursor-help items-center rounded-sm px-1 underline decoration-border-strong decoration-dotted underline-offset-4 outline-none transition-colors duration-fast hover:bg-fill-subtle focus-visible:focus-ring"
          />
        }
      >
        {children}
        <span className="sr-only">{t(($) => $.cells.peek, { label: title })}</span>
      </HoverCardTrigger>
      <HoverCardContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-3">
        {preview({ resource, record, source })}
      </HoverCardContent>
    </HoverCard>
  );
}
