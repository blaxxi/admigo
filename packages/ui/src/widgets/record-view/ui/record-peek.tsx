import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, Query } from "@admigo/core";
import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  ArrowExpand01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { ComponentType, ReactElement, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { ErrorBoundary } from "react-error-boundary";
import { useRecord } from "@/entities/resource";
import { recordSettings, ROUTE_PATHS, useSettings } from "@/shared/config";
import type { RecordPeekContentProps } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import {
  Button,
  buttonVariants,
  Kbd,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/shadcn";
import { ErrorState } from "@/shared/ui/states";
import { useSiblings } from "../model/use-siblings";
import type { Siblings } from "../model/use-siblings";
import { RecordLoading, RecordView } from "./record-view";
import type { RelatedSlot } from "./record-view";
import { isTyping } from "@/shared/lib";

function Hint({
  label,
  keys,
  children,
}: {
  readonly label: string;
  readonly keys: string;
  readonly children: ReactElement;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent>
        <span>{label}</span>
        <Kbd>{keys}</Kbd>
      </TooltipContent>
    </Tooltip>
  );
}

function PeekContent({
  resource,
  id,
  content: Content,
  place,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly content: ComponentType<RecordPeekContentProps>;
  readonly place: Omit<RecordPeekContentProps, "resource" | "id" | "record">;
}): ReactElement {
  const { record, query } = useRecord(resource, id);
  if (record === undefined) {
    if (query.error !== null) throw query.error;
    return <RecordLoading />;
  }
  return (
    <Content
      resource={resource.def.name}
      id={id}
      record={isRecord(record) ? record : {}}
      {...place}
    />
  );
}

function SiblingStepper({
  siblings,
  move,
}: {
  readonly siblings: Siblings;
  readonly move: (target: string | undefined) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (siblings.position === undefined || siblings.total === undefined) return null;
  return (
    <>
      <Hint label={t(($) => $.record.previous)} keys="K">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t(($) => $.record.previous)}
          aria-keyshortcuts="K"
          disabled={siblings.previous === undefined}
          onClick={() => move(siblings.previous)}
        >
          <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={1.5} />
        </Button>
      </Hint>
      <Hint label={t(($) => $.record.next)} keys="J">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t(($) => $.record.next)}
          aria-keyshortcuts="J"
          disabled={siblings.next === undefined}
          onClick={() => move(siblings.next)}
        >
          <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={1.5} />
        </Button>
      </Hint>
      <span className="ms-1 text-xs text-text-secondary tabular-nums">
        {t(($) => $.record.position, { index: siblings.position, total: siblings.total })}
      </span>
    </>
  );
}

function useOverlayFocus(panel: RefObject<HTMLElement | null>, overlay: boolean): void {
  useEffect(() => {
    const node = panel.current;
    if (!overlay || node === null) return;
    const before = document.activeElement;
    const covered = [...(node.parentElement?.children ?? [])].filter(
      (element): element is HTMLElement =>
        element instanceof HTMLElement &&
        element !== node &&
        element.dataset["slot"] !== "peek-scrim" &&
        !element.inert,
    );
    for (const element of covered) element.inert = true;
    node.focus({ preventScroll: true });
    return () => {
      for (const element of covered) element.inert = false;
      if (before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  }, [panel, overlay]);
}

export interface RecordPeekProps {
  readonly resource: AdminResource;
  readonly id: string;
  readonly query: Query;
  readonly onMove: (id: string) => void;
  readonly onClose: () => void;
  readonly related?: RelatedSlot;
  readonly overlay?: boolean;
  readonly header?: ReactNode;
}

export function RecordPeek({
  resource,
  id,
  query,
  onMove,
  onClose,
  related,
  overlay = false,
  header,
}: RecordPeekProps): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const siblings = useSiblings(resource, query, id);
  const content = recordSettings(useSettings().records, resource.def.name).peek;
  const panel = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [actions, setActions] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [id]);
  useOverlayFocus(panel, overlay);
  useHotkey("Escape", (event) => {
    const layers = document.querySelectorAll(
      '[role="dialog"], [role="alertdialog"], [role="menu"]',
    );
    const focused = document.activeElement;
    if ([...layers].some((layer) => layer !== panel.current && layer.contains(focused))) return;
    event.preventDefault();
    onClose();
  });
  const move = (target: string | undefined) => {
    if (target !== undefined) onMove(target);
  };
  useHotkey("J", () => {
    if (!isTyping()) move(siblings.next);
  });
  useHotkey("K", () => {
    if (!isTyping()) move(siblings.previous);
  });
  return (
    <>
      {overlay ? (
        <div
          aria-hidden
          data-slot="peek-scrim"
          onClick={onClose}
          className="absolute inset-0 z-30 bg-black/6 transition-opacity duration-slow starting:opacity-0 dark:bg-black/30"
        />
      ) : null}
      <aside
        ref={panel}
        role={overlay ? "dialog" : undefined}
        tabIndex={overlay ? -1 : undefined}
        aria-label={t(($) => $.record.preview)}
        data-slot="peek"
        data-overlay={overlay ? "" : undefined}
        className="relative z-40 flex outline-none data-overlay:absolute data-overlay:inset-y-0 data-overlay:end-0 data-overlay:shadow-dialog w-[min(480px,50%)] min-w-100 shrink-0 flex-col border-s border-border bg-background transition-[opacity,translate] duration-slow starting:translate-x-4 starting:opacity-0 max-md:absolute max-md:inset-y-0 max-md:end-0 max-md:w-full max-md:min-w-0 max-md:shadow-panel rtl:starting:-translate-x-4 motion-reduce:transition-opacity motion-reduce:starting:translate-x-0"
      >
        <header className="box-content flex h-(--toolbar-h) shrink-0 items-center gap-1 border-b border-border px-3">
          <SiblingStepper siblings={siblings} move={move} />
          <div
            ref={setActions}
            data-slot="peek-actions"
            className="ms-auto flex items-center gap-1"
          />
          {resource.def.operations.get ? (
            <Link
              to={ROUTE_PATHS.record}
              params={{ resource: resource.def.name, id }}
              aria-label={t(($) => $.record.openPage)}
              aria-keyshortcuts="Meta+Enter"
              className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
            >
              <HugeiconsIcon icon={ArrowExpand01Icon} strokeWidth={1.5} />
            </Link>
          ) : null}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t(($) => $.record.close)}
            aria-keyshortcuts="Escape"
            onClick={onClose}
          >
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
          </Button>
        </header>
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
          <ErrorBoundary
            resetKeys={[id]}
            fallbackRender={({ error, resetErrorBoundary }) => (
              <div className="p-(--gutter)">
                <ErrorState error={error} onRetry={resetErrorBoundary} />
              </div>
            )}
          >
            {content === undefined ? (
              <RecordView
                resource={resource}
                id={id}
                variant="peek"
                related={related}
                actionsHost={actions}
                header={header}
              />
            ) : (
              <PeekContent
                resource={resource}
                id={id}
                content={content}
                place={{
                  ...(siblings.position === undefined ? {} : { position: siblings.position }),
                  ...(siblings.total === undefined ? {} : { total: siblings.total }),
                  ...(siblings.previous === undefined
                    ? {}
                    : { previous: () => move(siblings.previous) }),
                  ...(siblings.next === undefined ? {} : { next: () => move(siblings.next) }),
                }}
              />
            )}
          </ErrorBoundary>
        </div>
        <span className="sr-only" aria-live="polite">
          {siblings.position === undefined ? "" : format.number(siblings.position)}
        </span>
      </aside>
    </>
  );
}
