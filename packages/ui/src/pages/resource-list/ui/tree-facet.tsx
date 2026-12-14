import type { AdminResource } from "@admigo/core";
import { ArrowRight01Icon, Search01Icon, SidebarLeftIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { aggregateQuery, ResourceIcon } from "@/entities/resource";
import { useLabel } from "@/shared/i18n";
import { Button } from "@/shared/ui/shadcn";
import { matchingTree, subtreeCounts } from "@/entities/resource";
import type { FacetRelation, TreeNode } from "@/entities/resource";
import { entityHue } from "@/shared/lib";
import { CountBadge, HueDot } from "@/shared/ui/data";

const MIN_WIDTH = 200;
const MAX_WIDTH = 360;
const NATIVE = "native";
const ALL = "";
const INDENT = 16;
const INSET = 8;

export interface TreeFacetProps {
  readonly resource: AdminResource;
  readonly facet: FacetRelation;
  readonly tree: readonly TreeNode[];
  readonly selected: string | undefined;
  readonly width: number;
  readonly onWidth: (width: number) => void;
  readonly onSelect: (node: TreeNode | undefined) => void;
  readonly onHide: () => void;
}

interface Visible {
  readonly node: TreeNode | undefined;
  readonly parent: string | undefined;
}

function flatten(
  nodes: readonly TreeNode[],
  open: (id: string) => boolean,
  parent: string | undefined,
): Visible[] {
  return nodes.flatMap((node) => [
    { node, parent },
    ...(node.children.length > 0 && open(node.id) ? flatten(node.children, open, node.id) : []),
  ]);
}

function useCounts(
  resource: AdminResource,
  facet: FacetRelation,
): ReadonlyMap<string, number> | undefined {
  const native = resource.capabilities().aggregate === NATIVE;
  const counts = useQuery({
    ...aggregateQuery(resource, {
      metric: { fn: "count" },
      groupBy: { field: facet.field.name },
    }),
    enabled: native,
    retry: false,
  });
  return useMemo(
    () =>
      counts.data === undefined
        ? undefined
        : new Map(
            counts.data.flatMap((bucket) =>
              bucket.key === null ? [] : [[bucket.key, bucket.value] as const],
            ),
          ),
    [counts.data],
  );
}

interface FacetKeys {
  readonly visible: readonly Visible[];
  readonly closed: ReadonlySet<string>;
  readonly searching: boolean;
  readonly move: (id: string) => void;
  readonly toggle: (id: string) => void;
  readonly onSelect: (node: TreeNode | undefined) => void;
}

function onFacetKey(
  event: KeyboardEvent<HTMLLIElement>,
  index: number,
  { visible, closed, searching, move, toggle, onSelect }: FacetKeys,
): void {
  const item = visible[index];
  if (item === undefined) return;
  const node = item.node;
  const open =
    node !== undefined && node.children.length > 0 && (searching || !closed.has(node.id));
  const go = (target: Visible | undefined) => {
    if (target === undefined) return;
    event.preventDefault();
    move(target.node?.id ?? ALL);
  };
  switch (event.key) {
    case "ArrowDown":
      go(visible[index + 1]);
      break;
    case "ArrowUp":
      go(visible[index - 1]);
      break;
    case "Home":
      go(visible[0]);
      break;
    case "End":
      go(visible.at(-1));
      break;
    case "ArrowRight":
      if (node !== undefined && node.children.length > 0) {
        event.preventDefault();
        if (open) move(node.children[0]?.id ?? node.id);
        else toggle(node.id);
      }
      break;
    case "ArrowLeft":
      event.preventDefault();
      if (open && node !== undefined) toggle(node.id);
      else if (item.parent !== undefined) move(item.parent);
      break;
    case "Enter":
    case " ":
      event.preventDefault();
      onSelect(node);
      break;
    default:
      break;
  }
}

interface FacetRowProps {
  readonly id: string;
  readonly node: TreeNode | undefined;
  readonly count: number | undefined;
  readonly active: boolean;
  readonly parent: boolean;
  readonly open: boolean;
  readonly focused: boolean;
  readonly onFocus: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLLIElement>) => void;
  readonly onSelect: () => void;
  readonly onToggle: () => void;
}

function FacetRow({
  id,
  node,
  count,
  active,
  parent,
  open,
  focused,
  onFocus,
  onKeyDown,
  onSelect,
  onToggle,
}: FacetRowProps): ReactElement {
  const { t } = useTranslation();
  const depth = node?.depth ?? 0;
  return (
    <li
      role="treeitem"
      data-node={id}
      aria-level={depth + (node === undefined ? 1 : 2)}
      aria-selected={active}
      aria-expanded={parent ? open : undefined}
      tabIndex={focused ? 0 : -1}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      onClick={onSelect}
      className={cn(
        "group/row relative flex h-(--nav-item-h) cursor-default items-center gap-1.5 rounded-md pe-2 text-sm text-text-secondary outline-none transition-[background-color,color] duration-fast hover:bg-fill-subtle hover:text-text-strong focus-visible:focus-inset aria-selected:bg-fill aria-selected:font-medium aria-selected:text-text-strong",
        count === 0 && "text-text-tertiary",
      )}
      style={{
        paddingInlineStart: INSET + depth * INDENT + (node === undefined ? 0 : INDENT),
      }}
    >
      {node === undefined || depth === 0
        ? null
        : Array.from({ length: depth }, (_, level) => (
            <span
              key={level}
              aria-hidden
              className="absolute inset-y-0 w-px bg-border"
              style={{ insetInlineStart: INSET + INDENT / 2 - 1 + level * INDENT }}
            />
          ))}
      {parent ? (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={(event) => {
            event.stopPropagation();
            onToggle();
          }}
          className="absolute flex size-4 items-center justify-center rounded-xs text-icon transition-colors duration-fast hover:text-text-strong"
          style={{ insetInlineStart: INSET + depth * INDENT }}
        >
          <HugeiconsIcon
            data-slot="tree-toggle"
            icon={ArrowRight01Icon}
            strokeWidth={1.5}
            className={cn(
              "size-3 transition-transform duration-fast rtl:-scale-x-100",
              open && "rotate-90",
            )}
          />
        </button>
      ) : null}
      {node === undefined ? null : <HueDot hue={entityHue(node.hueKey)} color={node.color} />}
      <span className="truncate">{node === undefined ? t(($) => $.facet.all) : node.label}</span>
      {count === undefined ? null : (
        <CountBadge value={count} active={active} className="ms-auto" />
      )}
    </li>
  );
}

function ResizeHandle({
  width,
  onWidth,
}: {
  readonly width: number;
  readonly onWidth: (width: number) => void;
}): ReactElement {
  const drag = useRef<{ readonly x: number; readonly width: number } | undefined>(undefined);
  const resize = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (drag.current === undefined) return;
    const direction = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
    const next = drag.current.width + (event.clientX - drag.current.x) * direction;
    onWidth(Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, next))));
  };
  return (
    <span
      aria-hidden
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width };
      }}
      onPointerMove={resize}
      onPointerUp={() => {
        drag.current = undefined;
      }}
      className="absolute inset-y-0 -end-1 z-10 w-2 cursor-col-resize after:absolute after:inset-y-0 after:start-1/2 after:w-px after:bg-transparent after:transition-colors hover:after:bg-border-strong"
    />
  );
}

export function TreeFacet({
  resource,
  facet,
  tree,
  selected,
  width,
  onWidth,
  onSelect,
  onHide,
}: TreeFacetProps): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const direct = useCounts(resource, facet);
  const counts = useMemo(
    () => (direct === undefined ? undefined : subtreeCounts(tree, direct)),
    [tree, direct],
  );
  const [term, setTerm] = useState("");
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [focused, setFocused] = useState<string>(selected ?? ALL);
  const list = useRef<HTMLUListElement>(null);
  const shown = useMemo(() => matchingTree(tree, term), [tree, term]);
  const searching = term.trim() !== "";
  const visible: Visible[] = [
    { node: undefined, parent: undefined },
    ...flatten(shown, (id) => searching || !closed.has(id), ALL),
  ];
  const total =
    counts === undefined
      ? undefined
      : tree.reduce((sum, node) => sum + (counts.get(node.id) ?? 0), 0);
  const idOf = (item: Visible) => item.node?.id ?? ALL;
  const move = (id: string) => {
    setFocused(id);
    list.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`)?.focus();
  };
  const toggle = (id: string) =>
    setClosed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const target = facet.target.def;
  const name = label.resource(target);
  const inline = label.resourceInline(target);
  return (
    <aside
      data-slot="tree-facet"
      aria-label={name}
      style={{ inlineSize: width }}
      className="relative flex shrink-0 flex-col border-e border-border bg-canvas max-lg:hidden"
    >
      <header className="box-content flex h-(--toolbar-h) shrink-0 items-center gap-2 border-b border-border ps-(--gutter) pe-2">
        <ResourceIcon def={target} className="size-4 shrink-0 text-icon" />
        <h2 className="truncate text-sm font-medium text-text-strong">{name}</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          className="ms-auto"
          aria-label={t(($) => $.facet.hide, { name: inline })}
          onClick={onHide}
        >
          <HugeiconsIcon icon={SidebarLeftIcon} strokeWidth={1.5} />
        </Button>
      </header>
      <div className="px-2 pt-2">
        <label className="flex h-(--control-h) items-center gap-1.5 rounded-md bg-background px-2 shadow-[inset_0_0_0_1px_var(--border)] transition-shadow duration-fast focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
          <HugeiconsIcon
            icon={Search01Icon}
            strokeWidth={1.5}
            className="size-3.5 shrink-0 text-icon"
          />
          <input
            type="search"
            value={term}
            aria-label={t(($) => $.facet.search, { name: inline })}
            placeholder={t(($) => $.facet.search, { name: inline })}
            onChange={(event) => setTerm(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm text-text-strong outline-none placeholder:text-text-tertiary [&::-webkit-search-cancel-button]:hidden"
          />
        </label>
      </div>
      <ul ref={list} role="tree" aria-label={name} className="min-h-0 flex-1 overflow-y-auto p-2">
        {visible.map((item, index) => {
          const node = item.node;
          const parent = node !== undefined && node.children.length > 0;
          return (
            <FacetRow
              key={idOf(item)}
              id={idOf(item)}
              node={node}
              count={node === undefined ? total : counts?.get(node.id)}
              active={node === undefined ? selected === undefined : selected === node.id}
              parent={parent}
              open={parent && (searching || !closed.has(node.id))}
              focused={focused === idOf(item)}
              onFocus={() => setFocused(idOf(item))}
              onKeyDown={(event) =>
                onFacetKey(event, index, { visible, closed, searching, move, toggle, onSelect })
              }
              onSelect={() => onSelect(node)}
              onToggle={() => {
                if (node !== undefined) toggle(node.id);
              }}
            />
          );
        })}
      </ul>
      <ResizeHandle width={width} onWidth={onWidth} />
    </aside>
  );
}
