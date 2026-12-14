import type { AdminResource, BulkResult, BulkSelection } from "@admigo/core";
import {
  ArrowDown01Icon,
  ArrowExpand01Icon,
  ArrowUp01Icon,
  Copy01Icon,
  Delete02Icon,
  Edit02Icon,
  FolderTransferIcon,
  LeftToRightListBulletIcon,
  Link01Icon,
  MoreHorizontalIcon,
  SidebarRightIcon,
  Tag01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  actionPermission,
  Denied,
  LinkAnchor,
  useLinkTarget,
  usePermissions,
} from "@/entities/resource";
import type { Permission } from "@/entities/resource";
import { useEditInDialog, useEditRecord } from "../model/edit-record";
import { useAdmin } from "@/shared/api";
import { DUPLICATE_PARAM, ROUTE_PATHS } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import type { MessageSelector } from "@/shared/i18n";
import { useNotify } from "@/shared/lib";
import {
  Button,
  buttonVariants,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Kbd,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/shadcn";
import { bulkChoices, hasBulkChoices } from "../model/bulk";
import { usePageInput } from "../model/page-input";
import {
  actionsAt,
  entryMatches,
  groupByMenu,
  isGroup,
  opensDialog,
  rowUpdate,
} from "../model/placement";
import type { PlacedAction, PlacedEntry } from "../model/placement";
import type { RowOrder } from "../model/use-reorder";
import { useActionLauncher } from "./action-launcher";
import { useEditInPlace } from "./edit-in-place";
import { ActionMenuButton, ActionSubmenu } from "./action-menu";
import { useCellActionIds } from "./cell-actions";
import { useDeleteLauncher } from "./delete-launcher";
import { MoveDialog } from "./move-launcher";
import type { MoveRequest } from "./move-launcher";

type Row = Readonly<Record<string, unknown>>;
type Parent = Readonly<Record<string, string>>;

export interface RowList {
  readonly label: string;
  readonly open: () => void;
}

function recordTarget(id: string, record: Row, parent: Parent | undefined) {
  return { kind: "record" as const, id, record, ...(parent === undefined ? {} : { parent }) };
}

function useCopy(): (text: string, done: MessageSelector) => void {
  const notify = useNotify();
  return (text, done) => void navigator.clipboard.writeText(text).then(() => notify.success(done));
}

export function PrimaryAction({
  resource,
  id,
  record,
  parent,
  placement,
  variant,
  tabbable = true,
  operation,
  index = 0,
  shortLabel,
  buttonLabel,
  tone,
}: {
  readonly parent?: Parent;
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
  readonly placement: "row" | "detail";
  readonly variant: "default" | "outline" | "ghost";
  readonly tabbable?: boolean;
  readonly operation?: string;
  readonly index?: number;
  readonly shortLabel?: string;
  readonly buttonLabel?: string;
  readonly tone?: "danger";
}): ReactElement | null {
  const admin = useAdmin();
  const shown = tone === "danger" ? "destructive" : variant;
  const toned = tone === undefined ? {} : { "data-tone": tone };
  const label = useLabel();
  const launcher = useActionLauncher(resource);
  const permissions = usePermissions(resource);
  const page = usePageInput();
  const placed = actionsAt(admin, resource, placement, record, page);
  const entries = groupByMenu(placed);
  const chosen =
    operation === undefined
      ? entries[index]
      : [
          ...entries,
          ...placed,
          ...(placement === "detail" ? actionsAt(admin, resource, "menu", record, page) : []),
        ].find((entry) => entryMatches(entry, operation));
  if (chosen === undefined) return null;
  if (isGroup(chosen))
    return (
      <>
        <ActionMenuButton
          group={chosen}
          variant={shown}
          tabbable={tabbable}
          disabled={launcher.running}
          blocked={(item) => !actionPermission(permissions, item.action.operationId).allowed}
          onPick={(item) => launcher.launch(item, recordTarget(id, record, parent))}
        />
        {launcher.dialog}
      </>
    );
  const primary = chosen;
  const permission = actionPermission(permissions, primary.action.operationId);
  if (!permission.allowed)
    return (
      <Denied reason={permission.reason}>
        <Button variant={shown} size="sm" tabIndex={tabbable ? undefined : -1} disabled {...toned}>
          {buttonLabel ?? label.operation(primary.action)}
        </Button>
      </Denied>
    );
  const button = (
    <Button
      variant={shown}
      size="sm"
      {...toned}
      tabIndex={tabbable ? undefined : -1}
      disabled={launcher.running || primary.disabled}
      aria-haspopup={opensDialog(primary) ? "dialog" : undefined}
      onClick={(event) => {
        event.stopPropagation();
        launcher.launch(primary, recordTarget(id, record, parent));
      }}
    >
      {shortLabel === undefined ? (
        (buttonLabel ?? label.operation(primary.action))
      ) : (
        <>
          <span className="sm:hidden">{shortLabel}</span>
          <span className="max-sm:hidden">{buttonLabel ?? label.operation(primary.action)}</span>
        </>
      )}
    </Button>
  );
  return (
    <>
      {primary.disabledReason === undefined ? (
        button
      ) : (
        <Denied reason={primary.disabledReason}>{button}</Denied>
      )}
      {launcher.dialog}
    </>
  );
}

export interface MenuGroup {
  readonly label?: string;
  readonly items: readonly string[];
}

function menuSections(
  entries: readonly PlacedEntry[],
  groups: readonly MenuGroup[] | undefined,
): readonly { readonly label?: string; readonly entries: readonly PlacedEntry[] }[] {
  if (groups === undefined) return [{ entries }];
  const placed = groups.map((group) => ({
    ...(group.label === undefined ? {} : { label: group.label }),
    entries: group.items.flatMap((key) =>
      entries.filter((item) => entryMatches(item, key)).slice(0, 1),
    ),
  }));
  const used = new Set(placed.flatMap((group) => group.entries));
  return [...placed, { entries: entries.filter((item) => !used.has(item)) }];
}

function MenuEntry({
  item,
  blocked,
  onLaunch,
}: {
  readonly item: PlacedEntry;
  readonly blocked: (item: PlacedAction) => boolean;
  readonly onLaunch: (item: PlacedAction) => void;
}): ReactElement {
  const label = useLabel();
  if (isGroup(item)) return <ActionSubmenu group={item} blocked={blocked} onPick={onLaunch} />;
  return (
    <DropdownMenuItem
      variant={item.action.destructive ? "destructive" : "default"}
      disabled={item.disabled || blocked(item)}
      className={item.disabledReason === undefined ? undefined : "data-disabled:opacity-100"}
      onClick={() => onLaunch(item)}
    >
      {item.disabledReason === undefined ? (
        label.operation(item.action)
      ) : (
        <span className="flex min-w-0 flex-col">
          <span className="text-text-tertiary">{label.operation(item.action)}</span>
          <span data-slot="disabled-reason" className="text-xs text-text-secondary">
            {item.disabledReason}
          </span>
        </span>
      )}
    </DropdownMenuItem>
  );
}

function LeadItems({
  resource,
  id,
  copyItems,
  onPeek,
  order,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly copyItems: boolean;
  readonly onPeek?: () => void;
  readonly order?: RowOrder;
}): ReactElement {
  const { t } = useTranslation();
  const router = useRouter();
  const navigate = useNavigate();
  const copy = useCopy();
  const permissions = usePermissions(resource);
  const { def } = resource;
  const link = () =>
    new URL(
      router.buildLocation({ to: ROUTE_PATHS.record, params: { resource: def.name, id } }).href,
      window.location.origin,
    ).toString();
  return (
    <>
      {onPeek === undefined ? null : (
        <DropdownMenuItem onClick={onPeek}>
          <HugeiconsIcon icon={SidebarRightIcon} strokeWidth={1.5} />
          {t(($) => $.actions.peek)}
        </DropdownMenuItem>
      )}
      {def.operations.create && def.operations.duplicate !== false ? (
        <DropdownMenuItem
          disabled={!permissions.create.allowed}
          onClick={() =>
            void navigate({
              to: ROUTE_PATHS.create,
              params: { resource: def.name },
              search: { [DUPLICATE_PARAM]: id },
            })
          }
        >
          <HugeiconsIcon icon={Copy01Icon} strokeWidth={1.5} />
          {t(($) => $.actions.duplicate)}
        </DropdownMenuItem>
      ) : null}
      {def.operations.get && copyItems ? (
        <DropdownMenuItem onClick={() => copy(link(), ($) => $.record.linkCopied)}>
          <HugeiconsIcon icon={Link01Icon} strokeWidth={1.5} />
          {t(($) => $.record.copyLink)}
        </DropdownMenuItem>
      ) : null}
      {copyItems ? (
        <DropdownMenuItem onClick={() => copy(id, ($) => $.actions.idCopied)}>
          <HugeiconsIcon icon={Tag01Icon} strokeWidth={1.5} />
          {t(($) => $.actions.copyId)}
        </DropdownMenuItem>
      ) : null}
      {order?.up === undefined && order?.down === undefined ? null : (
        <>
          <DropdownMenuSeparator />
          {order.up === undefined ? null : (
            <DropdownMenuItem onClick={order.up}>
              <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={1.5} />
              {t(($) => $.actions.moveUp)}
            </DropdownMenuItem>
          )}
          {order.down === undefined ? null : (
            <DropdownMenuItem onClick={order.down}>
              <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={1.5} />
              {t(($) => $.actions.moveDown)}
            </DropdownMenuItem>
          )}
        </>
      )}
    </>
  );
}

function useMenuEntries(
  resource: AdminResource,
  placement: "row" | "detail",
  record: Row,
  { skip, omit }: { readonly skip: number; readonly omit: readonly string[] | undefined },
): readonly PlacedEntry[] {
  const admin = useAdmin();
  const inCells = useCellActionIds(resource);
  const page = usePageInput();
  const entries = groupByMenu(
    actionsAt(admin, resource, placement, record, page).filter(
      (item) => placement !== "row" || !inCells.has(item.action.operationId),
    ),
  );
  if (placement === "row") return entries;
  return [
    ...(omit === undefined
      ? entries.slice(skip)
      : entries.filter((entry) => !omit.some((key) => entryMatches(entry, key)))),
    ...groupByMenu(actionsAt(admin, resource, "menu", record, page)),
  ];
}

function DeleteItem({
  label,
  disabled,
  onDelete,
}: {
  readonly label: string;
  readonly disabled: boolean;
  readonly onDelete: () => void;
}): ReactElement {
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" disabled={disabled} onClick={onDelete}>
        <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} />
        {label}
      </DropdownMenuItem>
    </>
  );
}

export function RecordMenu({
  resource,
  id,
  title,
  record,
  parent,
  placement,
  onDeleted,
  onPeek,
  variant = "outline",
  tabbable = true,
  order,
  skip = 1,
  omit,
  groups,
  copyItems = true,
  lists = [],
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly title: string;
  readonly record: Row;
  readonly parent?: Parent;
  readonly placement: "row" | "detail";
  readonly onDeleted?: () => void;
  readonly onPeek?: () => void;
  readonly variant?: "outline" | "ghost";
  readonly tabbable?: boolean;
  readonly order?: RowOrder;
  readonly skip?: number;
  readonly omit?: readonly string[];
  readonly groups?: readonly MenuGroup[];
  readonly copyItems?: boolean;
  readonly lists?: readonly RowList[];
}): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const launcher = useActionLauncher(resource);
  const deleting = useDeleteLauncher(resource);
  const permissions = usePermissions(resource);
  const { def } = resource;
  const others = useMenuEntries(resource, placement, record, { skip, omit });
  const sections = menuSections(others, groups);
  const update = placement === "row" ? rowUpdate(admin, resource) : undefined;
  const editing = useEditInPlace(resource);
  const editInPlace = () => editing.edit?.(id, record, parent);
  const leads =
    onPeek !== undefined ||
    (def.operations.create && def.operations.duplicate !== false) ||
    copyItems ||
    order?.up !== undefined ||
    order?.down !== undefined ||
    update !== undefined ||
    lists.length > 0;
  const blocked = (item: PlacedAction) =>
    !actionPermission(permissions, item.action.operationId).allowed;
  const dialogs = (
    <>
      {launcher.dialog}
      {editing.dialog}
      {deleting.dialog}
    </>
  );
  const empty =
    !leads && !def.operations.delete && sections.every((section) => section.entries.length === 0);
  if (empty) return dialogs;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant={variant}
              size="icon-sm"
              tabIndex={tabbable ? undefined : -1}
              aria-label={
                placement === "row" ? t(($) => $.actions.row, { title }) : t(($) => $.record.more)
              }
              data-slot="row-actions"
              onClick={(event) => event.stopPropagation()}
            />
          }
        >
          <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={1.5} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <LeadItems
            resource={resource}
            id={id}
            copyItems={copyItems}
            {...(onPeek === undefined ? {} : { onPeek })}
            {...(order === undefined ? {} : { order })}
          />
          {update === undefined && lists.length === 0 ? null : <DropdownMenuSeparator />}
          {update === undefined ? null : (
            <DropdownMenuItem
              disabled={!actionPermission(permissions, update.id).allowed}
              onClick={editInPlace}
            >
              <HugeiconsIcon icon={Edit02Icon} strokeWidth={1.5} />
              {t(($) => $.record.edit)}
            </DropdownMenuItem>
          )}
          {lists.map((list) => (
            <DropdownMenuItem key={list.label} onClick={list.open}>
              <HugeiconsIcon icon={LeftToRightListBulletIcon} strokeWidth={1.5} />
              {list.label}
            </DropdownMenuItem>
          ))}
          {sections.map((section, index) =>
            section.entries.length === 0 ? null : (
              <DropdownMenuGroup key={section.label ?? `rest-${String(index)}`}>
                {leads || sections.slice(0, index).some((prior) => prior.entries.length > 0) ? (
                  <DropdownMenuSeparator />
                ) : null}
                {section.label === undefined ? null : (
                  <DropdownMenuLabel>{section.label}</DropdownMenuLabel>
                )}
                {section.entries.map((item) => (
                  <MenuEntry
                    key={
                      isGroup(item) ? item.menu : `${item.action.operationId}:${item.action.label}`
                    }
                    item={item}
                    blocked={blocked}
                    onLaunch={(picked) => launcher.launch(picked, recordTarget(id, record, parent))}
                  />
                ))}
              </DropdownMenuGroup>
            ),
          )}
          {def.operations.delete ? (
            <DeleteItem
              label={deleting.label}
              disabled={!permissions.delete.allowed}
              onDelete={() => deleting.askRecord(id, title, onDeleted ?? (() => undefined), record)}
            />
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialogs}
    </>
  );
}

function IconAction({
  label,
  keys,
  children,
}: {
  readonly label: string;
  readonly keys?: string;
  readonly children: ReactElement;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent>
        <span>{label}</span>
        {keys === undefined ? null : <Kbd>{keys}</Kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

const ICON_PX = 28;
const GAP_PX = 2;
const EDGE_PX = 6;
const LINK_CHAR_PX = 7;
const LINK_PAD_PX = 16;

function rowLinks(def: AdminResource["def"]) {
  return (def.links ?? []).filter((link) => link.placement?.includes("row") === true);
}

export function useHasRowActions(resource: AdminResource): boolean {
  const admin = useAdmin();
  return actionsAt(admin, resource, "row").length > 0 || rowUpdate(admin, resource) !== undefined;
}

export function useHasBulkActions(resource: AdminResource): boolean {
  return hasBulkChoices(bulkChoices(useAdmin(), resource));
}

export function useRowActionsWidth(resource: AdminResource): number {
  const { def } = resource;
  const icons =
    1 +
    Number(def.operations.get) +
    Number(def.operations.update) +
    Number(def.reorder !== undefined);
  const links = rowLinks(def).reduce(
    (sum, link) => sum + link.label.length * LINK_CHAR_PX + LINK_PAD_PX + GAP_PX,
    0,
  );
  return icons * ICON_PX + GAP_PX * (icons - 1) + EDGE_PX + links;
}

export function RowActionGroup({
  resource,
  id,
  title,
  record,
  tabbable,
  onPeek,
  order,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly title: string;
  readonly record: Row;
  readonly tabbable: boolean;
  readonly onPeek?: () => void;
  readonly order?: RowOrder;
}): ReactElement {
  const { t } = useTranslation();
  const { def } = resource;
  const { update } = usePermissions(resource);
  const tab = tabbable ? undefined : -1;
  const page = t(($) => $.record.openPage);
  const edit = t(($) => $.record.edit);
  const resolve = useLinkTarget();
  const openEdit = useEditRecord();
  const inDialog = useEditInDialog(def.name);
  return (
    <span data-slot="row-action-group" className="flex items-center gap-0.5">
      {rowLinks(def).flatMap((link) => {
        const target = resolve(link, record);
        return target === undefined
          ? []
          : [
              <LinkAnchor
                key={link.label}
                target={target}
                slot="row-link"
                tabIndex={tab}
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                {link.label}
              </LinkAnchor>,
            ];
      })}
      {def.operations.get ? (
        <IconAction label={page} keys="⌘↵">
          <Link
            to={ROUTE_PATHS.record}
            params={{ resource: def.name, id }}
            tabIndex={tab}
            aria-label={page}
            onClick={(event) => event.stopPropagation()}
            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
          >
            <HugeiconsIcon icon={ArrowExpand01Icon} strokeWidth={1.5} />
          </Link>
        </IconAction>
      ) : null}
      {def.operations.update && !update.allowed ? (
        <Denied reason={update.reason}>
          <Button variant="ghost" size="icon-sm" tabIndex={tab} aria-label={edit} disabled>
            <HugeiconsIcon icon={Edit02Icon} strokeWidth={1.5} />
          </Button>
        </Denied>
      ) : def.operations.update && inDialog ? (
        <IconAction label={edit} keys="E">
          <Button
            variant="ghost"
            size="icon-sm"
            tabIndex={tab}
            aria-label={edit}
            onClick={(event) => {
              event.stopPropagation();
              openEdit(def.name, id);
            }}
          >
            <HugeiconsIcon icon={Edit02Icon} strokeWidth={1.5} />
          </Button>
        </IconAction>
      ) : def.operations.update ? (
        <IconAction label={edit} keys="E">
          <Link
            to={ROUTE_PATHS.edit}
            params={{ resource: def.name, id }}
            tabIndex={tab}
            aria-label={edit}
            onClick={(event) => event.stopPropagation()}
            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
          >
            <HugeiconsIcon icon={Edit02Icon} strokeWidth={1.5} />
          </Link>
        </IconAction>
      ) : null}
      <RecordMenu
        resource={resource}
        id={id}
        title={title}
        record={record}
        placement="row"
        variant="ghost"
        tabbable={tabbable}
        {...(onPeek === undefined ? {} : { onPeek })}
        {...(order === undefined ? {} : { order })}
      />
    </span>
  );
}

function Limited({
  over,
  max,
  permission,
  children,
}: {
  readonly over: boolean;
  readonly max: number | undefined;
  readonly permission: Permission;
  readonly children: ReactElement;
}): ReactNode {
  const { t } = useTranslation();
  if (!permission.allowed) return <Denied reason={permission.reason}>{children}</Denied>;
  if (!over || max === undefined) return children;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      <TooltipContent>{t(($) => $.actions.tooMany, { max })}</TooltipContent>
    </Tooltip>
  );
}

export function BulkActions({
  resource,
  selection,
  count,
  onResult,
}: {
  readonly resource: AdminResource;
  readonly selection: BulkSelection;
  readonly count: number;
  readonly onResult: (result: BulkResult) => void;
}): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const launcher = useActionLauncher(resource);
  const deleting = useDeleteLauncher(resource);
  const { def } = resource;
  const max = def.bulk?.maxSelectable;
  const over = max !== undefined && count > max;
  const { moves, placed, deletes: canDelete } = bulkChoices(admin, resource);
  const [moving, setMoving] = useState<MoveRequest | undefined>(undefined);
  const permissions = usePermissions(resource);
  return (
    <>
      {moves.map((move) => (
        <Limited key={move.field.name} over={over} max={max} permission={permissions.update}>
          <Button
            variant="ghost"
            size="sm"
            disabled={over || !permissions.update.allowed}
            onClick={() => setMoving({ move, selection, count, onDone: onResult })}
          >
            <HugeiconsIcon icon={FolderTransferIcon} strokeWidth={1.5} />
            {t(($) => $.actions.move, {
              target: label.field(def, move.field).toLocaleLowerCase(),
            })}
          </Button>
        </Limited>
      ))}
      {placed.map((item) => {
        const permission = actionPermission(permissions, item.action.operationId);
        return (
          <Limited
            key={`${item.action.operationId}:${item.action.label}`}
            over={over}
            max={max}
            permission={permission}
          >
            <Button
              variant="ghost"
              size="sm"
              disabled={over || launcher.running || !permission.allowed}
              onClick={() => launcher.launch(item, { kind: "selection", selection }, onResult)}
            >
              {label.operation(item.action)}
            </Button>
          </Limited>
        );
      })}
      {canDelete ? (
        <Limited over={over} max={max} permission={permissions.delete}>
          <Button
            variant="ghost"
            size="sm"
            disabled={over || !permissions.delete.allowed}
            className="text-destructive-foreground"
            onClick={() => deleting.askSelection(selection, count, onResult)}
          >
            <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} />
            {t(($) => $.actions.deleteMany)}
          </Button>
        </Limited>
      ) : null}
      {launcher.dialog}
      {deleting.dialog}
      {moving === undefined ? null : (
        <MoveDialog resource={resource} request={moving} onClose={() => setMoving(undefined)} />
      )}
    </>
  );
}
