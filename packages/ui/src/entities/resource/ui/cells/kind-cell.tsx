import type { FieldDef, ResourceDef } from "@admigo/core";
import { use } from "react";
import type { ReactElement } from "react";
import { ErrorBoundary } from "react-error-boundary";
import type { KindFormat, KindParts } from "@/shared/config";
import { DetailValue, TextCell } from "./values";

export interface KindCellProps {
  readonly kind: KindParts;
  readonly text: string;
  readonly def: ResourceDef;
  readonly field: FieldDef;
  readonly record: Readonly<Record<string, unknown>>;
  readonly value: unknown;
  readonly format: KindFormat;
}

export function KindCell({
  kind,
  text,
  def,
  field,
  record,
  value,
  format,
}: KindCellProps): ReactElement {
  const detailed = use(DetailValue);
  const Part = detailed ? kind.Value : kind.Cell;
  const plain = <TextCell>{text}</TextCell>;
  if (Part === undefined) return plain;
  const part = (
    <Part
      value={value}
      fallback={plain}
      field={field}
      resource={def}
      record={record}
      format={format}
    />
  );
  return (
    <ErrorBoundary fallback={plain} resetKeys={[value]}>
      {kind.native ? (
        part
      ) : (
        <span data-slot="kind-cell" data-kind={kind.name} className="flex min-w-0 items-center">
          {part}
        </span>
      )}
    </ErrorBoundary>
  );
}
