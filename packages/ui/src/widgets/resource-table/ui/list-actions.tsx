import {
  MoreHorizontalIcon,
  PlusSignIcon,
  Search01Icon,
  SidebarRightIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  QuickCreate,
  useAfterSave,
  useSmallCreateForm,
  ListPlacedActions,
  useListPlacement,
} from "@/features/edit-record";
import { useCreateCopy, Denied, routeSearch, usePermissions } from "@/entities/resource";
import { CREATE_PARAM, ROUTE_PATHS, useSettings } from "@/shared/config";
import type { CreateFormSlot, FormValues } from "@/shared/config";
import { Dialog } from "@/shared/ui/blocks";
import { useLabel } from "@/shared/i18n";
import {
  Button,
  buttonVariants,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/shadcn";
import type { TableModel } from "../model/use-table-model";
import { DisplayMenu } from "./display-menu";
import { ViewSwitcher } from "./view-switcher";
import type { LayoutChoice } from "./view-switcher";
import { ListSearch, SortMenu } from "./list-toolbar";
import { searchable } from "../model/searchable";
import { RefreshButton } from "@/features/auto-refresh";

function useFilterValues(filters: TableModel["state"]["query"]["filters"]): FormValues | undefined {
  return useMemo(() => {
    const pairs = filters.flatMap((filter) =>
      filter.op === "eq" ? [[filter.field, filter.value] as const] : [],
    );
    return pairs.length === 0 ? undefined : Object.fromEntries(pairs);
  }, [filters]);
}

function useCreateOpen(): readonly [boolean, (open: boolean) => void] {
  const navigate = useNavigate();
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  const asked = new URLSearchParams(searchStr).has(CREATE_PARAM);
  const [open, setOpen] = useState(false);
  return [
    open || asked,
    (next) => {
      setOpen(next);
      if (next || !asked) return;
      const params = new URLSearchParams(searchStr);
      params.delete(CREATE_PARAM);
      void navigate({ to: ".", search: routeSearch(params), replace: true });
    },
  ];
}

function CustomCreate({
  model,
  slot,
  open,
  onOpenChange,
}: {
  readonly model: TableModel;
  readonly slot: CreateFormSlot;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}): ReactElement {
  const labels = useCreateCopy(model.resource.def);
  const { filters } = model.state.query;
  const values = useFilterValues(filters);
  return (
    <div data-slot="new-record" className="flex items-center">
      <Button size="sm" aria-label={labels.label} onClick={() => onOpenChange(true)}>
        <HugeiconsIcon icon={PlusSignIcon} strokeWidth={1.5} />
        <span aria-hidden className="max-sm:hidden">
          {labels.label}
        </span>
      </Button>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={labels.title}
        {...(labels.description === undefined ? {} : { description: labels.description })}
      >
        {open
          ? slot.render({ filters, values: values ?? {}, close: () => onOpenChange(false) })
          : null}
      </Dialog>
    </div>
  );
}

function NewButton({ model }: { readonly model: TableModel }): ReactElement | null {
  const { t } = useTranslation();
  const { resource } = model;
  const labels = useCreateCopy(resource.def);
  const after = useAfterSave(resource.def);
  const [quick, setQuick] = useCreateOpen();
  const small = useSmallCreateForm(resource);
  const { create } = usePermissions(resource);
  const flow = useSettings().forms?.[resource.def.name]?.create;
  const values = useFilterValues(model.state.query.filters);
  if (!resource.def.operations.create) return null;
  if (!create.allowed)
    return (
      <Denied reason={create.reason}>
        <Button size="sm" disabled aria-label={labels.label}>
          <HugeiconsIcon icon={PlusSignIcon} strokeWidth={1.5} />
          <span aria-hidden className="max-sm:hidden">
            {labels.label}
          </span>
        </Button>
      </Denied>
    );
  if (typeof flow === "object")
    return <CustomCreate model={model} slot={flow} open={quick} onOpenChange={setQuick} />;
  const quickLabel = t(($) => $.list.quickCreate);
  return (
    <div data-slot="new-record" className="flex items-center">
      <Link
        to={ROUTE_PATHS.create}
        params={{ resource: resource.def.name }}
        aria-label={labels.label}
        onClick={(event) => {
          if (small ? event.metaKey || event.ctrlKey : !event.shiftKey) return;
          event.preventDefault();
          setQuick(true);
        }}
        className={buttonVariants({ size: "sm", className: small ? "" : "sm:rounded-e-none" })}
      >
        <HugeiconsIcon icon={PlusSignIcon} strokeWidth={1.5} />
        <span aria-hidden className="max-sm:hidden">
          {labels.label}
        </span>
      </Link>
      {small ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-sm"
                aria-label={quickLabel}
                onClick={() => setQuick(true)}
                className="rounded-s-none border-s border-primary-foreground/20 max-sm:hidden"
              />
            }
          >
            <HugeiconsIcon icon={SidebarRightIcon} strokeWidth={1.5} />
          </TooltipTrigger>
          <TooltipContent>
            <span>{quickLabel}</span>
            <span className="text-text-tertiary">{t(($) => $.list.quickCreateHint)}</span>
          </TooltipContent>
        </Tooltip>
      )}
      <QuickCreate
        resource={resource}
        open={quick}
        {...(values === undefined ? {} : { initial: values })}
        onOpenChange={setQuick}
        onCreated={(record) => after(record, () => undefined)}
      />
    </div>
  );
}

export function ListActions({
  model,
  layout,
}: {
  readonly model: TableModel;
  readonly layout?: LayoutChoice;
}): ReactElement {
  const { t } = useTranslation();
  const placement = useListPlacement(model.resource, model.state.query.filters);
  const label = useLabel();
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const [searchRequest, setSearchRequest] = useState(0);
  const [searchFolded, setSearchFolded] = useState(false);
  return (
    <div data-slot="list-actions" className="flex shrink-0 items-center gap-(--gap-controls)">
      {layout === undefined || layout.archetypes.length < 2 ? null : (
        <>
          <ViewSwitcher layout={layout} />
          <span aria-hidden className="mx-1 h-4 w-px bg-border toolbar-compact:hidden" />
        </>
      )}
      {model.resource.def.refresh === undefined ? null : (
        <RefreshButton resource={model.resource.def.name} rows={model.rows.rows} />
      )}
      <ListSearch
        resource={model.resource}
        state={model.state}
        trigger={searchTrigger}
        request={searchRequest}
      />
      <SortMenu resource={model.resource} state={model.state} />
      <DisplayMenu model={model} board={(layout?.current ?? "table") !== "table"} />
      {placement.placed.length > 0 ? (
        <span aria-hidden className="mx-1 h-4 w-px bg-border @max-[56rem]/toolbar:hidden" />
      ) : null}
      <ListPlacedActions
        placement={placement}
        className="flex items-center gap-(--gap-controls) @max-[56rem]/toolbar:hidden"
      />
      {placement.placed.length > 0 || searchable(model.resource) ? (
        <DropdownMenu
          onOpenChange={(open) => {
            const button = searchTrigger.current;
            if (open)
              setSearchFolded(
                searchable(model.resource) && button !== null && button.offsetParent === null,
              );
          }}
        >
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t(($) => $.list.moreActions)}
                className="@min-[56rem]/toolbar:hidden"
              />
            }
          >
            <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={1.5} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {searchFolded ? (
              <DropdownMenuItem onClick={() => setSearchRequest((count) => count + 1)}>
                <HugeiconsIcon icon={Search01Icon} strokeWidth={1.5} />
                {t(($) => $.list.search, { resource: label.resourceInline(model.resource.def) })}
              </DropdownMenuItem>
            ) : null}
            <ListPlacedActions placement={placement} as="menu" />
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <NewButton model={model} />
      {placement.launcher.dialog}
    </div>
  );
}
