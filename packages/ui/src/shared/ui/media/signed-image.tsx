import { cn } from "cn";
import { get } from "es-toolkit/compat";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useEndpoint } from "@/shared/api";
import type { EndpointInput } from "@/shared/api";
import { Button, Skeleton } from "@/shared/ui/shadcn";

export interface SignedImageProps {
  readonly operation: string;
  readonly input?: EndpointInput;
  readonly path?: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
  readonly onLoad?: () => void;
  readonly className?: string;
}

function urlAt(answer: unknown, path: string | undefined): string | undefined {
  const value: unknown = path === undefined ? answer : get(answer, path);
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function SignedImage({
  operation,
  input = {},
  path,
  alt,
  width,
  height,
  onLoad,
  className,
}: SignedImageProps): ReactElement {
  const { t } = useTranslation();
  const grant = useEndpoint(operation, input);
  const url = urlAt(grant.data, path);
  const [retried, setRetried] = useState(false);
  const [broken, setBroken] = useState<string | undefined>(undefined);
  const frame = cn(
    "relative flex w-full items-center justify-center overflow-hidden rounded-md bg-fill-subtle",
    className,
  );
  const ratio = { aspectRatio: `${String(width)} / ${String(height)}` };
  if (grant.status === "error" || (broken !== undefined && broken === url))
    return (
      <div data-slot="signed-image" data-state="failed" className={frame} style={ratio}>
        <div className="flex flex-col items-center gap-2 text-sm text-text-secondary">
          <span>{t(($) => $.blocks.image.failed)}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setBroken(undefined);
              grant.refetch();
            }}
          >
            {t(($) => $.blocks.image.refresh)}
          </Button>
        </div>
      </div>
    );
  if (url === undefined)
    return (
      <Skeleton
        data-slot="signed-image"
        aria-busy
        className={cn("w-full rounded-md", className)}
        style={ratio}
      />
    );
  return (
    <div data-slot="signed-image" className={frame} style={ratio}>
      <img
        key={`${url}#${String(grant.updatedAt)}`}
        src={url}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        className="size-full object-contain"
        {...(onLoad === undefined ? {} : { onLoad: () => onLoad() })}
        onError={() => {
          if (retried) {
            setBroken(url);
            return;
          }
          setRetried(true);
          grant.refetch();
        }}
      />
    </div>
  );
}
