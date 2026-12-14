import { Image01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useState } from "react";
import type { ComponentProps, ReactElement } from "react";

export function FallbackImage({
  src,
  className,
  fallbackClassName,
  onError,
  ...rest
}: ComponentProps<"img"> & {
  readonly src: string;
  readonly fallbackClassName?: string;
}): ReactElement {
  const [failed, setFailed] = useState<string | undefined>(undefined);
  if (failed === src)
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
      src={src}
      className={className}
      onError={(event) => {
        setFailed(src);
        onError?.(event);
      }}
    />
  );
}
