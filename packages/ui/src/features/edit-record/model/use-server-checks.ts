import { AdminError } from "@admigo/core";
import type { AdminForm, FieldDef, Id } from "@admigo/core";
import { useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { useTranslation } from "react-i18next";
import type { Branches } from "./form-branches";
import { serverErrors } from "./server-errors";

type Values = Record<string, unknown>;

export type Check = "checking" | "ok" | "uncheckable";

export interface ServerChecks {
  readonly checks: Readonly<Record<string, Check>>;
  readonly mark: (name: string, state: Check | undefined) => void;
  readonly check: (field: FieldDef) => Promise<void>;
  readonly save: (field: FieldDef) => Promise<void>;
}

export interface ServerCheckOptions {
  readonly methods: UseFormReturn<Values, Branches>;
  readonly form: AdminForm;
  readonly recordId: Id | undefined;
  readonly autosave: ((name: string, value: unknown) => Promise<unknown>) | undefined;
  readonly fieldLabel: (field: FieldDef) => string;
}

export function useServerChecks({
  methods,
  form,
  recordId,
  autosave,
  fieldLabel,
}: ServerCheckOptions): ServerChecks {
  const { t } = useTranslation();
  const [checks, setChecks] = useState<Readonly<Record<string, Check>>>({});
  const aborts = useRef(new Map<string, AbortController>());
  const mark = (name: string, state: Check | undefined) =>
    setChecks((current) => {
      const next = { ...current };
      if (state === undefined) delete next[name];
      else next[name] = state;
      return next;
    });
  const save = async (field: FieldDef) => {
    const name = field.name;
    if (autosave === undefined || !(await methods.trigger(name))) return;
    const value: unknown = methods.getValues(name);
    const before: unknown = methods.formState.defaultValues?.[name];
    try {
      await autosave(name, value);
      methods.resetField(name, { defaultValue: value });
    } catch (error: unknown) {
      methods.setValue(name, before, { shouldDirty: false });
      const message = serverErrors(error, [name])?.fields.find((entry) => entry.name === name);
      methods.setError(name, {
        message: message?.message ?? t(($) => $.inlineEdit.failed, { field: fieldLabel(field) }),
      });
    }
  };
  const check = async (field: FieldDef) => {
    if (field.check === undefined || !methods.getFieldState(field.name).isDirty) return;
    if (!(await methods.trigger(field.name))) return;
    aborts.current.get(field.name)?.abort();
    const abort = new AbortController();
    aborts.current.set(field.name, abort);
    const values = methods.getValues();
    const options =
      recordId === undefined ? { signal: abort.signal } : { id: recordId, signal: abort.signal };
    mark(field.name, "checking");
    try {
      await form.checkField(field.name, values, options);
      if (!abort.signal.aborted) mark(field.name, "ok");
    } catch (error) {
      if (abort.signal.aborted) return;
      if (error instanceof AdminError && error.kind === "validation") {
        const message = error.fieldErrors?.[field.name]?.join(" ");
        mark(field.name, undefined);
        if (message !== undefined) methods.setError(field.name, { type: "server", message });
      } else {
        mark(field.name, "uncheckable");
      }
    }
  };
  return { checks, mark, check, save };
}
