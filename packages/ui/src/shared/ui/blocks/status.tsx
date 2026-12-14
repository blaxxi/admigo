import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import type { StatusHue } from "@/shared/config";
import { StatusText } from "@/shared/ui/data/status-text";
import { StatusGlyph } from "@/shared/ui/identity";
import type { GlyphKind } from "@/shared/ui/identity";

const TONES = {
  neutral: { hue: "neutral", glyph: "dot" },
  info: { hue: "blue", glyph: "half" },
  positive: { hue: "green", glyph: "check" },
  warning: { hue: "amber", glyph: "alert" },
  danger: { hue: "red", glyph: "alert" },
} as const satisfies Readonly<Record<string, { hue: StatusHue; glyph: GlyphKind }>>;

export type StatusTone = keyof typeof TONES;

export interface StatusProps {
  readonly label: string;
  readonly tone?: StatusTone;
  readonly glyph?: GlyphKind;
  readonly variant?: "tag" | "text" | "note";
  readonly icon?: ReactNode;
  readonly className?: string;
}

export function Status({
  label,
  tone = "neutral",
  glyph,
  variant = "tag",
  icon,
  className,
}: StatusProps): ReactElement {
  const style = TONES[tone];
  if (variant === "note") {
    return (
      <p
        data-slot="status-note"
        data-hue={style.hue}
        className={cn(
          "flex min-w-0 items-start gap-1.5 text-xs text-text-secondary [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-hue-dot",
          className,
        )}
      >
        {icon ?? <StatusGlyph kind={glyph ?? style.glyph} hue={style.hue} className="mt-px" />}
        <span className="min-w-0 text-pretty">{label}</span>
      </p>
    );
  }
  return (
    <StatusText
      kind={glyph ?? style.glyph}
      hue={style.hue}
      label={label}
      variant={variant}
      {...(className === undefined ? {} : { className })}
    />
  );
}
