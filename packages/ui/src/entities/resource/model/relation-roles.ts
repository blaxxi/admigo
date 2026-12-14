import type { FieldDef, ResourceDef } from "@admigo/core";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { listArchetypes } from "./archetype";
import { childShape } from "./child-shape";
import type { ChildShape } from "./child-shape";
import { relationResource } from "./presentation";
import type { FindResource } from "./archetype";
import { isAssigneeName } from "./vocabulary";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];

const KEY_SUFFIX = /_?(by|id)$/i;
const SHAPE_RANK: Readonly<Record<ChildShape, number>> = { thread: 0, work: 1, audit: 3 };

function assigned(relation: RelationDef): boolean {
  return isAssigneeName(relation.foreignKey);
}
const LABEL_ID = /\s+id$/i;

export interface RolePhrases {
  readonly acted: (noun: string, act: string) => string | undefined;
  readonly role: (noun: string, role: string) => string;
}

function shared(def: ResourceDef, relation: RelationDef): boolean {
  return (def.relations ?? []).some(
    (other) => other !== relation && other.resource === relation.resource,
  );
}

function soleAssignment(def: ResourceDef, relation: RelationDef): boolean {
  return (
    assigned(relation) &&
    !(def.relations ?? []).some(
      (other) => other !== relation && other.resource === relation.resource && assigned(other),
    )
  );
}

function compact(text: string): string {
  return text.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, "");
}

function act(key: FieldDef): string {
  const stem = key.name.replace(KEY_SUFFIX, "").replaceAll(/[_-]+/g, " ").trim();
  return (stem === "" ? key.name : stem).toLocaleLowerCase();
}

export function relationRoles(
  def: ResourceDef,
  find: FindResource,
  relationLabel: (def: ResourceDef, relation: RelationDef) => string,
  fieldLabel: (def: ResourceDef, field: FieldDef) => string,
  resourceLabel: (def: ResourceDef) => string,
  phrases: RolePhrases,
): ReadonlyMap<string, string> {
  return new Map(
    (def.relations ?? []).map((relation) => {
      const target = find(relation.resource);
      const named = relationLabel(def, relation);
      const renamed = target === undefined ? named : resourceLabel(target);
      const key = target?.fields.find((field) => field.name === relation.foreignKey);
      const acted = key === undefined ? undefined : phrases.acted(renamed, act(key));
      if (!shared(def, relation) || target === undefined || key === undefined) {
        const name =
          compact(named) === compact(relation.resource) && compact(renamed) !== compact(named)
            ? renamed
            : named;
        return [relation.name, acted ?? name];
      }
      const role = fieldLabel(target, key).replace(LABEL_ID, "").toLocaleLowerCase();
      return [relation.name, acted ?? phrases.role(renamed, role === "" ? act(key) : role)];
    }),
  );
}

export function recordRelations(
  def: ResourceDef,
  all: readonly ResourceDef[],
): readonly RelationDef[] {
  const declared = def.relations ?? [];
  const pivots = new Set(declared.map((relation) => relation.through));
  const inferred = all.flatMap((child): RelationDef[] => {
    if (child.name === def.name || !child.operations.list || pivots.has(child.name)) return [];
    return child.fields
      .filter(
        (field) =>
          field.type === "relation" &&
          field.relation?.kind === "belongsTo" &&
          relationResource(field) === def.name &&
          field.filterOps?.includes("eq") !== false &&
          !child.fields.some((other) => other.name === `${field.name}_id`) &&
          !declared.some(
            (relation) => relation.resource === child.name && relation.foreignKey === field.name,
          ),
      )
      .map((field): RelationDef => {
        const name = `${child.name}_${field.name}`;
        return {
          name,
          label: child.label,
          resource: child.name,
          foreignKey: field.name,
          kind: "hasMany",
          ...def.relationSettings?.[name],
        };
      });
  });
  const hidden = new Set(def.hiddenRelations);
  const relations = [
    ...declared.filter((relation) => relation.kind !== "hasMany" || !pivots.has(relation.resource)),
    ...inferred.filter((relation) => !hidden.has(relation.name) && !hidden.has(relation.resource)),
  ];
  const find = (name: string) => all.find((candidate) => candidate.name === name);
  const rank = (relation: RelationDef): number => {
    const child = find(relation.resource);
    const shape = child === undefined ? "work" : childShape(child, relation.foreignKey, find);
    return SHAPE_RANK[shape] + (shape === "work" && !assigned(relation) ? 1 : 0);
  };
  return relations.toSorted((left, right) => rank(left) - rank(right));
}

export function useRecordRelations(def: ResourceDef): readonly RelationDef[] {
  const admin = useAdmin();
  return useMemo(
    () =>
      recordRelations(
        def,
        admin.resources.map((resource) => resource.def),
      ),
    [admin, def],
  );
}

export function useListedRelations(def: ResourceDef): readonly RelationDef[] {
  const relations = useRecordRelations(def);
  const reads = useSettings().sections?.[def.name]?.reads;
  return useMemo(() => {
    const placed = new Set((reads ?? []).map((source) => source.operation));
    return placed.size === 0
      ? relations
      : relations.filter(
          (relation) => relation.operationId === undefined || !placed.has(relation.operationId),
        );
  }, [relations, reads]);
}

export function featuredRelations(def: ResourceDef, find: FindResource): ReadonlySet<string> {
  const pivots = new Set((def.relations ?? []).map((relation) => relation.through));
  return new Set(
    (def.relations ?? []).flatMap((relation) => {
      const target = find(relation.resource);
      if (target === undefined || pivots.has(relation.resource)) return [];
      if (shared(def, relation) && !soleAssignment(def, relation)) return [];
      return listArchetypes(target, find)[0] === "feed" ? [] : [relation.name];
    }),
  );
}

export function useRelationNames(def: ResourceDef): ReadonlyMap<string, string> {
  const admin = useAdmin();
  const label = useLabel();
  const { t } = useTranslation();
  const relations = useRecordRelations(def);
  return useMemo(
    () =>
      relationRoles(
        { ...def, relations },
        (name) => admin.findResource(name)?.def,
        label.relation,
        label.field,
        label.resource,
        {
          acted: (noun, act) => {
            const phrase = t(($) => $.record.relationActed, { noun, act });
            return phrase.trim() === "" ? undefined : phrase;
          },
          role: (noun, role) => t(($) => $.record.relationRole, { noun, role }),
        },
      ),
    [admin, def, relations, label, t],
  );
}
