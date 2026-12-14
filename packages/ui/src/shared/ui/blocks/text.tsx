import { cn } from "cn";
import type { CSSProperties, ReactElement, ReactNode } from "react";

const TONES = {
  default: "text-text",
  strong: "text-text-strong",
  muted: "text-text-secondary",
  subtle: "text-text-tertiary",
  info: "text-info-foreground",
  positive: "text-success-foreground",
  warning: "text-warning-foreground",
  danger: "text-destructive-foreground",
} as const;

const SIZES = { xs: "text-xs", sm: "text-sm", md: "text-base" } as const;
const WEIGHTS = { regular: "font-normal", medium: "font-medium", strong: "font-semibold" } as const;

export type TextTone = keyof typeof TONES;

export interface TextProps {
  readonly children: ReactNode;
  readonly tone?: TextTone;
  readonly size?: keyof typeof SIZES;
  readonly weight?: keyof typeof WEIGHTS;
  readonly mono?: boolean;
  readonly clamp?: number;
  readonly preWrap?: boolean;
  readonly as?: "p" | "span" | "div";
  readonly className?: string;
}

export function Text({
  children,
  tone = "default",
  size = "sm",
  weight = "regular",
  mono = false,
  clamp,
  preWrap = false,
  as: Element = "p",
  className,
}: TextProps): ReactElement {
  return (
    <Element
      data-slot="text"
      data-tone={tone}
      style={clamp === undefined ? undefined : ({ "--text-clamp": clamp } as CSSProperties)}
      className={cn(
        "min-w-0 text-pretty",
        TONES[tone],
        SIZES[size],
        WEIGHTS[weight],
        mono ? "font-mono wrap-anywhere" : "wrap-break-word",
        clamp !== undefined && "line-clamp-(--text-clamp)",
        preWrap && "whitespace-pre-wrap",
        className,
      )}
    >
      {children}
    </Element>
  );
}
