import { useState } from "react";
import type { ReactNode } from "react";
import { useSettings } from "@/shared/config";
import { faviconUrl } from "../model/site";

const failed = new Set<string>();

export interface SiteIconProps {
  readonly domain: string;
  readonly fallback?: ReactNode;
}

export function SiteIcon({ domain, fallback = null }: SiteIconProps): ReactNode {
  const { favicons } = useSettings();
  const source = faviconUrl(favicons, domain);
  const [errored, setErrored] = useState<string | undefined>(undefined);
  if (source === undefined || errored === source || failed.has(source)) return fallback;
  return (
    <img
      data-slot="site-icon"
      src={source}
      alt=""
      aria-hidden
      width={12}
      height={12}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="size-3 shrink-0 rounded-xs object-contain"
      onError={() => {
        failed.add(source);
        setErrored(source);
      }}
    />
  );
}
