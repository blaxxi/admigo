import type { IconSvgElement } from "@hugeicons/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import type { BrandMark } from "@/shared/config";
import { useAppearance } from "@/shared/lib";

const BOX = "flex size-4 shrink-0 items-center justify-center";

export function BrandMarkIcon({
  mark,
  label,
  fallback,
}: {
  readonly mark: BrandMark | undefined;
  readonly label?: string;
  readonly fallback: IconSvgElement;
}): ReactElement {
  const { resolved } = useAppearance();
  const variant = (resolved === "dark" ? mark?.dark : mark?.light) ?? "default";
  const Icon = mark?.icon;
  const icon =
    Icon === undefined ? (
      <HugeiconsIcon icon={fallback} strokeWidth={1.5} className="size-4 text-icon" />
    ) : (
      <Icon
        aria-hidden
        variant={variant}
        className={cn("size-4", variant === "mono" && "text-text-secondary")}
      />
    );
  if (label === undefined) {
    return (
      <span aria-hidden className={BOX}>
        {icon}
      </span>
    );
  }
  return (
    <span role="img" aria-label={label} className={BOX}>
      {icon}
    </span>
  );
}
