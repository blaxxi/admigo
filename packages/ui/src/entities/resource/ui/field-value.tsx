import { cn } from "cn";
import type { ReactElement } from "react";
import { useAdmin } from "@/shared/api";
import { Cell } from "./cells";

export interface FieldValueProps {
  readonly resource: string;
  readonly field: string;
  readonly value: unknown;
  readonly record?: Readonly<Record<string, unknown>>;
  readonly className?: string;
}

export function FieldValue({
  resource,
  field: name,
  value,
  record,
  className,
}: FieldValueProps): ReactElement {
  const { def } = useAdmin().resource(resource);
  const field = def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) throw new Error(`"${resource}" has no field "${name}".`);
  return (
    <span data-slot="field-value" className={cn("inline-flex max-w-full min-w-0", className)}>
      <Cell def={def} field={field} record={{ ...record, [name]: value }} value={value} />
    </span>
  );
}
