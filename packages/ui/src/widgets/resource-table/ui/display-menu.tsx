import { Cancel01Icon, PreferenceHorizontalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { choosesPageSize, firstPage } from "@/entities/resource";
import { useFormat } from "@/shared/i18n";
import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn";
import { CountBadge } from "@/shared/ui/data";
import type { TableModel } from "../model/use-table-model";

const PAGE_SIZES = [25, 50, 100] as const;
const NO_GROUP = "";
const NO_TRANSLATIONS = "";

function translationSets(
  available: TableModel["available"],
): ReadonlyMap<string, readonly string[]> {
  const sets = new Map<string, string[]>();
  for (const column of available) {
    if (column.locale === undefined) continue;
    sets.set(column.field.name, [...(sets.get(column.field.name) ?? []), column.id]);
  }
  return sets;
}

function ColumnItem({
  model,
  column,
  shown,
  cramped,
  primary,
}: {
  readonly model: TableModel;
  readonly column: TableModel["available"][number];
  readonly shown: boolean;
  readonly cramped: boolean;
  readonly primary: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { preferred } = model;
  const sparse = model.sparse.has(column.id);
  const pinned = model.settings.pinned ?? [];
  return (
    <DropdownMenuCheckboxItem
      checked={shown && !sparse && !cramped}
      disabled={primary}
      closeOnClick={false}
      onCheckedChange={(on) =>
        cramped
          ? model.update({
              pinned: [...pinned.filter((id) => id !== column.id), column.id],
            })
          : model.update({
              shown: on
                ? preferred.includes(column.id)
                  ? preferred
                  : [...preferred, column.id]
                : preferred.filter((id) => id !== column.id),
              pinned: on
                ? [...pinned.filter((id) => id !== column.id), column.id]
                : pinned.filter((id) => id !== column.id),
            })
      }
    >
      <span className="min-w-0 flex-1 truncate">{model.label(column)}</span>{" "}
      {sparse || cramped ? (
        <span className="shrink-0 text-xs text-text-tertiary">
          {sparse ? t(($) => $.list.hiddenEmpty) : t(($) => $.list.hiddenNoRoom)}
        </span>
      ) : null}
    </DropdownMenuCheckboxItem>
  );
}

export function DisplayMenu({
  model,
  board = false,
}: {
  readonly model: TableModel;
  readonly board?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const { state, available, preferred, settings } = model;
  const crowded = board ? [] : model.crowded;
  const page = state.query.page;
  const groupable = available.filter((column) => column.kind === "status" || column.kind === "tag");
  const shown = new Set(preferred);
  const primary = preferred[0];
  const translations = translationSets(available);
  const translating =
    [...translations].find(
      ([, ids]) =>
        preferred.length === ids.length + 1 &&
        ids.every((id, index) => preferred[index + 1] === id),
    )?.[0] ?? NO_TRANSLATIONS;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={
              crowded.length === 0
                ? t(($) => $.list.display)
                : t(($) => $.list.displayCrowded, { count: crowded.length })
            }
            {...(crowded.length === 0
              ? {}
              : { title: t(($) => $.list.hiddenToFit, { count: crowded.length }) })}
          />
        }
      >
        <HugeiconsIcon icon={PreferenceHorizontalIcon} strokeWidth={1.5} />
        <span aria-hidden data-toolbar-label className="toolbar-compact:sr-only">
          {t(($) => $.list.display)}
        </span>
        {crowded.length === 0 ? null : <CountBadge value={crowded.length} prefix="+" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {board ? t(($) => $.list.cardProperties) : t(($) => $.list.columns)}
          </DropdownMenuLabel>
          {available
            .filter((column) => column.locale === undefined || shown.has(column.id))
            .map((column) => (
              <ColumnItem
                key={column.id}
                model={model}
                column={column}
                shown={shown.has(column.id)}
                cramped={crowded.includes(column.id)}
                primary={column.id === primary}
              />
            ))}
        </DropdownMenuGroup>
        {translations.size === 0 || board || primary === undefined ? null : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t(($) => $.list.translations)}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={translating}
                onValueChange={(value) => {
                  const ids = translations.get(String(value));
                  model.update({
                    shown: ids === undefined ? undefined : [primary, ...ids],
                    pinned: [],
                  });
                }}
              >
                <DropdownMenuRadioItem value={NO_TRANSLATIONS}>
                  {t(($) => $.list.translationsOff)}
                </DropdownMenuRadioItem>
                {[...translations.keys()].map((name) => {
                  const field = available.find((column) => column.id === name);
                  return field === undefined ? null : (
                    <DropdownMenuRadioItem key={name} value={name}>
                      {model.label(field)}
                    </DropdownMenuRadioItem>
                  );
                })}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </>
        )}
        {groupable.length === 0 || board ? null : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t(($) => $.list.groupBy)}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={settings.groupBy ?? NO_GROUP}
                onValueChange={(value) =>
                  model.update({ groupBy: value === NO_GROUP ? undefined : String(value) })
                }
              >
                <DropdownMenuRadioItem value={NO_GROUP}>
                  {t(($) => $.list.noGrouping)}
                </DropdownMenuRadioItem>
                {groupable.map((column) => (
                  <DropdownMenuRadioItem key={column.id} value={column.id}>
                    {model.label(column)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </>
        )}
        {page.kind !== "offset" || board || !choosesPageSize(model.resource.def) ? null : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t(($) => $.list.rowsPerPage)}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={String(page.perPage)}
                onValueChange={(value) =>
                  state.setQuery({
                    ...state.query,
                    page: { ...firstPage(page), kind: "offset", page: 1, perPage: Number(value) },
                  })
                }
              >
                {PAGE_SIZES.map((size) => (
                  <DropdownMenuRadioItem key={size} value={String(size)}>
                    {format.number(size)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BulkBar({
  model,
  count,
  children,
}: {
  readonly model: TableModel;
  readonly count?: number;
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div data-slot="bulk-bar" className="flex items-center gap-(--gap-controls)">
      <span role="status" className="px-2 text-sm font-medium text-text-strong tabular-nums">
        {count === undefined
          ? t(($) => $.list.selected, { count: model.selected.size })
          : t(($) => $.list.allSelected, { count })}
      </span>
      {children}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t(($) => $.list.clearSelection)}
        onClick={() => model.setSelected(new Set())}
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
      </Button>
    </div>
  );
}
