import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { storedSetting, useStoredSetting } from "@/shared/lib";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/ui/shadcn/collapsible";

export interface DisclosureProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly remember?: string;
  readonly className?: string;
}

const STATES = ["open", "closed"] as const;
const stores = new Map<string, ReturnType<typeof storedSetting<(typeof STATES)[number]>>>();

function storeOf(key: string) {
  const known = stores.get(key);
  if (known !== undefined) return known;
  const created = storedSetting(`admigo:disclosure:${key}`, STATES);
  stores.set(key, created);
  return created;
}

const NO_STORE = storedSetting("admigo:disclosure", STATES);

export function Disclosure({
  title,
  description,
  actions,
  children,
  open,
  defaultOpen = false,
  onOpenChange,
  remember,
  className,
}: DisclosureProps): ReactElement {
  const store = remember === undefined ? NO_STORE : storeOf(remember);
  const [local, setLocal] = useState(defaultOpen);
  const stored = useStoredSetting(store, local ? "open" : "closed");
  const remembered = remember === undefined ? local : stored === "open";
  const shown = open ?? remembered;
  const change = (next: boolean) => {
    if (remember !== undefined) store.write(next ? "open" : "closed");
    setLocal(next);
    onOpenChange?.(next);
  };
  return (
    <Collapsible
      open={shown}
      onOpenChange={change}
      data-slot="disclosure"
      className={cn("flex flex-col", className)}
    >
      <div data-slot="disclosure-header" className="flex min-h-8 items-center gap-2">
        <CollapsibleTrigger
          data-slot="disclosure-trigger"
          className="group/disclosure -ms-1 flex min-w-0 items-center gap-1.5 rounded-md px-1 py-1 text-start text-sm font-medium text-text-strong outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring"
        >
          <HugeiconsIcon
            data-slot="disclosure-chevron"
            icon={ArrowRight01Icon}
            strokeWidth={1.5}
            className="size-3.5 shrink-0 text-icon transition-transform duration-fast group-aria-expanded/disclosure:rotate-90 motion-reduce:transition-none rtl:-scale-x-100"
          />
          <span className="truncate">{title}</span>
        </CollapsibleTrigger>
        {actions === undefined ? null : (
          <div data-slot="disclosure-actions" className="ms-auto flex items-center gap-2">
            {actions}
          </div>
        )}
      </div>
      {description === undefined ? null : (
        <p data-slot="disclosure-description" className="ps-6 text-xs text-text-secondary">
          {description}
        </p>
      )}
      <CollapsibleContent
        data-slot="disclosure-content"
        className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-base ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none"
      >
        <div className="pt-2">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
