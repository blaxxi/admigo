import type { EnumValue, Translation } from "../model/index.js";

const ACTION_CONFIRM_TITLE_KEY = "actions.confirm.title";

type TranslationTarget =
  | { readonly resource: string }
  | { readonly resource: string; readonly field: string }
  | { readonly resource: string; readonly field: string; readonly value: EnumValue }
  | { readonly resource: string; readonly relation: string }
  | { readonly operation: string };

export function actionConfirmTitle(label: string): Translation {
  return { key: ACTION_CONFIRM_TITLE_KEY, params: { label } };
}

export function translationKey(target: TranslationTarget): string {
  if ("operation" in target) return `operations.${target.operation}.label`;
  if ("relation" in target) return `resources.${target.resource}.relations.${target.relation}`;
  if ("value" in target) {
    return `resources.${target.resource}.enums.${target.field}.${String(target.value)}`;
  }
  if ("field" in target) return `resources.${target.resource}.fields.${target.field}`;
  return `resources.${target.resource}.label`;
}
