import {
  ArrowDown01Icon,
  Calendar03Icon,
  ChartLineData01Icon,
  ContactBookIcon,
  GridViewIcon,
  InboxIcon,
  KanbanIcon,
  LayoutTable01Icon,
  LayoutThreeColumnIcon,
  ListViewIcon,
  MapsIcon,
  SlidersHorizontalIcon,
  TimelineIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { IconSvgElement } from "@hugeicons/react";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { LAYOUT_KEYS } from "@/shared/config";
import type { ListArchetype } from "@/shared/config";
import { FIELD_SURFACE, SegmentThumb } from "@/shared/ui/data";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Kbd,
  KbdGroup,
  ToggleGroup,
  ToggleGroupItem,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/shadcn";

const ICONS: Readonly<Record<ListArchetype, IconSvgElement>> = {
  table: LayoutTable01Icon,
  board: KanbanIcon,
  gallery: GridViewIcon,
  calendar: Calendar03Icon,
  timeline: TimelineIcon,
  map: MapsIcon,
  feed: InboxIcon,
  directory: ContactBookIcon,
  lookup: ListViewIcon,
  chart: ChartLineData01Icon,
  settings: SlidersHorizontalIcon,
};

export interface LayoutChoice {
  readonly archetypes: readonly ListArchetype[];
  readonly current: ListArchetype;
  readonly fields: readonly { readonly name: string; readonly label: string }[];
  readonly board: string | undefined;
  readonly onChange: (archetype: ListArchetype, field?: string) => void;
}

export function useLayoutHotkeys(layout: LayoutChoice | undefined): void {
  useHotkeys(
    layout === undefined || layout.archetypes.length < 2
      ? []
      : layout.archetypes.map((archetype) => ({
          hotkey: [...LAYOUT_KEYS[archetype]],
          callback: () => layout.onChange(archetype),
        })),
  );
}

function Segment({
  value,
  icon,
  label,
  hint,
  keys,
  folded,
}: {
  readonly folded: boolean;
  readonly value: string;
  readonly icon: IconSvgElement;
  readonly label: string;
  readonly hint: string;
  readonly keys: readonly string[];
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ToggleGroupItem
            value={value}
            aria-keyshortcuts={keys.join("+")}
            data-folded={folded ? "" : undefined}
            className={cn(
              "relative h-full gap-1.5 rounded-sm px-2 text-sm text-text-secondary transition-colors duration-fast hover:bg-transparent hover:text-text-strong aria-pressed:bg-transparent aria-pressed:text-text-strong toolbar-compact:aspect-square toolbar-compact:px-0",
              folded && "aspect-square px-0 toolbar-spacious:aspect-auto toolbar-spacious:px-2",
            )}
          />
        }
      >
        <HugeiconsIcon icon={icon} strokeWidth={1.5} className="size-3.5" />
        <span
          data-toolbar-label={folded ? undefined : ""}
          data-view-label
          className={cn(
            "toolbar-compact:sr-only",
            folded && "sr-only toolbar-spacious:not-sr-only",
          )}
        >
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        <span>{hint}</span>
        <KbdGroup>
          {keys.map((key) => (
            <Kbd key={key}>{key}</Kbd>
          ))}
        </KbdGroup>
      </TooltipContent>
    </Tooltip>
  );
}

function GroupBy({ layout }: { readonly layout: LayoutChoice }): ReactElement | null {
  const { t } = useTranslation();
  const current = layout.fields.find((field) => field.name === layout.board);
  if (layout.current !== "board" || current === undefined || layout.fields.length < 2) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={t(($) => $.list.boardBy, { field: current.label })}
            className="toolbar-compact:px-1.5"
          />
        }
      >
        <HugeiconsIcon
          icon={LayoutThreeColumnIcon}
          strokeWidth={1.5}
          className="size-3.5 toolbar-roomy:hidden"
        />
        <span data-toolbar-label className="toolbar-compact:sr-only">
          {t(($) => $.list.boardBy, { field: current.label })}
        </span>
        <HugeiconsIcon
          data-slot="chevron"
          icon={ArrowDown01Icon}
          strokeWidth={1.5}
          className="size-3 @max-[26rem]/toolbar:hidden"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t(($) => $.list.boardColumns)}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={layout.board}
            onValueChange={(value) => layout.onChange("board", String(value))}
          >
            {layout.fields.map((field) => (
              <DropdownMenuRadioItem key={field.name} value={field.name}>
                {field.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ViewSwitcher({ layout }: { readonly layout: LayoutChoice }): ReactElement | null {
  const { t } = useTranslation();
  const only = layout.fields.length === 1 ? layout.fields[0] : undefined;
  if (layout.archetypes.length < 2) return null;
  return (
    <div data-slot="view-switcher" className="flex shrink-0 items-center gap-1">
      <ToggleGroup
        aria-label={t(($) => $.list.layout)}
        value={[layout.current]}
        onValueChange={(next) => {
          const picked = layout.archetypes.find((archetype) => archetype === next.at(-1));
          if (picked === undefined || picked === layout.current) return;
          layout.onChange(picked);
        }}
        spacing={0.5}
        className={cn(FIELD_SURFACE, "relative h-(--control-h) px-0.5 py-px")}
      >
        <SegmentThumb className="rounded-sm bg-fill" />
        {layout.archetypes.map((archetype) => (
          <Segment
            key={archetype}
            value={archetype}
            icon={ICONS[archetype]}
            label={t(($) => $.views.archetype[archetype])}
            hint={
              archetype === "board" && only !== undefined
                ? t(($) => $.list.boardWith, { field: only.label })
                : t(($) => $.views.archetype[archetype])
            }
            keys={LAYOUT_KEYS[archetype]}
            folded={layout.archetypes.length > 2 && archetype !== layout.current}
          />
        ))}
      </ToggleGroup>
      <GroupBy layout={layout} />
    </div>
  );
}
