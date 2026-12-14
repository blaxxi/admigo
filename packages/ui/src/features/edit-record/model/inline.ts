import { isRecord } from "@admigo/core/primitives";
import { AdminError, evaluateRule } from "@admigo/core";
import type { AdminForm, AdminResource, FieldDef, ResourceDef } from "@admigo/core";
import { isEqual } from "es-toolkit/predicate";
import { useCallback, useMemo, useRef, useState } from "react";
import { isPhone, recordId, rowKey, usePermissions } from "@/entities/resource";
import { useFormat } from "@/shared/i18n";
import { storedPhone } from "@/shared/lib";
import type { PhoneCountry } from "@/shared/lib";
import { isMultiline } from "./form-sections";
import {
  editableFields,
  editValues,
  formValues,
  submittedValues,
  withoutBlankTranslations,
} from "./form-values";
import { useInvokeOnRecord, useUpdateRecord } from "./mutations";
import { serverErrors } from "./server-errors";

type Row = Readonly<Record<string, unknown>>;

export interface InlineTarget {
  readonly field: FieldDef;
  readonly locale?: string;
  readonly read: (row: Row) => unknown;
  readonly patch: (value: unknown) => Row;
  readonly editable?: (row: Row) => boolean;
}

export function inlineEditable(target: InlineTarget | undefined, row: Row): boolean {
  return target !== undefined && (target.editable?.(row) ?? true);
}

function lockedBy(field: FieldDef): ((row: Row) => boolean) | undefined {
  const rule = field.disabledWhen;
  return rule === undefined ? undefined : (row) => !evaluateRule(rule, { ...row });
}

function guarded(target: InlineTarget): InlineTarget {
  const editable = lockedBy(target.field);
  return editable === undefined ? target : { ...target, editable };
}

function relationId(value: unknown): unknown {
  return isRecord(value) ? (value.id ?? null) : value;
}

function ownValue(field: FieldDef, value: unknown): unknown {
  if (field.type === "relation") return relationId(value);
  if (field.type === "date" && typeof value === "string") return value.slice(0, 10);
  return value ?? null;
}

function viaTarget(shown: FieldDef): InlineTarget | undefined {
  if (shown.editVia === undefined) return undefined;
  return guarded({
    field: shown,
    read: (row) => ownValue(shown, row[shown.name]),
    patch: (value) => ({ [shown.name]: value }),
  });
}

function inlineTarget(
  def: ResourceDef,
  form: AdminForm | undefined,
  shown: FieldDef,
): InlineTarget | undefined {
  const via = viaTarget(shown);
  if (via !== undefined) return via;
  if (form === undefined || !def.operations.update) return undefined;
  const writable = editableFields(form.fields, def.idField);
  const twin =
    shown.type === "relation"
      ? writable.find((field) => field.name === `${shown.name}_id` && field.type === "relation")
      : undefined;
  if (twin !== undefined) {
    return guarded({
      field: twin,
      read: (row) => relationId(row[twin.name] ?? row[shown.name]) ?? null,
      patch: (value) => ({ [twin.name]: value, [shown.name]: null }),
    });
  }
  const own = writable.find((field) => field.name === shown.name);
  if (own === undefined || own.type === "list" || own.type === "object") return undefined;
  return guarded({
    field: own,
    read: (row) => ownValue(own, row[own.name]),
    patch: (value) => ({ [own.name]: value }),
  });
}

export function sameValue(left: unknown, right: unknown): boolean {
  if (isRecord(left) || isRecord(right)) return isEqual(left, right);
  if ((left === null || left === undefined || left === "") && (right ?? "") === "") return true;
  return String(left) === String(right) && typeof left === typeof right;
}

export function inlinePayload(
  def: ResourceDef,
  fields: readonly FieldDef[],
  row: Row | undefined,
  patch: Row,
): Row {
  const route = def.writes?.update;
  if (row === undefined || route === undefined || route.partial === true) return patch;
  const writable = editableFields(fields, def.idField);
  const names = new Set(writable.map((field) => field.name));
  const own = Object.fromEntries(Object.entries(patch).filter(([name]) => names.has(name)));
  const current = formValues(writable, {}, editValues(def, row));
  const known = Object.fromEntries(
    Object.entries(current).filter(([name]) => Object.hasOwn(row, name)),
  );
  return { ...submittedValues(writable, known), ...own };
}

function cleaned(field: FieldDef, value: unknown): unknown {
  return withoutBlankTranslations([field], { [field.name]: value })[field.name];
}

async function stored(field: FieldDef, value: unknown, home: PhoneCountry): Promise<unknown> {
  return cleaned(
    field,
    isPhone(field) && typeof value === "string" ? await storedPhone(value, home) : value,
  );
}

async function inlineIssue(
  form: AdminForm,
  field: FieldDef,
  value: unknown,
  home: PhoneCountry,
): Promise<string | undefined> {
  const schema = form.fieldSchemas[field.name];
  if (schema === undefined) return undefined;
  const result = await schema["~standard"].validate(await stored(field, value, home));
  return result.issues === undefined ? undefined : result.issues.map((issue) => issue.message)[0];
}

function inlineFailure(error: unknown, field: FieldDef): string | undefined {
  const mapped = serverErrors(error, [field.name]);
  if (mapped === undefined) return undefined;
  return mapped.fields.find((entry) => entry.name === field.name)?.message ?? mapped.form;
}

export type InlineOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string | undefined; readonly field: FieldDef };

export interface InlineEdit {
  readonly target: InlineTarget;
  readonly value: unknown;
}

export interface PendingEdit {
  readonly row: Row;
  readonly values: Row;
  readonly cell: string | undefined;
}

export interface InlineSave {
  readonly target: (field: FieldDef) => InlineTarget | undefined;
  readonly check: (edit: InlineEdit) => Promise<string | undefined>;
  readonly save: (row: Row, edits: readonly InlineEdit[], cell?: string) => Promise<InlineOutcome>;
  readonly shown: (row: Row) => Row;
  readonly pending: readonly PendingEdit[];
}

interface Settled {
  readonly row: Row;
  readonly outcome: InlineOutcome;
}

export function useInlineSave(resource: AdminResource): InlineSave {
  const { def } = resource;
  const home = useFormat().phoneCountry;
  const { mutateAsync } = useUpdateRecord(resource, { toast: false });
  const invoke = useInvokeOnRecord(resource).mutateAsync;
  const updatable = usePermissions(resource).update.allowed;
  const form = useMemo(
    () => (updatable ? resource.form("update") : undefined),
    [resource, updatable],
  );
  const [pending, setPending] = useState<readonly PendingEdit[]>([]);
  const settling = useRef(new Map<string, Promise<Settled>>());

  const target = useCallback((field: FieldDef) => inlineTarget(def, form, field), [def, form]);

  const check = useCallback(
    ({ target, value }: InlineEdit) =>
      form === undefined || target.field.editVia !== undefined
        ? Promise.resolve(undefined)
        : inlineIssue(form, target.field, value, home),
    [form, home],
  );

  const write = useCallback(
    async ({ target: { field }, value }: InlineEdit, row: Row): Promise<void> => {
      const id = recordId(def, row);
      if (id === undefined)
        throw new AdminError("notFound", `${def.name} has a record without an id`);
      const via = field.editVia;
      if (via === undefined) {
        const patch = { [field.name]: await stored(field, value, home) };
        await mutateAsync({ id, data: inlinePayload(def, form?.fields ?? [], row, patch) });
      } else {
        const param = via.param ?? field.name;
        await invoke({ operation: via.operation, id, param, value });
      }
    },
    [def, form, home, invoke, mutateAsync],
  );

  const save = useCallback(
    async (row: Row, edits: readonly InlineEdit[], cell?: string): Promise<InlineOutcome> => {
      const writeAll = async (from: Row): Promise<Settled> => {
        let current = from;
        for (const edit of edits) {
          const { field } = edit.target;
          try {
            await write(edit, current);
          } catch (error: unknown) {
            const message = inlineFailure(error, field);
            return { row: current, outcome: { ok: false, message, field } };
          }
          current = { ...current, ...edit.target.patch(edit.value) };
        }
        return { row: current, outcome: { ok: true } };
      };
      const key = rowKey(def, row);
      const earlier = settling.current.get(key);
      const settled =
        earlier === undefined ? writeAll(row) : earlier.then((last) => writeAll(last.row));
      settling.current.set(key, settled);
      const values = Object.assign({}, ...edits.map((edit) => edit.target.patch(edit.value)));
      const own = { row, values, cell };
      setPending((current) => [...current, own]);
      const { outcome } = await settled;
      if (settling.current.get(key) === settled) settling.current.delete(key);
      setPending((current) => current.filter((edit) => edit !== own));
      return outcome;
    },
    [def, write],
  );

  const shown = useCallback(
    (row: Row): Row => {
      const key = rowKey(def, row);
      return pending
        .filter((edit) => rowKey(def, edit.row) === key)
        .reduce((merged, edit) => ({ ...merged, ...edit.values }), row);
    },
    [def, pending],
  );

  return useMemo(
    () => ({ target, check, save, shown, pending }),
    [check, pending, save, shown, target],
  );
}

const WIDE: ReadonlySet<FieldDef["type"]> = new Set(["relation", "datetime"]);

export function opensWide(field: FieldDef): boolean {
  return WIDE.has(field.type) || isPhone(field) || (field.type === "text" && isMultiline(field));
}

export function nextInCycle(field: FieldDef, current: unknown): unknown {
  const values = field.enumValues;
  if (field.format !== "cycle" || values === undefined || values.length === 0) return undefined;
  const at = values.findIndex((value) => value === current);
  return values[(at + 1) % values.length];
}
