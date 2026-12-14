import type { FieldDef } from "@admigo/core";
import type { ComponentType, ReactElement } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { useKindFormat } from "@/shared/config";
import type { FilteredValue, KindFormat, KindParts } from "@/shared/config";
import { FilterTextEditor } from "@/shared/ui/reui";
import type { AnyFilterEditor, FilterEditorProps, FilterField } from "@/shared/ui/reui";
import type { KindOf } from "../model/filter-fields";

const EDITORS = new WeakMap<ComponentType<FilteredValue>, WeakMap<FieldDef, AnyFilterEditor>>();

function kindEditor(
  Filter: ComponentType<FilteredValue>,
  def: FieldDef,
  resource: string | undefined,
): AnyFilterEditor {
  const byField = EDITORS.get(Filter) ?? new WeakMap<FieldDef, AnyFilterEditor>();
  EDITORS.set(Filter, byField);
  const cached = byField.get(def);
  if (cached !== undefined) return cached;
  function KindFilterEditor(props: FilterEditorProps<unknown, unknown>): ReactElement {
    const { operator, value, onValueChange, commit, cancel } = props;
    const format = useKindFormat(resource);
    const op = def.filterOps?.find((candidate) => candidate === operator.value);
    if (op === undefined) return <FilterTextEditor {...props} />;
    return (
      <div
        data-slot="filter-editor"
        className="flex w-full min-w-0 flex-col gap-2 p-2"
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }}
      >
        <ErrorBoundary fallback={<FilterTextEditor {...props} />}>
          <Filter
            value={value}
            operator={op}
            field={def}
            format={format}
            onChange={onValueChange}
            onCommit={(next) => commit(next)}
          />
        </ErrorBoundary>
      </div>
    );
  }
  byField.set(def, KindFilterEditor);
  return KindFilterEditor;
}

export function withKindEditors(
  fields: readonly FieldDef[],
  filters: readonly FilterField[],
  kindOf: KindOf,
  format?: KindFormat,
): FilterField[] {
  return filters.map((filter) => {
    const def = fields.find((field) => field.name === filter.id);
    const kind: KindParts | undefined = def === undefined ? undefined : kindOf(def);
    if (def === undefined || kind?.Filter === undefined) return filter;
    return { ...filter, editor: kindEditor(kind.Filter, def, format?.resource) };
  });
}
