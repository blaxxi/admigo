import { isId, isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Id, ResourceDef } from "@admigo/core";
import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { recordQuery } from "./record-queries";
import { useAdmin } from "@/shared/api";
import { inlineLabel, useFormat, useLabel } from "@/shared/i18n";
import { useContentLocale } from "./content-locale";
import { isPerson, recordFace, recordId, relationResource, rowKey } from "./presentation";
import {
  directName,
  distinctField,
  nameRelations,
  recordName,
  shortId,
  titleId,
} from "./record-name";
import type { NameContext, RelatedName } from "./record-name";

type Row = Readonly<Record<string, unknown>>;

interface Wanted {
  readonly target: AdminResource;
  readonly id: Id;
}

const NO_DEF: ResourceDef = {
  name: "",
  label: "",
  path: "",
  idField: "",
  fields: [],
  operations: { list: false, get: false, create: false, update: false, delete: false },
};

function sameKey(left: Wanted, right: Wanted): boolean {
  return left.target.def.name === right.target.def.name && String(left.id) === String(right.id);
}

interface Settled {
  readonly data: readonly unknown[];
  readonly pending: boolean;
}

function settledRecords(
  results: readonly {
    readonly data: unknown;
    readonly isPending: boolean;
    readonly fetchStatus: string;
  }[],
): Settled {
  return {
    data: results.map((result) => result.data),
    pending: results.some((result) => result.isPending && result.fetchStatus === "fetching"),
  };
}

interface NameLookup {
  readonly name: (record: Row) => string;
  readonly pending: boolean;
}

function useNameLookup(shown: ResourceDef | undefined, records: readonly Row[]): NameLookup {
  const def = shown ?? NO_DEF;
  const admin = useAdmin();
  const label = useLabel();
  const format = useFormat();
  const { t } = useTranslation();
  const { locale } = useContentLocale();
  const wanted = useMemo(
    () =>
      records
        .flatMap((row) =>
          nameRelations(def, row).flatMap(({ resource, id }): Wanted[] => {
            const target = admin.findResource(resource);
            return target === undefined ? [] : [{ target, id }];
          }),
        )
        .filter((item, index, all) => all.findIndex((other) => sameKey(other, item)) === index),
    [admin, def, records],
  );
  const loaded = useQueries({
    queries: wanted.map(({ target, id }) => ({
      ...recordQuery(target, id, { batched: true }),
      retry: false,
    })),
    combine: settledRecords,
  });
  const name = useMemo(() => {
    const known = (resource: string, value: unknown): Row | undefined => {
      if (isRecord(value)) return value;
      if (!isId(value)) return undefined;
      const index = wanted.findIndex(
        ({ target, id }) => target.def.name === resource && String(id) === String(value),
      );
      const data = loaded.data[index];
      return isRecord(data) ? data : undefined;
    };
    const context: NameContext = {
      one: label.resourceOne(def) ?? label.resource(def),
      locale,
      relation: (field: FieldDef, value: unknown): RelatedName | undefined => {
        const resource = relationResource(field);
        const target = admin.findResource(resource)?.def;
        const other = resource === undefined ? undefined : known(resource, value);
        if (target === undefined || other === undefined) return undefined;
        const id = recordId(target, other);
        const title =
          directName(target, other, locale) ??
          (id === undefined || titleId(id) === undefined
            ? undefined
            : t(($) => $.shell.recordTitle, { id: titleId(id) }));
        return title === undefined ? undefined : { title, person: isPerson(target) };
      },
      enumLabel: (field, value) => label.enumValue(def, field, value),
      joinIn: (member, group) => t(($) => $.shell.recordJoin, { member, group }),
      acted: (actor, action) =>
        t(($) => $.shell.recordActed, { actor, action: inlineLabel(action, format.locale) }),
      idText: (id) => t(($) => $.shell.recordTitle, { id }),
      period: (value, unit) => format.period(value, unit),
    };
    return (record: Row) => recordName(def, record, context);
  }, [admin, def, format, label, loaded.data, locale, t, wanted]);
  return { name, pending: loaded.pending };
}

export function useRecordNames(
  shown: ResourceDef | undefined,
  records: readonly Row[],
): (record: Row) => string {
  return useNameLookup(shown, records).name;
}

export interface RecordNameState {
  readonly name?: string;
  readonly pending: boolean;
}

export function useRecordNameState(
  shown: ResourceDef | undefined,
  record: Row | undefined,
): RecordNameState {
  const rows = useMemo(() => (record === undefined ? [] : [record]), [record]);
  const { name, pending } = useNameLookup(shown, rows);
  return shown === undefined || record === undefined
    ? { pending }
    : { name: name(record), pending };
}

export function useRecordName(
  shown: ResourceDef | undefined,
  record: Row | undefined,
): string | undefined {
  return useRecordNameState(shown, record).name;
}

export function useIdName(): (def: ResourceDef, id: Id) => string {
  const label = useLabel();
  const { t } = useTranslation();
  return (def, id) => {
    const shown = titleId(id);
    return shown === undefined
      ? (label.resourceOne(def) ?? label.resource(def))
      : t(($) => $.shell.recordTitle, { id: shown });
  };
}

export function useRowName(): (def: ResourceDef, row: Row) => string {
  const idName = useIdName();
  const { locale } = useContentLocale();
  return (def, row) => recordFace(def, row, locale).title ?? idName(def, rowKey(def, row));
}

export function useTellApart(
  def: ResourceDef,
  rows: readonly Row[],
): (row: Row) => string | undefined {
  const label = useLabel();
  const format = useFormat();
  const { t } = useTranslation();
  const { locale } = useContentLocale();
  return useMemo(() => {
    const groups = new Map<string, Row[]>();
    for (const row of rows) {
      const title = recordFace(def, row, locale).title;
      if (title === undefined) continue;
      groups.set(title, [...(groups.get(title) ?? []), row]);
    }
    const told = new Map<Row, string>();
    const duplicates = [...groups.values()].filter((group) => group.length > 1);
    const shared = distinctField(def, duplicates);
    for (const group of duplicates) {
      const field = shared ?? distinctField(def, [group]);
      for (const row of group) {
        const value = field === undefined ? undefined : row[field.name];
        const id = recordId(def, row);
        const shown =
          field === undefined || value === undefined || value === null
            ? undefined
            : field.type === "enum" && (typeof value === "string" || typeof value === "number")
              ? label.enumValue(def, field, value)
              : field.type === "date" && typeof value === "string"
                ? format.date(value)
                : field.type === "datetime" && typeof value === "string"
                  ? format.dateTime(value)
                  : typeof value === "number"
                    ? format.number(value)
                    : String(value);
        const text =
          shown === undefined || field === undefined
            ? id === undefined
              ? undefined
              : `#${shortId(id)}`
            : t(($) => $.record.tellApart, { field: label.field(def, field), value: shown });
        if (text !== undefined) told.set(row, text);
      }
    }
    return (row: Row) => told.get(row);
  }, [def, rows, label, format, locale, t]);
}
