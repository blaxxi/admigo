import type { Admin, AdminResource, Id, ResourceDef } from "@admigo/core";
import { CancelledError } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  RecordOptions,
  buildTree,
  isHierarchical,
  optionsQuery,
  pathTo,
  recordFace,
  recordId,
  linkedTarget,
  ListedRelation,
  relationKey,
  relationResource,
} from "@/entities/resource";
import type { FilterEditorProps, FilterField, FilterOption } from "@/shared/ui/reui";

type Row = Readonly<Record<string, unknown>>;

const PATH_SEPARATOR = " › ";
const LOOKUP_ATTEMPTS = 3;

async function uncancelled<T>(load: () => Promise<T>, attempts = LOOKUP_ATTEMPTS): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (attempts <= 1 || !(error instanceof CancelledError)) throw error;
    return uncancelled(load, attempts - 1);
  }
}

interface RelationTarget {
  readonly target: AdminResource;
  readonly key: string | undefined;
}

function relationTarget(admin: Admin, def: ResourceDef, name: string): RelationTarget | undefined {
  const field = def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) return undefined;
  const target =
    field.type === "list"
      ? linkedTarget(admin, def, field)
      : field.type === "relation" && field.relation !== undefined
        ? admin.findResource(relationResource(field))
        : undefined;
  return target?.def.operations.list === true
    ? { target, key: relationKey(field, target.def) }
    : undefined;
}

function valuesOf(value: unknown): string[] {
  if (value === undefined || value === null || value === "") return [];
  return (Array.isArray(value) ? value : [value]).map(String);
}

function valueOf(def: ResourceDef, row: Row, key: string | undefined): string {
  return String(key === undefined ? recordId(def, row) : row[key]);
}

export function optionLabels(
  def: ResourceDef,
  rows: readonly Row[],
  ids: readonly string[],
  key?: string,
): FilterOption[] {
  const tree = isHierarchical(def) ? buildTree(def, rows) : [];
  return ids.flatMap((id) => {
    const row = rows.find((candidate) => valueOf(def, candidate, key) === id);
    if (row === undefined) return [];
    const title = recordFace(def, row).title ?? id;
    const ancestors = pathTo(tree, String(recordId(def, row)))
      .slice(0, -1)
      .map((node) => node.label);
    return [{ value: id, label: [...ancestors, title].join(PATH_SEPARATOR) }];
  });
}

function RelationValues({
  target,
  valueKey,
  values,
}: {
  readonly target: AdminResource;
  readonly valueKey: string | undefined;
  readonly values: readonly string[];
}): ReactElement | null {
  const { t } = useTranslation();
  const [first, ...rest] = values;
  if (first === undefined) return null;
  return (
    <span data-slot="relation-values" className="flex min-w-0 items-center gap-1">
      <ListedRelation resource={target} id={first} field={valueKey} />
      {rest.length === 0 ? null : (
        <span className="shrink-0 text-xs text-text-secondary tabular-nums">
          {t(($) => $.filters.more, { count: rest.length })}
        </span>
      )}
    </span>
  );
}

function relationEditor(target: AdminResource, valueKey: string | undefined) {
  return function RelationEditor({
    field,
    operator,
    value,
    onValueChange,
    commit,
  }: FilterEditorProps) {
    const multiple = operator.arity === "many";
    const selected = valuesOf(value);
    const pick = (id: Id) => {
      const key = String(id);
      if (!multiple) {
        onValueChange(key);
        commit(key);
        return;
      }
      const next = selected.includes(key)
        ? selected.filter((item) => item !== key)
        : [...selected, key];
      onValueChange(next);
      commit(next, { close: false });
    };
    return (
      <div data-slot="filter-editor" className="w-72">
        <RecordOptions
          target={target}
          selected={selected}
          label={field.label}
          multiple={multiple}
          valueKey={valueKey}
          onPick={pick}
        />
      </div>
    );
  };
}

export function withRelationValues(
  admin: Admin,
  client: QueryClient,
  def: ResourceDef,
  fields: readonly FilterField[],
): FilterField[] {
  return fields.map((field) => {
    const found = relationTarget(admin, def, field.id);
    if (found === undefined) return field;
    const { target, key } = found;
    const load = async (id: string): Promise<Row | undefined> => {
      if (key === undefined) return target.load(id);
      const page = await target.list({
        filters: [{ field: key, op: "eq", value: id }],
        sort: [],
        page: { kind: "offset", page: 1, perPage: 1 },
      });
      return page.items[0];
    };
    return {
      ...field,
      type: "select",
      editor: relationEditor(target, key),
      resolveValues: async (ids: string[]) => {
        const list = await uncancelled(() => client.fetchQuery(optionsQuery(target)));
        const known = new Set(list.items.map((row) => valueOf(target.def, row, key)));
        const loaded = await Promise.all(ids.filter((id) => !known.has(id)).map(load));
        const rows = [...list.items, ...loaded.filter((row) => row !== undefined)];
        return optionLabels(target.def, rows, ids, key);
      },
      renderValue: ({ value }) => (
        <RelationValues target={target} valueKey={key} values={valuesOf(value)} />
      ),
    };
  });
}
