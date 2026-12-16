import { Image01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useState } from "react";
import type { ComponentProps, ReactElement } from "react";
import { usePictureUrl } from "@/shared/api";

export function FallbackImage({
  src,
  alternates = [],
  className,
  fallbackClassName,
  onError,
  ...rest
}: ComponentProps<"img"> & {
  readonly src: string;
  readonly alternates?: readonly string[];
  readonly fallbackClassName?: string;
}): ReactElement {
  const resolve = usePictureUrl();
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const shown = [src, ...alternates].map(resolve).find((candidate) => !failed.has(candidate));
  if (shown === undefined)
    return (
      <span
        data-slot="image-fallback"
        aria-hidden
        className={cn(
          "flex items-center justify-center bg-fill-subtle text-text-tertiary",
          className,
          fallbackClassName,
        )}
      >
        <HugeiconsIcon
          icon={Image01Icon}
          strokeWidth={1.5}
          className="size-4 max-h-1/2 max-w-1/2"
        />
      </span>
    );
  return (
    <img
      {...rest}
      src={shown}
      className={className}
      onError={(event) => {
        setFailed((before) => new Set(before).add(shown));
        onError?.(event);
      }}
    />
  );
}
