import { isSelectionBody } from "../operations/selection-body.js";
import { actionConfirmTitle } from "../i18n/keys.js";
import { withoutUndefined } from "../internal/defined.js";
import { intentSegment } from "../operations/intent.js";
import type { OperationDef, ActionConfirm, ActionDef, ActionPlacement } from "../model/index.js";
import type { OperationOverride } from "./types.js";
import { nameWords } from "../primitives/name.js";
import { ownEntry } from "../internal/own-entry.js";

const DESTRUCTIVE_VERBS: ReadonlySet<string> = new Set([
  "delete",
  "destroy",
  "remove",
  "purge",
  "wipe",
  "cancel",
  "refund",
  "void",
  "archive",
  "ban",
  "rollback",
  "revoke",
  "reject",
  "deactivate",
  "suspend",
  "unpublish",
  "terminate",
  "expire",
  "reset",
]);
const BULK_PREFIX = "bulk";

type OperationOverrides = Readonly<Record<string, OperationOverride>> | undefined;

function intentVerb(operation: OperationDef): string | undefined {
  const words = nameWords(intentSegment(operation));
  return words[0] === BULK_PREFIX ? words[1] : words[0];
}

function isDestructiveByConvention(operation: OperationDef): boolean {
  if (operation.method === "get") return false;
  const verb = intentVerb(operation);
  return operation.method === "delete" || (verb !== undefined && DESTRUCTIVE_VERBS.has(verb));
}

const PATH_PARAM = /\{([^/{}]+)\}/g;

function fillable(
  operation: OperationDef,
  resourcePath: string | undefined,
  picked: ReadonlySet<string>,
): boolean {
  const inherited = new Set([...(resourcePath ?? "").matchAll(PATH_PARAM)].map((m) => m[1]));
  const open = operation.params.filter(
    (param) =>
      param.in === "path" &&
      param.key === undefined &&
      !inherited.has(param.name) &&
      !picked.has(param.name),
  );
  return open.length <= 1;
}

function inferPlacement(
  operation: OperationDef,
  resourcePath: string | undefined,
  picked: ReadonlySet<string>,
): readonly ActionPlacement[] {
  switch (operation.scope) {
    case "member":
      return fillable(operation, resourcePath, picked) ? ["row", "detail"] : [];
    case "collection":
      return isSelectionBody(operation) ? ["bulk"] : ["list"];
    case "other":
      return [];
  }
}

function lowercaseFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function defaultConfirm(label: string): ActionConfirm {
  return { title: `Confirm ${lowercaseFirst(label)}`, titleTranslation: actionConfirmTitle(label) };
}

function placed(override: OperationOverride | undefined): boolean {
  return override?.placement !== undefined || override?.variants !== undefined;
}

function resolveAction(
  operation: OperationDef,
  override: OperationOverride | undefined,
  resourcePath: string | undefined,
  trigger: boolean,
): ActionDef {
  const destructive =
    override?.destructive ??
    (operation.caution === "destructive" || isDestructiveByConvention(operation));
  const cautious = destructive || operation.caution === "confirm";
  const confirm = override?.confirm ?? (cautious ? defaultConfirm(operation.label) : undefined);
  return {
    operationId: operation.id,
    ...(operation.resource !== undefined && { resource: operation.resource }),
    label: operation.label,
    placement:
      override?.placement ??
      (trigger
        ? ["detail"]
        : inferPlacement(operation, resourcePath, new Set(Object.keys(override?.params ?? {})))),
    destructive,
    ...(placed(override) && { explicit: true as const }),
    ...withoutUndefined({
      confirm,
      visibleWhen: override?.visibleWhen,
      successMessage: override?.successMessage,
      successLink: override?.successLink,
      menu: override?.menu,
      menuHeading: override?.menuHeading,
      input: override?.input,
      params: override?.params,
      result: override?.result,
      redirect: override?.redirect,
      disabledWhen: override?.disabledWhen,
      disabledReason: override?.disabledReason,
      items: override?.items,
      review: override?.review,
      idempotencyKey: override?.idempotencyKey,
      conflict: override?.conflict,
      lockAfterAmbiguous: override?.lockAfterAmbiguous,
    }),
  };
}

function variantsOf(action: ActionDef, override: OperationOverride | undefined): ActionDef[] {
  const variants = override?.variants;
  if (variants === undefined) return [action];
  return variants.map((variant) => ({
    ...action,
    label: variant.label,
    destructive: variant.destructive ?? action.destructive,
    ...withoutUndefined({
      input: variant.input === undefined ? action.input : { ...action.input, ...variant.input },
      visibleWhen: variant.visibleWhen ?? action.visibleWhen,
      confirm: variant.confirm ?? action.confirm,
      successMessage: variant.successMessage ?? action.successMessage,
      successLink: variant.successLink ?? action.successLink,
      disabledWhen: variant.disabledWhen ?? action.disabledWhen,
      disabledReason: variant.disabledReason ?? action.disabledReason,
      hint: variant.hint,
      review: variant.review ?? action.review,
      idempotencyKey: variant.idempotencyKey ?? action.idempotencyKey,
      conflict: variant.conflict ?? action.conflict,
      lockAfterAmbiguous: variant.lockAfterAmbiguous ?? action.lockAfterAmbiguous,
      fields: variant.fields,
    }),
  }));
}

function placedElsewhere(action: ActionDef, override: OperationOverride | undefined): ActionDef[] {
  return (override?.placements ?? []).flatMap((extra) => {
    const variants = extra.variants ?? override?.variants;
    return variantsOf(
      {
        ...action,
        resource: extra.resource,
        placement: extra.placement ?? override?.placement ?? ["detail"],
        explicit: true,
        ...(extra.input === undefined ? {} : { input: { ...action.input, ...extra.input } }),
      },
      variants === undefined ? undefined : { variants },
    );
  });
}

export function resolveActions(
  operations: readonly OperationDef[],
  overrides: OperationOverrides,
  resourcePaths: ReadonlyMap<string, string> = new Map(),
  triggers: ReadonlySet<string> = new Set(),
  embedded: ReadonlySet<string> = new Set(),
): readonly ActionDef[] {
  return operations
    .filter(
      (operation) =>
        (operation.crud === undefined && !embedded.has(operation.id)) ||
        placed(ownEntry(overrides, operation.id)),
    )
    .flatMap((operation) => {
      const override = ownEntry(overrides, operation.id);
      const action = resolveAction(
        operation,
        override,
        operation.resource === undefined ? undefined : resourcePaths.get(operation.resource),
        triggers.has(operation.id),
      );
      return [...variantsOf(action, override), ...placedElsewhere(action, override)];
    })
    .filter((action) => action.placement.length > 0 || action.explicit === true);
}
