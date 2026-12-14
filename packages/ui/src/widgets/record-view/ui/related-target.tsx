import type { Id } from "@admigo/core";
import type { ReactNode } from "react";
import { useRelatedRecord, recordId } from "@/entities/resource";
import type { RelatedTarget } from "../model/related-target";
import { idOf } from "@/shared/lib";

export function KeyedTarget({
  found,
  children,
}: {
  readonly found: RelatedTarget;
  readonly children: (id: Id) => ReactNode;
}): ReactNode {
  const { target, value, keyedBy } = found;
  const { record } = useRelatedRecord(target, value, keyedBy !== undefined, keyedBy);
  if (keyedBy === undefined) return children(found.id);
  const id = record === undefined ? undefined : idOf(recordId(target.def, record));
  return id === undefined ? null : children(id);
}
