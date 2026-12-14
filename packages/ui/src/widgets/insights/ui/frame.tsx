import { cn } from "cn";
import { createContext, isValidElement, use, useId } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CountBadge } from "@/shared/ui/data";
import { Skeleton } from "@/shared/ui/shadcn";
import { Contained } from "@/shared/ui/states";

export interface WidgetChrome {
  readonly className?: string;
  readonly actions?: ReactNode;
  readonly empty?: ReactNode;
}

const ChromeContext = createContext<WidgetChrome>({});
const OmitContext = createContext(false);

export function OmitUnsupported({ children }: { readonly children: ReactNode }): ReactElement {
  return <OmitContext value>{children}</OmitContext>;
}

export function Chrome({
  chrome,
  children,
}: {
  readonly chrome: WidgetChrome;
  readonly children: ReactNode;
}): ReactElement {
  return <ChromeContext value={chrome}>{children}</ChromeContext>;
}

export function splitChrome<T extends WidgetChrome>(
  props: T,
): readonly [WidgetChrome, Omit<T, keyof WidgetChrome>] {
  const { className, actions, empty, ...rest } = props;
  return [
    {
      ...(className === undefined ? {} : { className }),
      ...(actions === undefined ? {} : { actions }),
      ...(empty === undefined ? {} : { empty }),
    },
    rest,
  ];
}

export function useChrome(): WidgetChrome {
  return use(ChromeContext);
}

export function WidgetFrame({
  title,
  description,
  aside,
  slot,
  fill = false,
  heading = true,
  count,
  footer,
  children,
}: {
  readonly title: string;
  readonly description?: string;
  readonly aside?: ReactNode;
  readonly slot: string;
  readonly fill?: boolean;
  readonly heading?: boolean;
  readonly count?: number;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  const { className, actions } = useChrome();
  const describedBy = useId();
  const described = description !== undefined && description !== "";
  return (
    <section
      data-slot={slot}
      aria-label={title}
      aria-describedby={described ? describedBy : undefined}
      className={cn(
        "min-w-0",
        fill &&
          "min-[1100px]:[[data-slot=dashboard-cell]:not(:only-child)>&]:min-h-72 min-[1100px]:[[data-slot=dashboard-cell]:not(:only-child)>&]:[contain:size]",
        className,
      )}
    >
      <div data-panel className={cn("flex min-w-0 flex-col gap-3", fill && "h-full")}>
        {heading ? (
          <header className="flex min-h-7 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="max-w-full shrink-0 truncate text-base font-semibold text-text-strong">
              {title}
            </h2>
            {count === undefined ? null : <CountBadge value={count} />}
            {aside === undefined && actions === undefined ? null : (
              <span className="ms-auto flex max-w-full shrink-0 flex-wrap items-center gap-2">
                {actions}
                {aside}
              </span>
            )}
            {described ? (
              <p
                id={describedBy}
                data-slot="widget-description"
                className="basis-full text-xs text-text-secondary"
              >
                {description}
              </p>
            ) : null}
          </header>
        ) : actions === undefined && aside === undefined ? null : (
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            {actions}
            {aside}
          </div>
        )}
        <Contained>{children}</Contained>
        {footer === undefined ? null : (
          <footer data-slot="widget-footer" className="flex min-w-0 items-center">
            {footer}
          </footer>
        )}
      </div>
    </section>
  );
}

export function RowsPending({ rows }: { readonly rows: number }): ReactElement {
  const { t } = useTranslation();
  return (
    <div aria-busy className="flex flex-col gap-2">
      <span className="sr-only">{t(($) => $.states.loading.announcement)}</span>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-6 w-full" />
      ))}
    </div>
  );
}

export function Quiet({ children }: { readonly children: ReactNode }): ReactNode {
  const { empty } = useChrome();
  if (empty !== undefined) return empty;
  return isValidElement(children) ? (
    children
  ) : (
    <p className="py-2 text-sm text-text-secondary">{children}</p>
  );
}

export function Unsupported({
  title,
  slot,
}: {
  readonly title: string;
  readonly slot?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const { className } = useChrome();
  const omit = use(OmitContext);
  if (omit) return null;
  const message = (
    <p data-slot="widget-unsupported" className="text-sm text-text-secondary">
      {t(($) => $.widgets.unsupported)}
    </p>
  );
  if (slot !== undefined) {
    return (
      <WidgetFrame title={title} slot={slot}>
        {message}
      </WidgetFrame>
    );
  }
  return (
    <div data-slot="tile" className={cn("flex min-w-0 flex-col gap-2", className)}>
      <span className="min-w-0 text-xs font-medium text-text-secondary trim-cap">{title}</span>
      {message}
    </div>
  );
}
