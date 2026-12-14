import { cn } from "cn";
import type { ReactElement } from "react";
import { useSettings } from "@/shared/config";
import type { ListBannerRule, MetaTone, MetricFilter } from "@/shared/config";
import { Callout } from "@/shared/ui/blocks";
import type { CalloutTone } from "@/shared/ui/blocks";
import { useListMeta } from "../model/use-list-meta";

export interface ListBannerProps {
  readonly resource: string;
  readonly banner?: ListBannerRule;
  readonly filters?: readonly MetricFilter[];
  readonly search?: string;
  readonly className?: string;
}

const TONE = {
  info: "info",
  success: "positive",
  warning: "warning",
  error: "danger",
} as const satisfies Readonly<Record<MetaTone, CalloutTone>>;

export function ListBanner({ banner, ...props }: ListBannerProps): ReactElement | null {
  const { banners } = useSettings();
  const rule = banner ?? banners?.[props.resource];
  return rule === undefined ? null : <Banner rule={rule} {...props} />;
}

function Banner({
  rule,
  resource,
  filters,
  search,
  className,
}: Omit<ListBannerProps, "banner"> & { readonly rule: ListBannerRule }): ReactElement | null {
  const { meta, status } = useListMeta(resource, {
    ...(filters === undefined ? {} : { filters }),
    ...(search === undefined ? {} : { search }),
  });
  const content = status === "ready" ? rule(meta) : undefined;
  if (content === undefined) return null;
  return (
    <div data-slot="list-banner" data-tone={content.tone}>
      <Callout
        tone={TONE[content.tone]}
        title={content.title}
        className={cn("rounded-none border-x-0 border-t-0 px-(--gutter)", className)}
        {...(content.description === undefined ? {} : { children: content.description })}
        {...(content.action === undefined ? {} : { action: content.action })}
      />
    </div>
  );
}
