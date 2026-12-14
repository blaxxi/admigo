import type { evaluateRule, ResourceDef } from "@admigo/core";
import { get } from "es-toolkit/compat";
import { rulePaths, useRelatedRecords, relationResource } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { relatedTarget } from "./related-target";

type Row = Readonly<Record<string, unknown>>;
type Rule = Parameters<typeof evaluateRule>[0];

const SEPARATOR = ".";

export function useLinkedPaths(def: ResourceDef, record: Row, paths: readonly string[]): Row {
  const admin = useAdmin();
  const wanted = paths.flatMap((path) => {
    const [head = "", ...rest] = path.split(SEPARATOR);
    if (rest.length === 0 || get(record, path) !== undefined) return [];
    const field = def.fields.find((candidate) => candidate.name === head);
    if (field === undefined || relationResource(field) === undefined) return [];
    const found = relatedTarget(admin, def, field, record);
    return found === undefined || !found.target.def.operations.get
      ? []
      : [{ path, rest: rest.join(SEPARATOR), found }];
  });
  const records = useRelatedRecords(
    wanted.map(({ found }) => ({ resource: found.target, id: found.value, key: found.keyedBy })),
  );
  return Object.fromEntries(
    wanted.flatMap(({ path, rest }, index) => {
      const linked = records[index];
      return linked === undefined ? [] : [[path, get(linked, rest)]];
    }),
  );
}

export function useRuleRecord(def: ResourceDef, record: Row, rules: readonly Rule[]): Row {
  const linked = useLinkedPaths(def, record, [...new Set(rules.flatMap(rulePaths))]);
  return { ...record, ...linked };
}
