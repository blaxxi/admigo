import { cn } from "cn";
import type { ReactElement } from "react";
import { useSettings } from "@/shared/config";

export function BrandName({
  name,
  className,
}: {
  readonly name?: string;
  readonly className: string;
}): ReactElement {
  const { brand } = useSettings();
  const text = (
    <span className={cn("truncate font-semibold text-text-strong", className)}>
      {name ?? brand.name}
    </span>
  );
  if (brand.caption === undefined) return text;
  return (
    <span className="grid min-w-0 text-start leading-tight">
      {text}
      <span data-slot="brand-caption" className="truncate text-xs font-normal text-text-secondary">
        {brand.caption}
      </span>
    </span>
  );
}
