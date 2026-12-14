import { cn } from "cn";
import { createContext, useCallback, useContext } from "react";
import type { ReactElement, ReactNode, RefCallback } from "react";

const InRow = createContext(false);

export const FORM_ROW = "flex flex-wrap items-start gap-x-3 gap-y-2";

const LABEL = '[data-slot="field-label"]:not(.sr-only)';

export function RowScope({ children }: { readonly children: ReactNode }): ReactElement {
  return <InRow value>{children}</InRow>;
}

export function useInRow(): boolean {
  return useContext(InRow);
}

function labeled(item: Element): boolean {
  return item.querySelector(LABEL) !== null;
}

function lineOf(item: HTMLElement): number {
  return Math.round(
    item.getBoundingClientRect().top - Number.parseFloat(getComputedStyle(item).marginBlockStart),
  );
}

function place(row: HTMLElement): void {
  const items = [...row.children].filter(
    (item): item is HTMLElement => item instanceof HTMLElement && item.dataset.rowSpan !== "full",
  );
  for (const line of Map.groupBy(items, lineOf).values()) {
    const pushed = line.some(labeled);
    for (const item of line) item.toggleAttribute("data-row-push", pushed && !labeled(item));
  }
}

export function useRowLines(): RefCallback<HTMLElement> {
  return useCallback((row: HTMLElement | null) => {
    if (row === null) return undefined;
    const update = (): void => place(row);
    const sizes = new ResizeObserver(update);
    const watch = (): void => {
      sizes.disconnect();
      sizes.observe(row);
      for (const child of row.children) sizes.observe(child);
    };
    const changes = new MutationObserver(() => {
      watch();
      update();
    });
    changes.observe(row, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    watch();
    update();
    return () => {
      sizes.disconnect();
      changes.disconnect();
    };
  }, []);
}

export interface FormRowProps {
  readonly children: ReactNode;
  readonly label?: string;
  readonly className?: string;
}

export function FormRow({ children, label, className }: FormRowProps): ReactElement {
  const lines = useRowLines();
  return (
    <div
      ref={lines}
      role={label === undefined ? undefined : "group"}
      aria-label={label}
      data-slot="form-row"
      className={cn(FORM_ROW, className)}
    >
      <RowScope>{children}</RowScope>
    </div>
  );
}
