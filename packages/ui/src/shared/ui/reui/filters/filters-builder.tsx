import * as React from "react";
import {
  Cascader,
  CascaderEmpty,
  CascaderList,
  CascaderPanel,
  CascaderStatus,
} from "@/shared/ui/reui/cascader/cascader";
import { CascaderFooter } from "@/shared/ui/reui/cascader/cascader-footer";
import {
  CascaderBreadcrumb,
  CascaderInput,
  CascaderNav,
} from "@/shared/ui/reui/cascader/cascader-nav";
import type {
  CascaderActionItem,
  CascaderLabels,
  CascaderNode,
} from "@/shared/ui/reui/cascader/cascader-types";
import { CascaderVirtualItems } from "@/shared/ui/reui/cascader/cascader-virtual";
import {
  filterControlSizes,
  filterReadOnlyProps,
  useFilterActions,
  useFilterState,
} from "@/shared/ui/reui/filters/filters-context";
import {
  FILTER_FIELD_PICKER_CLASS,
  getFilterField,
  getFilterFieldCount,
  joinFilterPath,
  splitFilterPath,
} from "@/shared/ui/reui/filters/filters-lib";
import { getDefaultFilterOperator } from "@/shared/ui/reui/filters/filters-operators";
import type { FilterField } from "@/shared/ui/reui/filters/filters-types";

import { cn } from "cn";
import { Button } from "@/shared/ui/shadcn/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/shadcn/popover";
import { HugeiconsIcon } from "@hugeicons/react";
import { FilterAddIcon } from "@hugeicons/core-free-icons";

function toCascaderNodes<V, O>(
  fields: readonly FilterField<V, O>[],
  parentPath: string[] = [],
): CascaderNode<FilterField<V, O>>[] {
  return fields.map((field) => {
    const path = [...parentPath, field.id];
    const node: CascaderNode<FilterField<V, O>> = {
      value: joinFilterPath(path),
      label: field.label,
      icon: field.icon,
      description: field.description,
      keywords: field.keywords,
      disabled: field.disabled,
      data: field,
    };
    if (field.fields?.length) {
      node.children = toCascaderNodes(field.fields, path);
      node.count = getFilterFieldCount(field);
    }
    return node;
  });
}

export interface FilterFieldPickerProps {
  path: string[];
  onPathChange: (path: string[]) => void;
  query: string;
  onQueryChange: (query: string) => void;
  onSelect: (path: string[], defaultOperator: string | null) => void;
  maxHeight?: number;
  labels?: Partial<CascaderLabels>;
  actions?: CascaderActionItem[];
}

export function FilterFieldPicker<V, O>({
  path,
  onPathChange,
  query,
  onQueryChange,
  onSelect,
  maxHeight = 260,
  labels: labelsProp,
  actions: actionItems,
}: FilterFieldPickerProps) {
  const actions = useFilterActions<V, O>();

  const items = React.useMemo(() => toCascaderNodes(actions.index.roots), [actions.index]);

  const cascaderLabels = React.useMemo<Partial<CascaderLabels>>(
    () => ({
      search: actions.labels.searchFields,
      back: actions.labels.back,
      empty: actions.labels.empty,
      pathSeparator: actions.labels.pathSeparator.trim() || "/",
      itemCount: actions.labels.itemCount,
      branchAffordance: actions.labels.branchAffordance,
      rootLevel: actions.labels.fieldsLabel,
      panelLabel: actions.labels.fieldsLabel,
      resultsAnnouncement: actions.labels.resultsAnnouncement,
      actionsLabel: actions.labels.actionsLabel,
      ...labelsProp,
    }),
    [actions.labels, labelsProp],
  );

  return (
    <Cascader
      inline
      open
      onOpenChange={() => {}}
      items={items}
      searchScope="deep"
      indicator={false}
      path={path}
      onPathChange={onPathChange}
      inputValue={query}
      onInputValueChange={onQueryChange}
      value=""
      onValueChange={(value) => {
        const nextPath = splitFilterPath(value);
        const field = getFilterField(actions.index, nextPath);
        if (!field) return;
        onSelect(nextPath, getDefaultFilterOperator(field, actions.resolveOperators(field)));
      }}
      labels={cascaderLabels}
      actions={actionItems}
      maxHeight={maxHeight}
    >
      <CascaderPanel>
        <CascaderNav>
          <CascaderInput placeholder={actions.labels.searchFields} />
        </CascaderNav>
        <CascaderBreadcrumb />
        <CascaderEmpty />
        <CascaderList>
          <CascaderVirtualItems />
        </CascaderList>
        <CascaderFooter />
        <CascaderStatus />
      </CascaderPanel>
    </Cascader>
  );
}

function FieldStep<V, O>() {
  const actions = useFilterActions<V, O>();
  const { draft } = useFilterState<V>();

  return (
    <FilterFieldPicker<V, O>
      path={draft?.cascaderPath ?? []}
      onPathChange={(next) => actions.dispatchDraft({ type: "setCascaderPath", path: next })}
      query={draft?.query ?? ""}
      onQueryChange={(query) => actions.dispatchDraft({ type: "setQuery", query })}
      onSelect={(path, defaultOperator) =>
        actions.dispatchDraft({ type: "selectField", path, defaultOperator })
      }
    />
  );
}

export interface FiltersBuilderProps {
  trigger?: React.ReactNode;
  className?: string;
}

export function FiltersBuilder<V, O>({ trigger, className }: FiltersBuilderProps) {
  const actions = useFilterActions<V, O>();
  const sizes = filterControlSizes(actions);
  const { draft, ruleCount } = useFilterState<V>();
  const open = draft !== null && draft.ruleId === null;
  const committing = draft !== null && draft.ruleId === null && draft.status === "ready";
  const [instantExit, setInstantExit] = React.useState(false);
  if (committing && !instantExit) setInstantExit(true);
  else if (open && !committing && instantExit) setInstantExit(false);
  const compact = ruleCount > 0;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) actions.closeDraft();
        else actions.openCreate();
      }}
    >
      <PopoverTrigger
        disabled={actions.disabled}
        {...filterReadOnlyProps(actions)}
        render={
          trigger ? (
            (trigger as React.ReactElement)
          ) : (
            <Button
              variant="outline"
              size={compact ? sizes.icon : sizes.button}
              aria-label={compact ? actions.labels.addFilter : undefined}
              className="transition-[color,background-color,border-color,box-shadow]"
            >
              <HugeiconsIcon icon={FilterAddIcon} strokeWidth={1.5} />
              {compact ? null : actions.labels.addFilter}
            </Button>
          )
        }
      />
      <PopoverContent
        align="start"
        className={cn(
          FILTER_FIELD_PICKER_CLASS,
          instantExit &&
            cn(
              "data-ending-style:animate-none data-ending-style:transition-none",
              "data-[state=closed]:animate-none data-[state=closed]:transition-none",
            ),
          actions.fieldPickerClassName,
          className,
        )}
      >
        <FieldStep<V, O> />
      </PopoverContent>
    </Popover>
  );
}

export { toCascaderNodes };
