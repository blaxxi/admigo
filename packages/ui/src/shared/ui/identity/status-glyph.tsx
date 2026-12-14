import { cn } from "cn";
import { useId } from "react";
import type { ReactElement } from "react";
import type { StatusGlyphKind, StatusHue } from "@/shared/config";

export type GlyphKind = StatusGlyphKind | "dot";

export interface StatusGlyphProps {
  readonly kind: GlyphKind;
  readonly hue: StatusHue;
  readonly className?: string;
}

const CENTER = 7;
const RADIUS = 6;
const STROKE = 1.5;
const DASHES = "3.6 2.3";

function Ring({ dashed = false }: { readonly dashed?: boolean }): ReactElement {
  return (
    <circle
      cx={CENTER}
      cy={CENTER}
      r={RADIUS}
      fill="none"
      stroke="currentColor"
      strokeWidth={STROKE}
      strokeDasharray={dashed ? DASHES : undefined}
    />
  );
}

function CheckDisc(): ReactElement {
  const mask = useId();
  return (
    <>
      <mask id={mask}>
        <rect width="14" height="14" fill="white" />
        <path
          d="M4.4 7.2 6.2 9 9.7 5.3"
          fill="none"
          stroke="black"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </mask>
      <circle cx={CENTER} cy={CENTER} r={6.75} fill="currentColor" mask={`url(#${mask})`} />
    </>
  );
}

const BARS = [
  { x: 1.5, height: 4 },
  { x: 5.75, height: 7 },
  { x: 10, height: 10 },
] as const;
const BAR_WIDTH = 2.5;
const BAR_BOTTOM = 12;
const IDLE_BAR = 0.3;

function Signal({ lit }: { readonly lit: number }): ReactElement {
  return (
    <>
      {BARS.map((bar, index) => (
        <rect
          key={bar.x}
          x={bar.x}
          y={BAR_BOTTOM - bar.height}
          width={BAR_WIDTH}
          height={bar.height}
          rx={0.75}
          fill="currentColor"
          opacity={index < lit ? 1 : IDLE_BAR}
        />
      ))}
    </>
  );
}

function Alert(): ReactElement {
  const mask = useId();
  return (
    <>
      <mask id={mask}>
        <rect width="14" height="14" fill="white" />
        <path d="M7 3.6v4" stroke="black" strokeWidth={STROKE} strokeLinecap="round" />
        <circle cx={CENTER} cy={10.1} r={0.9} fill="black" />
      </mask>
      <rect x={1} y={1} width={12} height={12} rx={3} fill="currentColor" mask={`url(#${mask})`} />
    </>
  );
}

function Shape({ kind }: { readonly kind: GlyphKind }): ReactElement {
  switch (kind) {
    case "dashed":
      return <Ring dashed />;
    case "half":
      return (
        <>
          <Ring />
          <path d="M7 3.25a3.75 3.75 0 0 1 0 7.5Z" fill="currentColor" />
        </>
      );
    case "check":
      return <CheckDisc />;
    case "filled":
      return <circle cx={CENTER} cy={CENTER} r={5} fill="currentColor" />;
    case "reverted":
      return (
        <>
          <Ring />
          <circle cx={CENTER} cy={CENTER} r={3.25} fill="currentColor" opacity={0.5} />
          <path d="M8.6-.2 5.6 1l3 1.2Z" fill="currentColor" />
        </>
      );
    case "slashed":
      return (
        <>
          <Ring />
          <path d="M3.2 10.8 10.8 3.2" stroke="currentColor" strokeWidth={STROKE} />
        </>
      );
    case "boxed":
      return (
        <>
          <Ring />
          <rect x={5} y={5} width={4} height={4} rx={0.5} fill="currentColor" />
        </>
      );
    case "signal-low":
      return <Signal lit={1} />;
    case "signal-medium":
      return <Signal lit={2} />;
    case "signal-high":
      return <Signal lit={3} />;
    case "alert":
      return <Alert />;
    case "dot":
      return <circle cx={CENTER} cy={CENTER} r={3.5} fill="currentColor" />;
    default: {
      const never: never = kind;
      return never;
    }
  }
}

export function StatusGlyph({ kind, hue, className }: StatusGlyphProps): ReactElement {
  return (
    <svg
      aria-hidden
      data-hue={hue}
      viewBox="0 0 14 14"
      className={cn("size-3.5 shrink-0 overflow-visible text-hue-dot", className)}
    >
      <Shape kind={kind} />
    </svg>
  );
}
