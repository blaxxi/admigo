import { evaluateRule } from "@admigo/core";
import type { ActionDef, Admin, AdminResource, OperationDef } from "@admigo/core";
import { isFieldOperation } from "@/entities/resource";
import { fillAction } from "@/shared/api";

type Placement = ActionDef["placement"][number];

const SELECTION_FIELDS: ReadonlySet<string> = new Set(["selection", "ids"]);

export interface PlacedAction {
  readonly action: ActionDef;
  readonly operation: OperationDef;
  readonly needsForm: boolean;
  readonly disabled: boolean;
  readonly disabledReason?: string;
  readonly templateLabel?: string;
  readonly worded?: {
    readonly title: string;
    readonly body?: string;
    readonly submit: string;
  };
}

function operationOf(admin: Admin, action: ActionDef): OperationDef | undefined {
  return admin.config.operations.find((operation) => operation.id === action.operationId);
}

export interface ActionGroup {
  readonly menu: string;
  readonly items: readonly PlacedAction[];
}

export type PlacedEntry = PlacedAction | ActionGroup;

export function opensDialog(placed: PlacedAction): boolean {
  return (
    placed.needsForm || placed.action.confirm !== undefined || placed.action.destructive === true
  );
}

export function isGroup(entry: PlacedEntry): entry is ActionGroup {
  return "items" in entry;
}

export function groupByMenu(placed: readonly PlacedAction[]): readonly PlacedEntry[] {
  const groups = new Map<string, PlacedAction[]>();
  return placed.flatMap((item): PlacedEntry[] => {
    const menu = item.action.menu;
    if (menu === undefined) return [item];
    const known = groups.get(menu);
    if (known !== undefined) {
      known.push(item);
      return [];
    }
    const items = [item];
    groups.set(menu, items);
    return [{ menu, items }];
  });
}

export function entryMatches(entry: PlacedEntry, key: string): boolean {
  return isGroup(entry)
    ? entry.menu === key || entry.items.some((item) => item.action.operationId === key)
    : entry.action.operationId === key || entry.action.label === key || entry.templateLabel === key;
}

export function formFields(operation: OperationDef, action?: ActionDef): readonly string[] {
  const mapped = new Set(Object.keys(action?.input ?? {}));
  const fixed = operation.crud !== undefined && mapped.size > 0;
  const body = (operation.body?.fields ?? [])
    .filter((field) => !fixed || field.required)
    .map((field) => field.name)
    .filter((name) => !SELECTION_FIELDS.has(name) && !mapped.has(name));
  return [...body, ...Object.keys(action?.params ?? {})];
}

export function actionsAt(
  admin: Admin,
  resource: AdminResource,
  placement: Placement,
  values: Readonly<Record<string, unknown>> = {},
  page?: Readonly<Record<string, unknown>>,
): readonly PlacedAction[] {
  return resource.actions.flatMap((action): PlacedAction[] => {
    if (!action.placement.includes(placement)) return [];
    const operation = operationOf(admin, action);
    if (operation === undefined) return [];
    if (operation.method === "get" && action.redirect === undefined && operation.download !== true)
      return [];
    if (action.explicit !== true && isFieldOperation(resource.def, operation)) return [];
    if (action.visibleWhen !== undefined && !evaluateRule(action.visibleWhen, { ...values })) {
      return [];
    }
    const disabled =
      action.disabledWhen !== undefined && evaluateRule(action.disabledWhen, { ...values });
    const reason =
      disabled && action.disabledReason !== undefined
        ? fillAction(action.disabledReason, { record: values })
        : undefined;
    const templated = action.label.includes("{");
    return [
      {
        action: templated
          ? {
              ...action,
              label: fillAction(action.label, { record: values, ...(page && { page }) }),
            }
          : action,
        ...(templated && { templateLabel: action.label }),
        operation,
        needsForm: formFields(operation, action).length > 0,
        disabled,
        ...(reason === undefined ? {} : { disabledReason: reason }),
      },
    ];
  });
}

export function rowUpdate(admin: Admin, resource: AdminResource): OperationDef | undefined {
  if (resource.def.operations.get) return undefined;
  return admin.config.operations.find(
    (operation) => operation.resource === resource.def.name && operation.crud === "update",
  );
}
