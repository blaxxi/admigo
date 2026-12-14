import * as React from "react";
import {
  filterControlSizes,
  filterReadOnlyProps,
  isFilterLocked,
  useFilterActions,
  useFilterChipAutoOpen,
  useFilterChipFocused,
  useFilterFocusEmpty,
  useFilterFocusStore,
  useFilterRender,
  useFilterReorderable,
} from "@/shared/ui/reui/filters/filters-context";
import {
  FilterMenu,
  useFilterOptions,
  useFilterValueResolution,
} from "@/shared/ui/reui/filters/filters-editors";
import {
  collapseFilterPath,
  FILTER_MENU_CLASS,
  FILTER_MENU_LABEL_CLASS,
  formatFilterPath,
  getFilterField,
  getFilterFieldChain,
} from "@/shared/ui/reui/filters/filters-lib";
import {
  coerceFilterValue,
  getFilterArity,
  getFilterOperator,
  operatorTakesValue,
  visibleFilterOperators,
} from "@/shared/ui/reui/filters/filters-operators";
import {
  findFilterNode,
  findFilterRule,
  isFilterGroup,
} from "@/shared/ui/reui/filters/filters-query";
import type {
  FilterEditorProps,
  FilterField,
  FilterGroupNode,
  FilterOperator,
  FilterRule,
} from "@/shared/ui/reui/filters/filters-types";

import { cn } from "cn";
import { Button } from "@/shared/ui/shadcn/button";
import { ButtonGroup, ButtonGroupText } from "@/shared/ui/shadcn/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/shadcn/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/ui/shadcn/tooltip";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowRight01Icon,
  CornerDownRightIcon,
  Copy01Icon,
  ArrowDataTransferHorizontalIcon,
  Layers01Icon,
  SlidersHorizontalIcon,
  Delete02Icon,
  Cancel01Icon,
  MoreVerticalIcon,
} from "@hugeicons/core-free-icons";

type ChipSegment = "operator" | "value" | "menu";

const noopAutoFocusRef: React.RefCallback<HTMLElement> = () => {};

function defaultValueDisplay<V>(
  value: V | undefined,
  operator: FilterOperator | undefined,
  resolveOption: (value: string) => { label: string } | undefined,
  labels: ReturnType<typeof useFilterActions>["labels"],
  fieldPlaceholder?: string,
  optionBacked?: boolean,
): string {
  const emptyLabel = optionBacked
    ? labels.selectPlaceholder
    : (fieldPlaceholder ?? labels.valuePlaceholder);
  if (value === undefined || value === null || value === "") {
    return emptyLabel;
  }

  if (getFilterArity(operator) === "range" && Array.isArray(value)) {
    const [from, to] = value as unknown[];
    return labels.valueRange(String(from ?? ""), String(to ?? ""));
  }

  if (Array.isArray(value)) {
    const values = value.map(String);
    if (values.length === 0) return emptyLabel;
    const [only] = values;
    if (values.length === 1 && only !== undefined) {
      return resolveOption(only)?.label ?? only;
    }
    return labels.valueCount(values.length);
  }

  if (typeof value === "boolean")
    return resolveOption(String(value))?.label ?? (value ? "True" : "False");

  return resolveOption(String(value))?.label ?? String(value);
}

function valueWithIcon<V>(
  value: V | undefined,
  text: string,
  resolveOption: (value: string) => { icon?: React.ReactNode } | undefined,
): React.ReactNode {
  const single =
    value === undefined || value === null || Array.isArray(value)
      ? Array.isArray(value) && value.length === 1
        ? String(value[0])
        : null
      : String(value);
  const icon = single ? resolveOption(single)?.icon : null;
  if (!icon) return text;
  return (
    <span className="flex items-center gap-1.5">
      {icon}
      {text}
    </span>
  );
}

function FilterPathSeparator() {
  return (
    <HugeiconsIcon
      icon={ArrowRight01Icon}
      strokeWidth={1.5}
      aria-hidden="true"
      data-slot="chevron"
      className="text-muted-foreground mx-[3px] inline-block size-3 shrink-0 self-center align-[calc(0.3635em_-_0.375rem)]"
    />
  );
}

function FilterPathEllipsis({ full }: { full: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              aria-hidden="true"
              data-slot="filter-path-ellipsis"
              className="text-muted-foreground shrink-0 self-center"
            >
              ...
            </span>
          }
        />
        <TooltipContent>{full}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export interface FilterRuleDisplay {
  pathText: string;
  pathLabel: React.ReactNode;
  pathCollapsed: boolean;
  operatorLabel: string;
  valueLabel: React.ReactNode;
  valueText: string;
  valueFullText: string;
  valueEmpty: boolean;
}

export function useFilterRuleDisplay<V, O>(
  rule: FilterRule<V>,
  field: FilterField<V, O> | undefined,
  operator: FilterOperator | undefined,
): FilterRuleDisplay {
  const actions = useFilterActions<V, O>();
  const render = useFilterRender<V, O>();
  const optionsState = useFilterOptions<V, O>(field, false);

  const values =
    rule.value === undefined || rule.value === null
      ? []
      : Array.isArray(rule.value)
        ? (rule.value as unknown[])
        : [rule.value];

  useFilterValueResolution(field, values);

  const pathText = formatFilterPath(actions.index, rule.path, actions.labels.pathSeparator);

  const chain = getFilterFieldChain(actions.index, rule.path);
  const segments = collapseFilterPath(chain, {
    maxSegments: actions.maxPathSegments,
    collapse: actions.pathCollapse,
  });
  const pathCollapsed = segments.some((segment) => segment.type === "ellipsis");
  const pathLabel = chain.length
    ? segments.map((segment, index) => (
        <React.Fragment
          key={segment.type === "field" ? `${index}:${segment.field.id}` : `${index}:ellipsis`}
        >
          {index > 0 ? <FilterPathSeparator /> : null}
          {segment.type === "field" ? (
            <span>{segment.field.label}</span>
          ) : (
            <FilterPathEllipsis full={pathText} />
          )}
        </React.Fragment>
      ))
    : pathText;

  const operatorLabel = operator
    ? rule.negated
      ? actions.labels.negated(operator.label)
      : operator.label
    : rule.operator || actions.labels.selectCondition;

  const valueEmpty =
    rule.value === undefined ||
    rule.value === null ||
    rule.value === ("" as unknown as V) ||
    values.length === 0;

  if (!field) {
    return {
      pathText,
      pathLabel,
      pathCollapsed,
      operatorLabel,
      valueLabel: "",
      valueText: "",
      valueFullText: "",
      valueEmpty,
    };
  }

  const valueContext = {
    value: rule.value,
    values,
    field,
    operator: operator ?? { value: rule.operator, label: rule.operator },
    options: values
      .map((entry) => optionsState.resolve(String(entry)))
      .filter(Boolean) as NonNullable<ReturnType<typeof optionsState.resolve>>[],
    labels: actions.labels,
  };

  const valueText = field.valueText
    ? field.valueText(valueContext)
    : defaultValueDisplay(
        rule.value,
        operator,
        optionsState.resolve,
        actions.labels,
        field.placeholder,
        field.type === "select" ||
          field.type === "multiselect" ||
          Boolean(field.options?.length) ||
          Boolean(field.loadOptions),
      );

  const valueLabel = render.renderValue
    ? render.renderValue(valueContext)
    : field.renderValue
      ? field.renderValue(valueContext)
      : valueWithIcon(rule.value, valueText, optionsState.resolve);

  const valueFullText =
    field.valueText ||
    !Array.isArray(rule.value) ||
    getFilterArity(operator) === "range" ||
    values.length < 2
      ? valueText
      : actions.labels.valueDetail(
          valueText,
          values.map((entry) => optionsState.resolve(String(entry))?.label ?? String(entry)),
        );

  return {
    pathText,
    pathLabel,
    pathCollapsed,
    operatorLabel,
    valueLabel,
    valueText,
    valueFullText,
    valueEmpty,
  };
}

interface FilterValueEditorProps<V = unknown, O = unknown> {
  rule: FilterRule<V>;
  field: FilterField<V, O>;
  operator: FilterOperator;
  open: boolean;
  onClose: (committed: boolean) => void;
}

function isBlankFilterValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

function FilterValueEditor<V, O>({
  rule,
  field,
  operator,
  open,
  onClose,
}: FilterValueEditorProps<V, O>) {
  const actions = useFilterActions<V, O>();
  const [draft, setDraft] = React.useState<V | undefined>(rule.value);

  React.useEffect(() => {
    if (open) setDraft(rule.value);
  }, [open, rule.value]);

  const options = useFilterOptions<V, O>(field, open);
  const editor = React.useMemo(
    () => actions.resolveEditor(field, operator),
    [actions, field, operator],
  );

  if (!editor) return null;

  const editorProps: FilterEditorProps<V, O> = {
    field,
    operator,
    value: draft,
    onValueChange: (next) => setDraft(next as V),
    host: "amend",
    autoFocusProps: {
      ref: noopAutoFocusRef,
      autoFocus: true,
    },
    commit: (next, commitOptions) => {
      actions.updateRule(rule.id, {
        value: (next === undefined ? draft : next) as V,
      });
      if (commitOptions?.close === false) return;
      onClose(true);
    },
    cancel: () => onClose(false),
    back: () => onClose(false),
    options,
    labels: actions.labels,
  };

  return <>{React.createElement(editor, editorProps)}</>;
}

function FilterStepHandoff({ onRelease }: { onRelease: () => void }) {
  React.useEffect(() => onRelease, [onRelease]);
  return null;
}

export interface FilterValuePopoverProps<V = unknown, O = unknown> {
  rule: FilterRule<V>;
  field: FilterField<V, O>;
  operator: FilterOperator | undefined;
  trigger: React.ReactElement;
  className?: string;
}

export function FilterValuePopover<V, O>({
  rule,
  field,
  operator,
  trigger,
  className,
}: FilterValuePopoverProps<V, O>) {
  const actions = useFilterActions<V, O>();
  const focusStore = useFilterFocusStore();
  const autoOpen = useFilterChipAutoOpen(rule.id) === "value";
  const [open, setOpen] = React.useState(false);
  const locked = isFilterLocked(actions);

  React.useEffect(() => {
    if (!autoOpen || open) return;
    if (!locked) setOpen(true);
    focusStore.set({ id: rule.id, segment: "value", autoOpen: false });
  }, [autoOpen, open, focusStore, rule.id, locked]);

  if (!operator || !actions.resolveEditor(field, operator)) {
    return React.cloneElement(trigger as React.ReactElement<Record<string, unknown>>, {
      disabled: actions.disabled,
      ...filterReadOnlyProps(actions),
    });
  }

  const dropIfBlank = () => {
    if (isBlankFilterValue(rule.value)) actions.removeNode(rule.id);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next && locked) return;
        setOpen(next);
        if (!next) dropIfBlank();
      }}
    >
      <PopoverTrigger
        render={trigger}
        disabled={actions.disabled}
        {...filterReadOnlyProps(actions)}
      />
      <PopoverContent align="start" className={cn("w-auto p-0", className)}>
        <FilterValueEditor<V, O>
          rule={rule}
          field={field}
          operator={operator}
          open={open}
          onClose={(committed) => {
            setOpen(false);
            focusStore.set({ id: rule.id, segment: "value", autoOpen: false });
            if (!committed) dropIfBlank();
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export interface FilterOperatorPopoverProps<V = unknown, O = unknown> {
  rule: FilterRule<V>;
  field: FilterField<V, O>;
  trigger: React.ReactElement;
  className?: string;
}

export function FilterOperatorPopover<V, O>({
  rule,
  field,
  trigger,
  className,
}: FilterOperatorPopoverProps<V, O>) {
  const actions = useFilterActions<V, O>();
  const focusStore = useFilterFocusStore();
  const autoOpen = useFilterChipAutoOpen(rule.id) === "operator";
  const [open, setOpen] = React.useState(false);
  const locked = isFilterLocked(actions);
  const handoff = React.useRef(false);
  const operators = actions.resolveOperators(field);

  const items = React.useMemo(
    () =>
      visibleFilterOperators(operators).map((entry) => ({
        value: entry.value,
        label: entry.label,
      })),
    [operators],
  );

  React.useEffect(() => {
    if (!autoOpen || open) return;
    handoff.current = false;
    if (!locked) setOpen(true);
    focusStore.set({ id: rule.id, segment: "operator", autoOpen: false });
  }, [autoOpen, open, focusStore, rule.id, locked]);

  const close = () => {
    handoff.current = false;
    setOpen(false);
    focusStore.set({ id: rule.id, segment: "operator", autoOpen: false });
  };

  const release = React.useCallback(() => {
    if (!handoff.current) return;
    focusStore.set({ id: rule.id, segment: "value", autoOpen: true });
  }, [focusStore, rule.id]);

  React.useEffect(
    () => () => {
      handoff.current = false;
    },
    [],
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next && locked) return;
        if (next) handoff.current = false;
        setOpen(next);
        if (!next && !handoff.current && !rule.operator) actions.removeNode(rule.id);
      }}
    >
      <PopoverTrigger
        render={trigger}
        disabled={actions.disabled}
        {...filterReadOnlyProps(actions)}
      />
      <PopoverContent
        align="start"
        finalFocus={() => !handoff.current}
        className={cn("w-auto min-w-40 p-0", className)}
      >
        <FilterStepHandoff onRelease={release} />
        <FilterMenu
          items={items}
          selected={rule.operator ? [rule.operator] : []}
          onSelectionChange={(values) => {
            const value = values[0];
            if (value === undefined) {
              close();
              if (!rule.operator) actions.removeNode(rule.id);
              return;
            }
            const chosen = getFilterOperator(operators, value);
            const building = !rule.operator;
            actions.updateRule(rule.id, {
              operator: value,
              value: coerceFilterValue(
                rule.value,
                getFilterOperator(operators, rule.operator),
                chosen,
              ) as V,
            });
            if (building && operatorTakesValue(chosen)) {
              handoff.current = true;
              setOpen(false);
              return;
            }
            close();
          }}
          labels={actions.labels}
          ariaLabel={field.label}
          searchPlaceholder={actions.labels.searchOperators}
          searchable={false}
          maxHeight={320}
        />
      </PopoverContent>
    </Popover>
  );
}

export function FilterMoveToMenuItems({ nodeId }: { nodeId: string }) {
  const actions = useFilterActions();
  const reorderable = useFilterReorderable();
  const locked = isFilterLocked(actions);
  const query = actions.getQuery();
  const found = findFilterNode(query, nodeId);
  if (!found || !found.parent) return null;

  const destinations: { id: string; label: string; size: number }[] = [];
  if (found.parent.id !== query.id) {
    destinations.push({
      id: query.id,
      label: actions.labels.moveToTopLevel,
      size: query.rules.length,
    });
  }

  let position = 0;
  const visit = (group: FilterGroupNode<unknown>, inside: boolean) => {
    for (const child of group.rules) {
      if (!isFilterGroup(child)) continue;
      position += 1;
      const within = inside || child.id === nodeId;
      if (!within && child.id !== found.parent!.id) {
        destinations.push({
          id: child.id,
          label: actions.labels.moveToGroup(position),
          size: child.rules.length,
        });
      }
      visit(child, within);
    }
  };
  visit(query, false);

  if (destinations.length === 0) return null;

  if (!reorderable) return null;

  return (
    <>
      {destinations.map((destination) => (
        <DropdownMenuItem
          key={destination.id}
          disabled={locked}
          onClick={() => actions.moveNodeTo(nodeId, destination.id, destination.size)}
        >
          <HugeiconsIcon icon={CornerDownRightIcon} strokeWidth={1.5} aria-hidden="true" />
          <span className={FILTER_MENU_LABEL_CLASS}>{destination.label}</span>
        </DropdownMenuItem>
      ))}
    </>
  );
}

function ruleEdits(
  actions: ReturnType<typeof useFilterActions>,
  ruleId: string,
): { duplicable: boolean; negatable: boolean } {
  if (!actions.operatorEditsOnly) return { duplicable: true, negatable: true };
  const rule = findFilterRule(actions.getQuery(), ruleId);
  const field = rule ? getFilterField(actions.index, rule.path) : undefined;
  if (!rule || !field) return { duplicable: false, negatable: false };
  const operators = actions.resolveOperators(field);
  const inverse = getFilterOperator(operators, rule.operator)?.inverse;
  return {
    duplicable: operators.length > 1,
    negatable: getFilterOperator(operators, inverse) !== undefined,
  };
}

export function FilterRuleMenuItems({
  ruleId,
  allowGrouping = false,
}: {
  ruleId: string;
  allowGrouping?: boolean;
}) {
  const actions = useFilterActions();
  const locked = isFilterLocked(actions);
  const { duplicable, negatable } = ruleEdits(actions, ruleId);
  return (
    <>
      {duplicable ? (
        <DropdownMenuItem disabled={locked} onClick={() => actions.duplicateNode(ruleId)}>
          <HugeiconsIcon icon={Copy01Icon} strokeWidth={1.5} aria-hidden="true" />
          <span className={FILTER_MENU_LABEL_CLASS}>{actions.labels.duplicate}</span>
        </DropdownMenuItem>
      ) : null}
      {negatable ? (
        <DropdownMenuItem disabled={locked} onClick={() => actions.negateRule(ruleId)}>
          <HugeiconsIcon
            icon={ArrowDataTransferHorizontalIcon}
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span className={FILTER_MENU_LABEL_CLASS}>{actions.labels.negate}</span>
        </DropdownMenuItem>
      ) : null}
      {allowGrouping ? (
        <DropdownMenuItem disabled={locked} onClick={() => actions.wrapNodeInGroup(ruleId)}>
          <HugeiconsIcon icon={Layers01Icon} strokeWidth={1.5} aria-hidden="true" />
          <span className={FILTER_MENU_LABEL_CLASS}>{actions.labels.wrapInGroup}</span>
        </DropdownMenuItem>
      ) : null}
      {allowGrouping ? <FilterMoveToMenuItems nodeId={ruleId} /> : null}
      {actions.convertToAdvanced && actions.variant !== "advanced" ? (
        <DropdownMenuItem onClick={() => actions.convertToAdvanced?.()}>
          <HugeiconsIcon icon={SlidersHorizontalIcon} strokeWidth={1.5} aria-hidden="true" />
          <span className={FILTER_MENU_LABEL_CLASS}>{actions.labels.convertToAdvanced}</span>
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuItem
        variant="destructive"
        disabled={locked}
        onClick={() => actions.removeNode(ruleId)}
      >
        <HugeiconsIcon icon={Delete02Icon} strokeWidth={1.5} aria-hidden="true" />
        <span className={FILTER_MENU_LABEL_CLASS}>{actions.labels.remove}</span>
      </DropdownMenuItem>
    </>
  );
}

export interface FilterChipProps<V = unknown> {
  rule: FilterRule<V>;
  index: number;
}

function FilterChipImpl<V, O>({ rule, index }: FilterChipProps<V>) {
  const actions = useFilterActions<V, O>();
  const render = useFilterRender<V, O>();
  const focusStore = useFilterFocusStore();
  const focused = useFilterChipFocused(rule.id);
  const noFocus = useFilterFocusEmpty();
  const locked = isFilterLocked(actions);
  const sizes = filterControlSizes(actions);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const isTabStop = focused || (noFocus && index === 0);

  const field = getFilterField(actions.index, rule.path);
  const operators = field ? actions.resolveOperators(field) : [];
  const operator = getFilterOperator(operators, rule.operator);

  const {
    pathText,
    pathLabel,
    pathCollapsed,
    operatorLabel,
    valueLabel,
    valueText,
    valueFullText,
    valueEmpty,
  } = useFilterRuleDisplay<V, O>(rule, field, operator);

  if (!field) {
    return (
      <ButtonGroup
        data-slot="filter-chip"
        data-unknown=""
        role="group"
        aria-label={actions.labels.filterLabel(rule.path.join(actions.labels.pathSeparator))}
        data-focused={focused || undefined}
        data-rule-id={rule.id}
        data-index={index}
        tabIndex={isTabStop ? 0 : -1}
        onFocusCapture={() => {
          if (!focused) focusStore.set({ id: rule.id, segment: null, autoOpen: false });
        }}
      >
        <ButtonGroupText className="bg-background dark:bg-input/30 text-muted-foreground">
          {rule.path.join(actions.labels.pathSeparator)}
        </ButtonGroupText>
        <Button
          variant="outline"
          size={sizes.icon}
          className="bg-background dark:bg-input/30"
          aria-label={actions.labels.remove}
          disabled={actions.disabled}
          {...filterReadOnlyProps(actions)}
          onClick={() => actions.removeNode(rule.id)}
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
        </Button>
      </ButtonGroup>
    );
  }

  if (render.renderChip) return <>{render.renderChip(rule)}</>;

  const focusSegment = (segment: ChipSegment) =>
    focusStore.set({ id: rule.id, segment, autoOpen: false });

  const incomplete = !rule.operator;

  const hasValue = Boolean(rule.operator) && operatorTakesValue(operator);

  const valueName = valueEmpty && !field.valueText ? actions.labels.noValue : valueText;

  return (
    <ButtonGroup
      data-slot="filter-chip"
      role="group"
      aria-label={actions.labels.filterLabel(
        `${pathText} ${operatorLabel}${hasValue ? ` ${valueName}` : ""}`.trim() +
          (incomplete ? `, ${actions.labels.incomplete}` : ""),
      )}
      data-focused={focused || undefined}
      data-incomplete={incomplete || undefined}
      data-rule-id={rule.id}
      tabIndex={isTabStop ? 0 : -1}
      className="min-w-0 max-w-full"
      onFocusCapture={() => {
        if (!focused) focusStore.set({ id: rule.id, segment: null, autoOpen: false });
      }}
      data-index={index}
    >
      <ButtonGroupText
        title={pathCollapsed ? undefined : pathText}
        className="bg-background dark:bg-input/30 cursor-default gap-1.5 shrink-0"
      >
        {field.icon}
        <span className="flex items-center">{pathLabel}</span>
      </ButtonGroupText>

      <FilterOperatorPopover
        rule={rule}
        field={field}
        trigger={
          <ButtonGroupText
            render={<button type="button" />}
            className={cn(
              "transition duration-fast hover:bg-accent bg-background dark:bg-input/30 cursor-default shrink-0",
              incomplete ? "text-foreground" : "text-muted-foreground",
            )}
            onPointerDown={() => focusSegment("operator")}
          >
            {operatorLabel}
          </ButtonGroupText>
        }
      />

      {hasValue ? (
        <FilterValuePopover
          rule={rule}
          field={field}
          operator={operator}
          trigger={
            <ButtonGroupText
              render={<button type="button" />}
              aria-label={locked ? valueFullText : valueText}
              title={valueFullText === valueText ? undefined : valueFullText}
              className={cn(
                "transition duration-fast hover:bg-accent bg-background dark:bg-input/30 cursor-default min-w-0 overflow-hidden",
                valueEmpty && "text-muted-foreground",
              )}
              onPointerDown={() => focusSegment("value")}
            >
              {valueLabel}
            </ButtonGroupText>
          }
        />
      ) : null}

      <DropdownMenu
        open={menuOpen}
        onOpenChange={(next) => {
          if (next && locked) return;
          setMenuOpen(next);
        }}
      >
        <DropdownMenuTrigger
          disabled={actions.disabled}
          {...filterReadOnlyProps(actions)}
          render={
            <Button
              variant="outline"
              size={sizes.icon}
              className="bg-background dark:bg-input/30"
              aria-label={actions.labels.chipMenu(field.label)}
              onPointerDown={() => focusSegment("menu")}
            />
          }
        >
          <HugeiconsIcon icon={MoreVerticalIcon} strokeWidth={1.5} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={cn(FILTER_MENU_CLASS, actions.menuClassName)}>
          <FilterRuleMenuItems ruleId={rule.id} />
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  );
}

export const FilterChip = React.memo(FilterChipImpl) as typeof FilterChipImpl;
