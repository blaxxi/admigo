import { cn } from "cn";
import type { ReactElement } from "react";

export interface TextureProps {
  readonly fade?: "center" | "edge";
}

const FADE = {
  center: "[mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]",
  edge: "[mask-image:linear-gradient(to_bottom,black,transparent_85%)]",
} as const;

export function Texture({ fade = "center" }: TextureProps): ReactElement {
  return (
    <div
      aria-hidden
      data-slot="texture"
      className={cn(
        "pointer-events-none absolute inset-0 -z-10 [background-image:radial-gradient(var(--color-border-strong)_1px,transparent_1px)] [background-size:16px_16px]",
        FADE[fade],
      )}
    />
  );
}
