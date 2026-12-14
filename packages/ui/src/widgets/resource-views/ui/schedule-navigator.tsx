import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/shadcn";
import type { Zoom } from "../model/timeline";

export function Navigator({
  title,
  onMove,
  onToday,
  previous,
  next,
  children,
}: {
  readonly children?: ReactNode;
  readonly title: string;
  readonly onMove: (step: number) => void;
  readonly onToday: () => void;
  readonly previous: string;
  readonly next: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex h-(--filter-row-h) shrink-0 items-center gap-1 border-b border-border px-(--gutter)">
      <h2
        className="me-2 shrink-0 text-sm font-medium whitespace-nowrap text-text-strong tabular-nums"
        aria-live="polite"
      >
        {title}
      </h2>
      <Button variant="ghost" size="icon-sm" aria-label={previous} onClick={() => onMove(-1)}>
        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={1.5} />
      </Button>
      <Button variant="ghost" size="sm" onClick={onToday}>
        {t(($) => $.views.calendar.today)}
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label={next} onClick={() => onMove(1)}>
        <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={1.5} />
      </Button>
      {children}
    </div>
  );
}

export function ZoomPicker({
  zooms,
  zoom,
  onZoom,
  pushed,
}: {
  readonly zooms: readonly Zoom[];
  readonly zoom: Zoom;
  readonly onZoom: (zoom: Zoom) => void;
  readonly pushed: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t(($) => $.views.timeline.zoom)}
      className={cn("flex items-center gap-1 max-sm:hidden", pushed && "ms-auto")}
    >
      {zooms.map((option) => (
        <Button
          key={option}
          variant="ghost"
          size="sm"
          aria-pressed={zoom === option}
          onClick={() => onZoom(option)}
          className="transition-colors duration-fast aria-pressed:bg-fill aria-pressed:text-text-strong"
        >
          {option === "days"
            ? t(($) => $.views.timeline.days)
            : option === "weeks"
              ? t(($) => $.views.timeline.weeks)
              : t(($) => $.views.timeline.months)}
        </Button>
      ))}
    </div>
  );
}

export function NavigatorNote({
  slot,
  children,
}: {
  readonly slot: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <p data-slot={slot} className="ms-auto truncate text-xs text-text-tertiary max-sm:hidden">
      {children}
    </p>
  );
}
