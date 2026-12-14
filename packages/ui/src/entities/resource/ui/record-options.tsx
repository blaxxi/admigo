import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Id, Query, ResourceDef } from "@admigo/core";
import {
  ArrowRight01Icon,
  PlusSignIcon,
  Search01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useDebouncedValue } from "@tanstack/react-pacer";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactElement, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { buildTree, isHierarchical, matchingTree } from "../model/hierarchy";
import { optionsQuery, pickerQuery, pickerSearch } from "../model/queries";
import { RecordMark } from "./cells/record-cells";
import { useRecordFace } from "../model/content-locale";
import { useTellApart } from "../model/use-record-name";
import { useTemplate } from "../model/use-template";
import { recordId } from "../model/presentation";
import type { TreeNode } from "../model/hierarchy";
import { optionLabel, pickerEmpty } from "../model/picker-copy";
import { useRelatedRecord } from "../model/use-relation";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";

type Row = Readonly<Record<string, unknown>>;

const INDENT = 16;
const INSET = 8;
const SEARCH_WAIT_MS = 250;
const END_AHEAD_PX = 48;

export type PickerSelectable = "leaf" | "any";

export interface PickerExclude {
  readonly id: string;
  readonly descendants: boolean;
}

function withoutExcluded(options: readonly Option[], exclude: PickerExclude | undefined): Option[] {
  if (exclude === undefined) return [...options];
  const blocked = new Set([exclude.id]);
  return options.filter((option) => {
    if (exclude.descendants && option.parent !== undefined && blocked.has(option.parent))
      blocked.add(option.id);
    return !blocked.has(option.id);
  });
}

export interface RecordOptionsProps {
  readonly target: AdminResource;
  readonly selected: readonly string[];
  readonly label: string;
  readonly multiple?: boolean;
  readonly selectable?: PickerSelectable;
  readonly filters?: Query["filters"];
  readonly createLabel?: string;
  readonly exclude?: PickerExclude | undefined;
  readonly picker?: FieldDef["picker"] | undefined;
  readonly valueKey?: string | undefined;
  readonly onPick: (id: Id, row: Row) => void;
  readonly onCreate?: (term: string) => void;
}

interface Option {
  readonly id: string;
  readonly row: Row;
  readonly depth: number;
  readonly parent: string | undefined;
  readonly children: number;
  readonly path: readonly string[];
  readonly group?: boolean;
  readonly child?: { readonly def: ResourceDef; readonly id: Id };
}

function nestedOptions(
  parents: readonly Option[],
  nesting: { readonly field: string; readonly def: ResourceDef },
  open: (id: string) => boolean,
): Option[] {
  return parents.flatMap((parent) => {
    const value = parent.row[nesting.field];
    const items = Array.isArray(value) ? value.filter(isRecord) : [];
    const children = items.flatMap((row): Option[] => {
      const id = recordId(nesting.def, row);
      return id === undefined
        ? []
        : [
            {
              id: `${parent.id}/${String(id)}`,
              row,
              depth: 1,
              parent: parent.id,
              children: 0,
              path: [],
              child: { def: nesting.def, id },
            },
          ];
    });
    const own: Option = { ...parent, children: children.length, group: true };
    return [own, ...(open(parent.id) ? children : [])];
  });
}

function flatOptions(rows: readonly Row[], target: AdminResource): Option[] {
  return rows.flatMap((row) => {
    const id = recordId(target.def, row);
    return id === undefined
      ? []
      : [{ id: String(id), row, depth: 0, parent: undefined, children: 0, path: [] }];
  });
}

function treeOptions(
  nodes: readonly TreeNode[],
  byId: ReadonlyMap<string, Row>,
  open: (id: string) => boolean,
  parent: string | undefined,
  path: readonly string[],
  needle: string,
): Option[] {
  const searching = needle !== "";
  return nodes.flatMap((node) => {
    const row = byId.get(node.id);
    if (row === undefined) return [];
    const own: Option = {
      id: node.id,
      row,
      depth: searching ? 0 : node.depth,
      parent,
      children: node.children.length,
      path: searching ? path : [],
    };
    const below =
      node.children.length > 0 && (searching || open(node.id))
        ? treeOptions(node.children, byId, open, node.id, [...path, node.label], needle)
        : [];
    const shown = !searching || node.label.toLocaleLowerCase().includes(needle);
    return shown ? [own, ...below] : below;
  });
}

interface Options {
  readonly options: readonly Option[];
  readonly hierarchical: boolean;
  readonly settled: boolean;
  readonly partial: number | undefined;
  readonly exact: boolean;
  readonly more: (() => void) | undefined;
}

const NO_FILTERS: Query["filters"] = [];

function useTreeOptions(
  target: AdminResource,
  term: string,
  closed: ReadonlySet<string>,
  enabled: boolean,
  filters: Query["filters"],
) {
  const list = useQuery({ ...optionsQuery(target, filters), enabled });
  const rows = useMemo(() => list.data?.items ?? [], [list.data]);
  const options = useMemo(() => {
    const needle = term.trim().toLocaleLowerCase();
    const byId = new Map(rows.map((row) => [String(recordId(target.def, row) ?? ""), row]));
    const shown = matchingTree(buildTree(target.def, rows), term);
    return treeOptions(shown, byId, (node) => !closed.has(node), undefined, [], needle);
  }, [term, closed, rows, target]);
  return { options, loading: list.isPending };
}

function useFlatOptions(
  target: AdminResource,
  term: string,
  enabled: boolean,
  filters: Query["filters"],
) {
  const recordFace = useRecordFace();
  const typed = term.trim();
  const [debounced] = useDebouncedValue(typed, { wait: SEARCH_WAIT_MS });
  const search = pickerSearch(target, debounced, filters);
  const list = useInfiniteQuery({ ...pickerQuery(target, debounced, filters), enabled });
  const rows = useMemo(() => list.data?.pages.flatMap((page) => page.items) ?? [], [list.data]);
  const needle = debounced.toLocaleLowerCase();
  const options = useMemo(
    () =>
      flatOptions(rows, target).filter(
        (option) =>
          search.server ||
          needle === "" ||
          (recordFace(target.def, option.row).title ?? option.id)
            .toLocaleLowerCase()
            .includes(needle),
      ),
    [rows, target, recordFace, search.server, needle],
  );
  const settled = debounced === typed && !list.isPending && !list.isPlaceholderData;
  const exact = options.some(
    (option) => (recordFace(target.def, option.row).title ?? "").toLocaleLowerCase() === needle,
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  const more = hasNextPage && !isFetchingNextPage ? () => void fetchNextPage() : undefined;
  return {
    options,
    settled,
    partial: !search.server && needle !== "" && hasNextPage ? rows.length : undefined,
    exact,
    more,
  };
}

function useOptions(
  target: AdminResource,
  term: string,
  closed: ReadonlySet<string>,
  filters: Query["filters"],
  nesting: { readonly field: string; readonly def: ResourceDef } | undefined,
): Options {
  const hierarchical = nesting === undefined && isHierarchical(target.def);
  const tree = useTreeOptions(target, term, closed, hierarchical, filters);
  const flat = useFlatOptions(target, term, !hierarchical, filters);
  const searching = term.trim() !== "";
  const grouped = useMemo(
    () =>
      nesting === undefined
        ? undefined
        : nestedOptions(flat.options, nesting, (id) => searching || !closed.has(id)),
    [nesting, flat.options, closed, searching],
  );
  if (grouped !== undefined) return { ...flat, options: grouped, hierarchical: true };
  if (!hierarchical) return { ...flat, hierarchical };
  return {
    options: tree.options,
    hierarchical,
    settled: !tree.loading,
    partial: undefined,
    exact: false,
    more: undefined,
  };
}

interface OptionKeys {
  readonly options: readonly Option[];
  readonly index: number;
  readonly closed: ReadonlySet<string>;
  readonly searching: boolean;
  readonly more: (() => void) | undefined;
  readonly setActive: (id: string | undefined) => void;
  readonly toggle: (id: string) => void;
  readonly choose: (option: Option) => void;
}

function optionKeys({
  options,
  index,
  closed,
  searching,
  more,
  setActive,
  toggle,
  choose,
}: OptionKeys): (event: KeyboardEvent<HTMLInputElement>) => void {
  const focused = options[index];
  return (event) => {
    const move = (to: number) => {
      event.preventDefault();
      setActive(options[Math.max(0, Math.min(options.length - 1, to))]?.id);
    };
    switch (event.key) {
      case "ArrowDown":
        if (index === options.length - 1) more?.();
        move(index + 1);
        break;
      case "ArrowUp":
        move(index - 1);
        break;
      case "ArrowRight":
        if (focused !== undefined && focused.children > 0 && closed.has(focused.id)) {
          event.preventDefault();
          toggle(focused.id);
        }
        break;
      case "ArrowLeft":
        if (focused === undefined || searching) break;
        event.preventDefault();
        if (focused.children > 0 && !closed.has(focused.id)) toggle(focused.id);
        else if (focused.parent !== undefined) setActive(focused.parent);
        break;
      case "Enter":
        if (focused !== undefined) {
          event.preventDefault();
          choose(focused);
        }
        break;
      default:
        break;
    }
  };
}

function OptionsStatus({
  id,
  settled,
  searching,
  empty,
}: {
  readonly id: string | undefined;
  readonly settled: boolean;
  readonly searching: boolean;
  readonly empty: ReturnType<typeof pickerEmpty>;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <p
      id={id}
      role="status"
      aria-busy={!settled || undefined}
      data-slot="options-status"
      className="px-3 py-2.5 text-sm text-text-secondary"
    >
      {!settled ? (
        searching ? (
          t(($) => $.filters.searching)
        ) : (
          t(($) => $.filters.loading)
        )
      ) : (
        <>
          {empty.title ?? t(($) => $.filters.empty)}
          {empty.description === undefined ? null : (
            <span className="block text-xs text-text-tertiary">{empty.description}</span>
          )}
        </>
      )}
    </p>
  );
}

interface OptionRowProps {
  readonly id: string;
  readonly option: Option;
  readonly target: AdminResource;
  readonly picker: FieldDef["picker"] | undefined;
  readonly hierarchical: boolean;
  readonly chosen: boolean;
  readonly expanded: boolean;
  readonly searching: boolean;
  readonly pickable: boolean;
  readonly active: boolean;
  readonly hint: string | undefined;
  readonly onActivate: () => void;
  readonly onChoose: () => void;
  readonly onToggle: () => void;
}

function OptionRow({
  id,
  option,
  target,
  picker,
  hierarchical,
  chosen,
  expanded,
  searching,
  pickable,
  active,
  hint,
  onActivate,
  onChoose,
  onToggle,
}: OptionRowProps): ReactElement {
  const { t } = useTranslation();
  const recordFace = useRecordFace();
  const fill = useTemplate();
  const shownDef = option.child?.def ?? target.def;
  const face = recordFace(shownDef, option.row);
  const title = optionLabel(
    picker,
    option.row,
    face.title ?? t(($) => $.shell.recordTitle, { id: option.id }),
    (template, row) => fill(template, row, { def: shownDef }),
  );
  return (
    <li
      id={id}
      data-option={option.id}
      role={hierarchical ? "treeitem" : "option"}
      aria-level={hierarchical ? option.depth + 1 : undefined}
      aria-expanded={hierarchical && option.children > 0 ? expanded : undefined}
      aria-selected={chosen}
      aria-disabled={!pickable || undefined}
      data-active={active || undefined}
      onPointerMove={onActivate}
      onClick={onChoose}
      className="relative flex h-7 cursor-default items-center gap-1.5 rounded-md pe-2 text-sm text-text transition-colors duration-instant data-active:bg-fill-subtle aria-disabled:text-text-secondary aria-selected:font-medium aria-selected:text-text-strong"
      style={{
        paddingInlineStart: INSET + option.depth * INDENT + (hierarchical ? INDENT : 0),
      }}
    >
      {Array.from({ length: option.depth }, (_, level) => (
        <span
          key={level}
          aria-hidden
          className="absolute inset-y-0 w-px bg-border"
          style={{ insetInlineStart: INSET + INDENT / 2 - 1 + level * INDENT }}
        />
      ))}
      {option.children > 0 && !searching ? (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          onClick={(event) => {
            event.stopPropagation();
            onToggle();
          }}
          className="absolute flex size-4 items-center justify-center rounded-xs text-icon transition-colors duration-fast hover:text-text-strong"
          style={{ insetInlineStart: INSET + option.depth * INDENT }}
        >
          <HugeiconsIcon
            data-slot="tree-toggle"
            icon={ArrowRight01Icon}
            strokeWidth={1.5}
            className={cn(
              "size-3 transition-transform duration-fast rtl:-scale-x-100",
              expanded && "rotate-90",
            )}
          />
        </button>
      ) : null}
      <RecordMark face={face} />
      <span className="min-w-0 truncate">
        {option.path.length === 0 ? null : (
          <span className="text-text-tertiary">{option.path.join(" › ")} › </span>
        )}
        {title}
      </span>
      {hint === undefined ? null : (
        <span data-slot="option-hint" className="shrink-0 text-xs text-text-tertiary">
          {hint}
        </span>
      )}
      {chosen ? (
        <HugeiconsIcon
          data-slot="option-check"
          icon={Tick02Icon}
          strokeWidth={1.5}
          aria-hidden
          className="ms-auto size-3.5 shrink-0 text-text-strong"
        />
      ) : null}
    </li>
  );
}

function optionValue(option: Option, valueKey: string | undefined): string {
  if (option.child !== undefined) return String(option.child.id);
  const keyed = valueKey === undefined ? undefined : option.row[valueKey];
  return typeof keyed === "string" || typeof keyed === "number" ? String(keyed) : option.id;
}

interface ShownOptions {
  readonly target: AdminResource;
  readonly listed: Options;
  readonly nesting: { readonly field: string; readonly def: ResourceDef } | undefined;
  readonly searching: boolean;
  readonly picked: string | undefined;
  readonly valueKey: string | undefined;
  readonly given: PickerExclude | undefined;
}

function useShownOptions({
  target,
  listed,
  nesting,
  searching,
  picked,
  valueKey,
  given,
}: ShownOptions): readonly Option[] {
  const excludedId = given?.id;
  const excludedBelow = given?.descendants;
  const exclude = useMemo(
    () =>
      excludedId === undefined
        ? undefined
        : { id: excludedId, descendants: excludedBelow === true },
    [excludedId, excludedBelow],
  );
  const missing =
    !listed.hierarchical &&
    nesting === undefined &&
    !searching &&
    listed.settled &&
    picked !== undefined &&
    !listed.options.some((option) => optionValue(option, valueKey) === picked);
  const held = useRelatedRecord(target, picked ?? "", missing, valueKey);
  const heldRow = missing ? held.record : undefined;
  return useMemo(
    () =>
      withoutExcluded(
        heldRow === undefined
          ? listed.options
          : [...flatOptions([heldRow], target), ...listed.options],
        exclude,
      ),
    [heldRow, listed.options, target, exclude],
  );
}

function useFirstPicked(
  current: string | undefined,
  setActive: (id: string) => void,
  list: RefObject<HTMLUListElement | null>,
): void {
  const [found, setFound] = useState(false);
  if (!found && current !== undefined) {
    setFound(true);
    setActive(current);
  }
  useEffect(() => {
    if (!found || current === undefined) return;
    list.current
      ?.querySelector<HTMLElement>(`[data-option="${CSS.escape(current)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [found, current, list]);
}

function CreateOption({
  label,
  onCreate,
}: {
  readonly label: string;
  readonly onCreate: () => void;
}): ReactElement {
  return (
    <div className="shrink-0 border-t border-border p-1">
      <button
        type="button"
        data-slot="create-option"
        onClick={onCreate}
        className="flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-start text-sm text-text outline-none transition-colors duration-instant hover:bg-fill-subtle focus-visible:focus-inset"
      >
        <HugeiconsIcon icon={PlusSignIcon} strokeWidth={1.5} className="size-3.5 text-icon" />
        <span className="min-w-0 truncate">{label}</span>
      </button>
    </div>
  );
}

export function RecordOptions({
  target,
  selected,
  label,
  multiple = false,
  selectable = "any",
  filters = NO_FILTERS,
  createLabel,
  exclude: given,
  picker,
  valueKey,
  onPick,
  onCreate,
}: RecordOptionsProps): ReactElement {
  const { t } = useTranslation();
  const listId = useId();
  const nesting = useNesting(target);
  const [term, setTerm] = useState("");
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [active, setActive] = useState<string | undefined>(undefined);
  const list = useRef<HTMLUListElement>(null);
  const listed = useOptions(target, term, closed, filters, nesting);
  const { hierarchical, settled, partial, exact, more } = listed;
  const searching = term.trim() !== "";
  const valueOf = (option: Option): string => optionValue(option, valueKey);
  const picked = selected[0];
  const options = useShownOptions({ target, listed, nesting, searching, picked, valueKey, given });
  useFirstPicked(options.find((option) => valueOf(option) === picked)?.id, setActive, list);
  const rows = useMemo(() => options.map((option) => option.row), [options]);
  const apart = useTellApart(target.def, rows);
  const pickable = (option: Option) =>
    option.group !== true && (selectable === "any" || option.children === 0);
  const choose = (option: Option) => {
    if (!pickable(option)) return;
    const keyed = valueKey === undefined ? undefined : option.row[valueKey];
    const raw =
      option.child?.id ??
      (typeof keyed === "string" || typeof keyed === "number"
        ? keyed
        : recordId(target.def, option.row));
    if (raw !== undefined) onPick(raw, option.row);
  };
  const toggle = (node: string) =>
    setClosed((current) => {
      const next = new Set(current);
      if (next.has(node)) next.delete(node);
      else next.add(node);
      return next;
    });
  const index = options.findIndex((option) => option.id === active);
  const focused = options[index];
  const onKey = optionKeys({ options, index, closed, searching, more, setActive, toggle, choose });
  const optionId = (option: Option) => `${listId}-${option.id}`;
  return (
    <div data-slot="record-options" className="flex min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-border px-2.5">
        <HugeiconsIcon icon={Search01Icon} strokeWidth={1.5} className="size-3.5 text-icon" />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={focused === undefined ? undefined : optionId(focused)}
          aria-label={t(($) => $.form.search)}
          value={term}
          onChange={(event) => {
            setTerm(event.target.value);
            setActive(undefined);
          }}
          onKeyDown={onKey}
          placeholder={t(($) => $.form.search)}
          className="min-w-0 flex-1 bg-transparent text-sm text-text-strong outline-none placeholder:text-text-tertiary"
        />
      </div>
      {options.length === 0 || !settled ? (
        <OptionsStatus
          id={options.length === 0 ? listId : undefined}
          settled={settled}
          searching={searching}
          empty={pickerEmpty(picker, searching)}
        />
      ) : null}
      <ul
        ref={list}
        id={options.length === 0 ? undefined : listId}
        hidden={options.length === 0 || (searching && !settled)}
        role={hierarchical ? "tree" : "listbox"}
        aria-label={label}
        aria-multiselectable={multiple || undefined}
        onScroll={(event) => {
          const list = event.currentTarget;
          if (list.scrollTop + list.clientHeight >= list.scrollHeight - END_AHEAD_PX) more?.();
        }}
        className="max-h-72 min-h-0 flex-1 overflow-y-auto p-1"
      >
        {options.map((option) => (
          <OptionRow
            key={option.id}
            id={optionId(option)}
            option={option}
            target={target}
            picker={picker}
            hierarchical={hierarchical}
            chosen={selected.includes(valueOf(option))}
            expanded={option.children > 0 && (searching || !closed.has(option.id))}
            searching={searching}
            pickable={pickable(option)}
            active={option.id === active}
            hint={option.child === undefined ? apart(option.row) : undefined}
            onActivate={() => setActive(option.id)}
            onChoose={() => choose(option)}
            onToggle={() => toggle(option.id)}
          />
        ))}
      </ul>
      {partial === undefined ? null : (
        <button
          type="button"
          data-slot="options-more"
          onClick={() => more?.()}
          className="shrink-0 border-t border-border px-3 py-2 text-start text-xs text-text-secondary outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-inset"
        >
          {t(($) => $.filters.partial, { count: partial })}
        </button>
      )}
      {onCreate === undefined ||
      createLabel === undefined ||
      (searching && (!settled || partial !== undefined || exact)) ? null : (
        <CreateOption
          label={searching ? t(($) => $.form.createNamed, { name: term.trim() }) : createLabel}
          onCreate={() => onCreate(term.trim())}
        />
      )}
    </div>
  );
}

export function useNesting(
  target: AdminResource,
): { readonly field: string; readonly def: ResourceDef } | undefined {
  const { rows } = useSettings();
  const admin = useAdmin();
  const nested = rows?.[target.def.name];
  return useMemo(() => {
    if (nested === undefined) return undefined;
    const def =
      nested.resource === undefined ? target.def : admin.findResource(nested.resource)?.def;
    return def === undefined ? undefined : { field: nested.children, def };
  }, [nested, target, admin]);
}
