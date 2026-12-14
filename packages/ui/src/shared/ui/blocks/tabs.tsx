import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useLayoutEffect, useRef, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { CountBadge } from "@/shared/ui/data";
import {
  Tabs as TabsRoot,
  TabsContent,
  TabsList,
  TabsTrigger,
  tabsListVariants,
} from "@/shared/ui/shadcn";

export interface TabItem {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
  readonly href?: string;
  readonly disabled?: boolean;
}

export interface TabsProps {
  readonly label: string;
  readonly items: readonly TabItem[];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly children?: (value: string) => ReactNode;
  readonly className?: string;
}

const LIST =
  "h-auto min-h-8 max-w-full flex-nowrap items-stretch justify-start gap-x-4 overflow-x-auto overflow-y-hidden border-b border-border p-0 [scrollbar-width:none]";
const TAB =
  "h-8 flex-none px-0 group-data-horizontal/tabs:after:bottom-0 *:data-[slot=count-badge]:-me-1";
const LINK =
  "relative inline-flex h-8 flex-none items-center gap-1.5 rounded-sm text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors duration-instant hover:text-foreground focus-visible:focus-ring aria-[current=page]:text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-foreground after:opacity-0 aria-[current=page]:after:opacity-100 *:data-[slot=count-badge]:-me-1";

const ACTIVE = '[role="tab"][aria-selected="true"], [aria-current="page"]';

function revealActive(strip: HTMLElement): void {
  const active = strip.querySelector(ACTIVE);
  if (active === null) return;
  const box = strip.getBoundingClientRect();
  const tab = active.getBoundingClientRect();
  const before = tab.left - box.left;
  const after = tab.right - box.right;
  if (before < 0) strip.scrollLeft += before;
  else if (after > 0) strip.scrollLeft += Math.min(after, before);
}

function useActiveInView<T extends HTMLElement>(items: readonly TabItem[]) {
  const ref = useRef<T>(null);
  const keys = items.map((item) => item.value).join("\n");
  useLayoutEffect(() => {
    const strip = ref.current;
    if (strip === null || keys === "") return undefined;
    const observer = new ResizeObserver(() => revealActive(strip));
    observer.observe(strip);
    for (const tab of strip.children) observer.observe(tab);
    return () => observer.disconnect();
  }, [keys]);
  return ref;
}

export function TabStrip({
  label,
  items,
  className,
}: {
  readonly label: string;
  readonly items: readonly TabItem[];
  readonly className?: string;
}): ReactElement {
  const ref = useActiveInView<HTMLDivElement>(items);
  return (
    <TabsList ref={ref} variant="line" aria-label={label} className={cn(LIST, "w-full", className)}>
      {items.map((item) => (
        <TabsTrigger
          key={item.value}
          value={item.value}
          {...(item.disabled === true ? { disabled: true } : {})}
          className={TAB}
        >
          {item.label}
          <Count value={item.count} />
        </TabsTrigger>
      ))}
    </TabsList>
  );
}

function Count({ value }: { readonly value: number | undefined }): ReactNode {
  return value === undefined ? null : <CountBadge value={value} />;
}

export function Tabs({
  label,
  items,
  value,
  defaultValue,
  onValueChange,
  children,
  className,
}: TabsProps): ReactElement {
  const [own, setOwn] = useState(defaultValue ?? items[0]?.value ?? "");
  const nav = useActiveInView<HTMLElement>(items);
  const current = value ?? own;
  if (items.some((item) => item.href !== undefined)) {
    return (
      <nav
        ref={nav}
        data-slot="tabs-nav"
        aria-label={label}
        className={cn(tabsListVariants({ variant: "line" }), LIST, "w-full", className)}
      >
        {items.map((item) => (
          <Link
            key={item.value}
            to={item.href ?? "."}
            aria-current={item.value === current ? "page" : undefined}
            className={LINK}
          >
            {item.label}
            <Count value={item.count} />
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <TabsRoot
      value={current}
      onValueChange={(next) => {
        setOwn(String(next));
        onValueChange?.(String(next));
      }}
      className={cn("min-w-0", className)}
    >
      <TabStrip label={label} items={items} />
      {children === undefined ? null : (
        <TabsContent value={current} className="pt-2">
          {children(current)}
        </TabsContent>
      )}
    </TabsRoot>
  );
}
