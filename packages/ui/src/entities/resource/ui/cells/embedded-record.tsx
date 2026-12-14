import { isEmptyValue, isId, isRecord } from "@admigo/core/primitives";
import type { FieldDef } from "@admigo/core";
import { Link } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { Separated } from "@/shared/ui/blocks";
import { embeddedDef, embeddedTarget } from "../../model/embedded";
import { factPriority, isKeyLike } from "../../model/field-roles";
import { titleField } from "../../model/presentation";
import { useRecordFace } from "../../model/content-locale";
import { Cell } from "./cell";
import { RecordMark, RelationChip } from "./record-cells";

type Row = Readonly<Record<string, unknown>>;

const FACTS = 2;

function useTargetPath(field: FieldDef, value: Row): { resource: string; id: string } | undefined {
  const admin = useAdmin();
  const name = embeddedTarget(
    field,
    admin.resources.map((resource) => resource.def.name),
  );
  const target = admin.findResource(name);
  if (target === undefined || !target.def.operations.get) return undefined;
  const key = value[target.def.idField];
  return isId(key) ? { resource: target.def.name, id: String(key) } : undefined;
}

export function EmbeddedChip({
  field,
  value,
}: {
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement | null {
  const def = embeddedDef(field);
  if (def === undefined || !isRecord(value)) return null;
  return <RelationChip def={def} record={value} />;
}

export function EmbeddedCard({
  field,
  value,
}: {
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement | null {
  const def = embeddedDef(field);
  const row = isRecord(value) ? value : {};
  const path = useTargetPath(field, row);
  const face = useRecordFace();
  const label = useLabel();
  if (def === undefined || !isRecord(value)) return null;
  const shown = face(def, value);
  const title = titleField(def);
  const facts = def.fields
    .filter(
      (part) =>
        part !== title &&
        part.name !== def.idField &&
        !isKeyLike(part) &&
        part.type !== "object" &&
        part.type !== "list" &&
        !isEmptyValue(value[part.name]),
    )
    .map((part, index) => ({ part, index, rank: factPriority(part) }))
    .sort((left, right) => left.rank - right.rank || left.index - right.index)
    .slice(0, FACTS)
    .map(({ part }) => part);
  const body = (
    <>
      <RecordMark face={shown} size={32} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium text-text-strong">
          {shown.title ?? String(shown.id ?? "")}
        </span>
        {facts.length === 0 ? null : (
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-text-secondary">
            <Separated>
              {facts.map((part) => (
                <span key={part.name} className="flex min-w-0 items-center">
                  <span className="sr-only">{label.field(def, part)}</span>
                  <Cell def={def} field={part} record={value} />
                </span>
              ))}
            </Separated>
          </span>
        )}
      </span>
    </>
  );
  const frame = "-mx-1.5 flex min-h-10 min-w-0 items-center gap-2 rounded-md px-1.5 outline-none";
  return (
    <div data-slot="embedded-record" className="flex min-w-0 flex-col">
      {path === undefined ? (
        <span className={frame}>{body}</span>
      ) : (
        <Link
          to={ROUTE_PATHS.record}
          params={path}
          className={`${frame} transition-colors duration-instant hover:bg-fill-subtle focus-visible:focus-ring`}
        >
          {body}
        </Link>
      )}
    </div>
  );
}
