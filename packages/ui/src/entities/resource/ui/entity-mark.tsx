import { cn } from "cn";
import type { ReactElement } from "react";
import { useAdmin } from "@/shared/api";
import type { AvatarSize } from "@/shared/ui/identity";
import { useRecordFace } from "../model/content-locale";
import { RecordMark } from "./cells";

type Row = Readonly<Record<string, unknown>>;

export interface EntityMarkProps {
  readonly resource: string;
  readonly record: Row;
  readonly size?: AvatarSize;
  readonly className?: string;
}

export function EntityMark({
  resource,
  record,
  size = 20,
  className,
}: EntityMarkProps): ReactElement | null {
  const admin = useAdmin();
  const face = useRecordFace();
  const def = admin.resources.find((candidate) => candidate.def.name === resource)?.def;
  if (def === undefined) return null;
  return (
    <span data-slot="entity-mark" className={cn("inline-flex shrink-0", className)}>
      <RecordMark face={face(def, record)} size={size} />
    </span>
  );
}
