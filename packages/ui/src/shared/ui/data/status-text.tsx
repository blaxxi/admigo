import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import type { StatusHue } from "@/shared/config";
import { StatusGlyph } from "@/shared/ui/identity";
import type { GlyphKind } from "@/shared/ui/identity";

export interface StatusTextProps {
  readonly kind: GlyphKind;
  readonly hue: StatusHue;
  readonly label: string;
  readonly lead?: ReactNode;
  readonly variant?: "text" | "tag";
  readonly className?: string;
}

export function StatusText({
  kind,
  hue,
  label,
  lead,
  variant = "text",
  className,
}: StatusTextProps): ReactElement {
  if (variant === "tag") {
    return (
      <span
        data-hue={hue}
        data-slot="status-tag"
        className={cn(
          "inline-flex h-(--chip-h) max-w-full min-w-0 shrink-0 items-center gap-1 rounded-sm bg-hue-bg px-1.5 text-xs font-medium text-hue-fg",
          className,
        )}
      >
        <StatusGlyph kind={kind} hue={hue} />
        {lead}
        <span className="truncate">{label}</span>
      </span>
    );
  }
  return (
    <span
      data-slot="status-text"
      className={cn(
        "inline-flex max-w-full min-w-0 gap-1.5 text-sm text-text",
        lead === undefined ? "items-center" : "items-baseline",
        className,
      )}
    >
      <StatusGlyph
        kind={kind}
        hue={hue}
        className={cn(
          "relative",
          lead === undefined
            ? "top-(--admigo-optical-shift)"
            : "top-[calc(--spacing(1.75)-0.5cap)]",
        )}
      />
      {lead}
      <span className="truncate">{label}</span>
    </span>
  );
}
