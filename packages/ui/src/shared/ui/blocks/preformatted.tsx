import { cn } from "cn";
import type { CSSProperties, ReactElement } from "react";

export interface PreformattedProps {
  readonly children: string;
  readonly label: string;
  readonly maxHeight?: number;
  readonly font?: "mono" | "sans";
  readonly className?: string;
}

export function Preformatted({
  children,
  label,
  maxHeight,
  font = "mono",
  className,
}: PreformattedProps): ReactElement {
  return (
    <pre
      role="region"
      aria-label={label}
      tabIndex={0}
      data-slot="preformatted"
      style={
        maxHeight === undefined
          ? undefined
          : ({ "--preformatted-max": `${String(maxHeight)}px` } as CSSProperties)
      }
      className={cn(
        "min-w-0 overflow-auto rounded-md bg-fill-subtle p-3 whitespace-pre-wrap text-text ring-1 ring-border outline-none ring-inset focus-visible:focus-ring",
        font === "mono" ? "font-mono text-xs/5" : "font-sans text-sm",
        maxHeight !== undefined && "max-h-(--preformatted-max)",
        className,
      )}
    >
      {children}
    </pre>
  );
}
