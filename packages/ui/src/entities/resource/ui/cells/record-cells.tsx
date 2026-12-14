import { Stacked } from "./stacked";
import type { AdminResource, Id, ResourceDef } from "@admigo/core";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { useMemo } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useRelatedRecord } from "../../model/use-relation";
import { entityHue } from "@/shared/lib";
import { EntityAvatar } from "@/shared/ui/identity";
import type { AvatarSize } from "@/shared/ui/identity";
import { Skeleton, Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import { buildTree, isHierarchical, pathTo } from "../../model/hierarchy";
import { useRecordFace } from "../../model/content-locale";
import { recordId, titleField } from "../../model/presentation";
import { shortId, titleId } from "../../model/record-name";
import { useRecordName } from "../../model/use-record-name";
import { optionsQuery } from "../../model/queries";
import type { RecordFace } from "../../model/presentation";
import type { TreeNode } from "../../model/hierarchy";
import { CountBadge, HueDot, QUIET_CHIP } from "@/shared/ui/data";
import { MatchedLocale } from "./translation-cell";
import { TextCell } from "./values";

type Row = Readonly<Record<string, unknown>>;

const INDENT_PX = 20;

function fallbackTitle(face: RecordFace): string {
  return face.title ?? `#${face.id === undefined ? "" : shortId(face.id)}`;
}

export function RecordMark({
  face,
  size = 20,
  heading = false,
}: {
  readonly def?: ResourceDef;
  readonly face: RecordFace;
  readonly size?: AvatarSize;
  readonly always?: boolean;
  readonly heading?: boolean;
}): ReactElement | null {
  if (face.mark === "dot") {
    if (heading && face.color === undefined) return null;
    return (
      <span
        className={cn(
          "flex shrink-0 items-center justify-center",
          size === 32 ? "size-8" : size === 24 ? "size-6" : "size-5",
        )}
      >
        <HueDot hue={entityHue(face.hueKey)} color={face.color} />
      </span>
    );
  }
  return (
    <EntityAvatar
      name={face.name ?? fallbackTitle(face)}
      hueKey={face.hueKey}
      shape={face.shape}
      size={size}
      src={face.image}
      portrait={face.pictured}
      {...(face.fit === undefined ? {} : { fit: face.fit })}
    />
  );
}

export interface TreeSlot {
  readonly depth: number;
  readonly children: number;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}

function TreeToggle({ tree, label }: { readonly tree: TreeSlot; readonly label: string }) {
  const { t } = useTranslation();
  if (tree.children === 0) return <span aria-hidden className="size-4 shrink-0" />;
  return (
    <button
      type="button"
      aria-expanded={tree.expanded}
      aria-label={t(($) => (tree.expanded ? $.cells.collapse : $.cells.expand), { label })}
      onClick={(event) => {
        event.stopPropagation();
        tree.onToggle();
      }}
      className="relative flex size-4 shrink-0 items-center justify-center rounded-xs text-icon outline-none transition-colors duration-instant before:absolute before:-inset-1.5 hover:text-text-strong focus-visible:focus-inset"
    >
      <HugeiconsIcon
        data-slot="tree-toggle"
        icon={ArrowRight01Icon}
        strokeWidth={1.5}
        className={cn(
          "size-3 transition-transform duration-fast rtl:-scale-x-100",
          tree.expanded && "rotate-90",
        )}
      />
    </button>
  );
}

export function TreeLead({
  tree,
  label,
}: {
  readonly tree: TreeSlot;
  readonly label: string;
}): ReactElement {
  return (
    <span
      data-slot="tree-lead"
      className="flex shrink-0 items-center"
      style={{ paddingInlineStart: tree.depth * INDENT_PX }}
    >
      <TreeToggle tree={tree} label={label} />
    </span>
  );
}

export function PrimaryCell({
  def,
  record,
  tree,
  term,
  subline,
  lines,
}: {
  readonly def: ResourceDef;
  readonly record: Row;
  readonly tree?: TreeSlot;
  readonly term?: string;
  readonly subline?: ReactNode;
  readonly lines?: number | undefined;
}): ReactElement {
  const face = useRecordFace()(def, record);
  const named = useRecordName(def, record);
  const title = named ?? fallbackTitle(face);
  const field = titleField(def);
  const shownId = face.id === undefined ? undefined : titleId(face.id);
  if (
    face.title === undefined &&
    shownId !== undefined &&
    (named === undefined || named.endsWith(`#${shownId}`))
  ) {
    return (
      <span className="truncate font-medium text-text-strong tabular-nums">
        <span className="font-normal text-text-tertiary">#</span>
        {shownId}
      </span>
    );
  }
  return (
    <span
      className="flex min-w-0 items-center gap-1.5"
      style={tree === undefined ? undefined : { paddingInlineStart: tree.depth * INDENT_PX }}
    >
      {tree === undefined ? null : <TreeToggle tree={tree} label={title} />}
      <RecordMark face={{ ...face, title }} />
      {subline === undefined ? (
        <TextCell lines={lines} title={title} className="font-medium text-text-strong">
          {title}
        </TextCell>
      ) : (
        <Stacked slot="cell-identity" subline={subline}>
          <TextCell lines={lines} title={title} className="font-medium text-text-strong">
            {title}
          </TextCell>
        </Stacked>
      )}
      {term === undefined || field?.type !== "translatable" ? null : (
        <MatchedLocale field={field} value={record[field.name]} term={term} compact />
      )}
      {tree === undefined || tree.children === 0 ? null : <CountBadge value={tree.children} />}
    </span>
  );
}

export function RelationChip({
  def,
  record,
}: {
  readonly def: ResourceDef;
  readonly record: Row;
}): ReactElement {
  const face = useRecordFace()(def, record);
  const title = useRecordName(def, record) ?? fallbackTitle(face);
  return (
    <span
      data-slot="chip"
      className={cn(QUIET_CHIP, "transition-colors duration-instant hover:bg-fill")}
    >
      {face.mark === "dot" ? (
        <HueDot hue={entityHue(face.hueKey)} color={face.color} />
      ) : (
        <EntityAvatar
          name={face.name ?? title}
          hueKey={face.hueKey}
          shape={face.shape}
          size={16}
          src={face.image}
          portrait={face.pictured}
          {...(face.fit === undefined ? {} : { fit: face.fit })}
          className="-ms-1"
        />
      )}
      <span className="truncate">{title}</span>
    </span>
  );
}

export function useAncestors(
  resource: AdminResource | undefined,
  id: Id | undefined,
): readonly TreeNode[] {
  const hierarchical = resource !== undefined && isHierarchical(resource.def);
  const lists = useQueries({
    queries: [resource].flatMap((target) =>
      target === undefined
        ? []
        : [{ ...optionsQuery(target), enabled: hierarchical && id !== undefined }],
    ),
  });
  const rows = lists[0]?.data?.items;
  return useMemo(() => {
    if (!hierarchical || rows === undefined || id === undefined) return [];
    return pathTo(buildTree(resource.def, rows), String(id)).slice(0, -1);
  }, [hierarchical, rows, id, resource]);
}

export function AncestorPath({
  names,
  tight,
  size = "xs",
}: {
  readonly names: readonly string[];
  readonly tight: boolean;
  readonly size?: "xs" | "sm";
}): ReactElement | null {
  if (names.length === 0) return null;
  const full = names.join(" › ");
  const path = (
    <span
      data-slot="record-path"
      className={cn(
        "flex min-w-0 shrink items-center gap-1 text-text-secondary",
        size === "sm" ? "text-sm" : "text-xs",
      )}
    >
      {names.map((name, index) => (
        <span
          key={`${name}:${String(index)}`}
          className={cn(
            "flex min-w-0 items-center gap-1",
            index > 0 && index < names.length - 1 ? "shrink-[4]" : "shrink",
          )}
        >
          <span className="truncate">{name}</span>
          <HugeiconsIcon
            data-slot="chevron"
            icon={ArrowRight01Icon}
            strokeWidth={1.5}
            className="size-3 shrink-0 text-icon rtl:-scale-x-100"
          />
        </span>
      ))}
    </span>
  );
  if (!tight) return path;
  return (
    <Tooltip>
      <TooltipTrigger render={path} />
      <TooltipContent>{full}</TooltipContent>
    </Tooltip>
  );
}

export function RelationValue({
  resource,
  record,
  tight,
}: {
  readonly resource: AdminResource;
  readonly record: Row;
  readonly tight: boolean;
}): ReactElement {
  const ancestors = useAncestors(resource, recordId(resource.def, record));
  if (ancestors.length === 0) return <RelationChip def={resource.def} record={record} />;
  return (
    <span className="flex min-w-0 items-center gap-1">
      <AncestorPath names={ancestors.map((node) => node.label)} tight={tight} />
      <RelationChip def={resource.def} record={record} />
    </span>
  );
}

function PendingRelation({
  id,
  className = "w-24",
}: {
  readonly id: Id;
  readonly className?: string;
}): ReactElement {
  return (
    <span aria-busy className="contents">
      <Skeleton className={cn("h-3 rounded-xs", className)} />
      <span className="sr-only">#{String(id)}</span>
    </span>
  );
}

function LoadedRelation({
  resource,
  id,
  tight,
}: {
  readonly resource: AdminResource;
  readonly id: Id;
  readonly tight: boolean;
}): ReactElement {
  const { record, loading } = useRelatedRecord(resource, id);
  if (loading) return <PendingRelation id={id} />;
  if (record === undefined) {
    return <span className="text-text-tertiary tabular-nums">#{String(id)}</span>;
  }
  return <RelationValue resource={resource} record={record} tight={tight} />;
}

export function ListedRelation({
  resource,
  id,
  field,
}: {
  readonly resource: AdminResource;
  readonly id: Id;
  readonly field?: string | undefined;
}): ReactElement {
  const list = useQuery({ ...optionsQuery(resource), enabled: field === undefined });
  if (field !== undefined) return <KeyedRelation resource={resource} field={field} value={id} />;
  const row = list.data?.items.find((item) => String(recordId(resource.def, item)) === String(id));
  if (row !== undefined) return <RelationValue resource={resource} record={row} tight />;
  if (list.isPending) return <PendingRelation id={id} />;
  return <LoadedRelation resource={resource} id={id} tight />;
}

function Line({
  def,
  row,
  size = 20,
}: {
  readonly def: ResourceDef;
  readonly row: Row;
  readonly size?: AvatarSize;
}): ReactElement {
  const face = useRecordFace()(def, row);
  const title = useRecordName(def, row) ?? fallbackTitle(face);
  return (
    <span data-slot="record-line" className="flex min-w-0 items-center gap-2">
      <RecordMark face={{ ...face, title }} size={size} />
      <span className="truncate text-sm font-medium text-text-strong">{title}</span>
    </span>
  );
}

function LoadedLine({
  resource,
  id,
  size,
}: {
  readonly resource: AdminResource;
  readonly id: Id;
  readonly size?: AvatarSize;
}): ReactElement {
  const { record, loading } = useRelatedRecord(resource, id);
  if (record !== undefined) return <Line def={resource.def} row={record} size={size} />;
  return loading ? (
    <PendingRelation id={id} className="w-32" />
  ) : (
    <span className="text-text-tertiary tabular-nums">#{String(id)}</span>
  );
}

export function RecordLine({
  resource,
  value,
  size,
}: {
  readonly resource: AdminResource;
  readonly value: Row | Id;
  readonly size?: AvatarSize;
}): ReactElement {
  if (typeof value === "object") return <Line def={resource.def} row={value} size={size} />;
  return <LoadedLine resource={resource} id={value} size={size} />;
}

export function KeyedRelation({
  resource,
  field,
  value,
}: {
  readonly resource: AdminResource;
  readonly field: string;
  readonly value: Id;
}): ReactElement {
  const { record, loading } = useRelatedRecord(resource, value, true, field);
  if (record !== undefined)
    return <RelationValue resource={resource} record={record} tight={false} />;
  if (loading) return <PendingRelation id={value} />;
  return <span className="text-text-tertiary tabular-nums">#{String(value)}</span>;
}

export function RelationCell({
  resource,
  value,
  tight = false,
}: {
  readonly resource: AdminResource;
  readonly value: Row | Id;
  readonly tight?: boolean;
}): ReactElement {
  if (typeof value === "object")
    return <RelationValue resource={resource} record={value} tight={tight} />;
  return <LoadedRelation resource={resource} id={value} tight={tight} />;
}
