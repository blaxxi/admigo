import { Combobox } from "@base-ui/react/combobox";
import { Search01Icon, Tick02Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { VocabularyItem } from "@/shared/lib";
import { FIELD_SURFACE } from "./field-surface";
import { PageTurner } from "./page-turner";
import type { PageTurnerProps } from "./page-turner";

export interface SearchSelectItem extends VocabularyItem {
  readonly disabled?: boolean;
}

export interface SearchSelectProps {
  readonly id?: string;
  readonly items: readonly SearchSelectItem[];
  readonly value: string | undefined;
  readonly searchLabel: string;
  readonly compact: boolean;
  readonly invalid?: boolean;
  readonly describedBy?: string | undefined;
  readonly onChange: (value: string) => void;
  readonly onBlur?: () => void;
  readonly mark?: (value: string) => ReactNode;
  readonly placeholder?: string;
  readonly onSearch?: (term: string) => void;
  readonly more?: () => void;
  readonly pager?: Omit<PageTurnerProps, "slot" | "className">;
}

const HEADER_CLEARANCE = 52;
const EDGE = 8;
const SHOWN_LIMIT = 200;

function matches(item: VocabularyItem, query: string): boolean {
  const words = query.trim().toLocaleLowerCase().split(/\s+/u);
  return words.every((word) => item.keywords.includes(word));
}

export function SearchSelect({
  id,
  items,
  value,
  searchLabel,
  compact,
  invalid,
  describedBy,
  onChange,
  onBlur,
  mark,
  placeholder,
  onSearch,
  more,
  pager,
}: SearchSelectProps): ReactElement {
  const { t } = useTranslation();
  const [held, setHeld] = useState<SearchSelectItem | null>(null);
  const selected =
    items.find((item) => item.value === value) ?? (held?.value === value ? held : null);
  return (
    <Combobox.Root
      items={items}
      value={selected}
      limit={SHOWN_LIMIT}
      itemToStringLabel={(item: VocabularyItem) => item.label}
      isItemEqualToValue={(left: VocabularyItem, right: VocabularyItem) =>
        left.value === right.value
      }
      filter={
        onSearch === undefined
          ? (item: VocabularyItem, query: string) => matches(item, query)
          : null
      }
      {...(onSearch === undefined ? {} : { onInputValueChange: (term: string) => onSearch(term) })}
      onValueChange={(next: VocabularyItem | null) => {
        if (next === null) return;
        setHeld(next);
        onChange(next.value);
      }}
      onOpenChange={(open) => {
        if (!open) onBlur?.();
      }}
    >
      <Combobox.Trigger
        id={id}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        data-slot="search-select"
        className={cn(
          FIELD_SURFACE,
          "flex w-full min-w-0 items-center gap-2 px-2.5 text-start text-sm text-text-strong outline-none",
          compact ? "h-(--control-h)" : "h-(--field-h)",
        )}
      >
        {selected === null || mark === undefined ? null : mark(selected.value)}
        <span className="min-w-0 truncate">
          {selected?.label ?? (
            <span className="text-text-tertiary">{placeholder ?? t(($) => $.form.choose)}</span>
          )}
        </span>
        {selected === null ? null : (
          <span className="min-w-0 truncate text-xs text-text-secondary tabular-nums">
            {selected.hint}
          </span>
        )}
        <HugeiconsIcon
          data-slot="chevron"
          icon={UnfoldMoreIcon}
          strokeWidth={1.5}
          className="ms-auto size-3 shrink-0 text-icon"
        />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={{ top: HEADER_CLEARANCE, bottom: EDGE, left: EDGE, right: EDGE }}
          className="isolate z-50"
        >
          <Combobox.Popup
            data-slot="combobox-content"
            className="flex max-h-[min(360px,var(--available-height))] w-(--anchor-width) min-w-72 max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-pop outline-none"
          >
            <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-border px-2.5">
              <HugeiconsIcon
                icon={Search01Icon}
                strokeWidth={1.5}
                className="size-3.5 shrink-0 text-icon"
              />
              <Combobox.Input
                aria-label={searchLabel}
                placeholder={searchLabel}
                className="min-w-0 flex-1 bg-transparent text-sm text-text-strong outline-none placeholder:text-text-tertiary"
              />
            </div>
            <Combobox.Empty className="px-3 py-2 text-sm text-text-secondary empty:hidden">
              {t(($) => $.filters.empty)}
            </Combobox.Empty>
            <Combobox.List className="max-h-80 min-h-0 overflow-y-auto overscroll-contain p-1">
              {(item: SearchSelectItem) => (
                <Combobox.Item
                  key={item.value}
                  value={item}
                  disabled={item.disabled === true}
                  className={cn(
                    "grid h-8 cursor-default items-center gap-2 rounded-md px-2 text-sm text-text outline-none transition-colors duration-instant data-highlighted:bg-fill-subtle data-disabled:cursor-not-allowed data-disabled:text-text-tertiary",
                    mark === undefined
                      ? "grid-cols-[minmax(0,1fr)_auto_16px]"
                      : "grid-cols-[20px_minmax(0,1fr)_auto_16px]",
                  )}
                >
                  {mark === undefined ? null : mark(item.value)}
                  <span className="truncate">{item.label}</span>
                  <span className="max-w-40 truncate text-xs text-text-secondary tabular-nums">
                    {item.hint}
                  </span>
                  <Combobox.ItemIndicator className="flex size-4 items-center justify-center text-text-strong">
                    <HugeiconsIcon icon={Tick02Icon} strokeWidth={1.5} className="size-3.5" />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
            {pager === undefined ? null : (
              <PageTurner
                {...pager}
                slot="search-select-pager"
                className="shrink-0 border-t border-border p-1"
              />
            )}
            {more === undefined ? null : (
              <div className="shrink-0 border-t border-border p-1">
                <button
                  type="button"
                  onClick={more}
                  className="flex h-8 w-full items-center justify-center rounded-md px-2 text-sm text-text-secondary outline-none transition-colors duration-instant hover:bg-fill-subtle hover:text-text-strong focus-visible:focus-ring"
                >
                  {t(($) => $.form.moreOptions)}
                </button>
              </div>
            )}
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
