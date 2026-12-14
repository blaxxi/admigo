import { isRecord } from "@admigo/core/primitives";
import { AdminError } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import { useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import type { UseFormReturn } from "react-hook-form";
import { useTranslation } from "react-i18next";
import type { Branches } from "./form-branches";
import { submittedValues } from "./form-values";
import { serverErrors } from "./server-errors";

type Values = Record<string, unknown>;

export interface FormSubmit {
  readonly onUploadProgress?: (loaded: number, total: number) => void;
}

export interface FormFailure {
  readonly message: string;
  readonly reload: boolean;
  readonly reloadLabel?: string;
  readonly field?: string;
}

export interface FormAlert extends FormFailure {
  readonly title?: string;
}

export interface SubmitOptions {
  readonly methods: UseFormReturn<Values, Branches>;
  readonly fields: readonly FieldDef[];
  readonly names: readonly string[];
  readonly hidden: ReadonlySet<string>;
  readonly onSubmit: (values: Values, submit: FormSubmit) => Promise<unknown>;
  readonly describeError: ((error: unknown) => FormFailure | undefined) | undefined;
  readonly openStep: (names: readonly string[]) => void;
}

export interface Submission {
  readonly alert: FormAlert | undefined;
  readonly dismiss: () => void;
  readonly refused: boolean;
  readonly done: boolean;
  readonly upload: number | undefined;
  readonly onKeyDown: (event: KeyboardEvent<HTMLFormElement>) => void;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

const TYPED = 'input:not([type="hidden"]), textarea, select, [contenteditable="true"]';
const SUBMIT_KEY = "Enter";

function holdsFile(value: unknown): boolean {
  if (value instanceof Blob) return true;
  if (Array.isArray(value)) return value.some(holdsFile);
  return isRecord(value) && Object.values(value).some(holdsFile);
}

function focusFirstInvalid(target: EventTarget | null): void {
  const form = target instanceof HTMLElement ? target.closest("form") : null;
  requestAnimationFrame(() => {
    const first = (form ?? document).querySelector<HTMLElement>(
      '[aria-invalid="true"], [data-invalid]',
    );
    const own = first?.matches(TYPED) === true || first?.hasAttribute("data-invalid") !== true;
    const typed = own ? undefined : first?.querySelector<HTMLElement>(TYPED);
    const control = own ? undefined : first?.querySelector<HTMLElement>("button");
    (typed ?? control ?? first)?.focus();
  });
}

export function useFormSubmit({
  methods,
  fields,
  names,
  hidden,
  onSubmit,
  describeError,
  openStep,
}: SubmitOptions): Submission {
  const { t } = useTranslation();
  const [alert, setAlert] = useState<FormAlert | undefined>(undefined);
  const [done, setDone] = useState(false);
  const [refused, setRefused] = useState(false);
  const [upload, setUpload] = useState<number | undefined>(undefined);
  const conflict = (): FormAlert => ({
    title: t(($) => $.states.conflict.title),
    message: t(($) => $.states.conflict.description),
    reload: true,
    reloadLabel: t(($) => $.states.conflict.action),
  });
  const fail = (error: unknown) => {
    const mapped = serverErrors(error, names);
    const described = mapped === undefined ? describeError?.(error) : undefined;
    if (described?.field !== undefined && names.includes(described.field)) {
      setRefused(true);
      openStep([described.field]);
      methods.setError(
        described.field,
        { type: "server", message: described.message },
        { shouldFocus: true },
      );
      return;
    }
    if (mapped === undefined) {
      setAlert(
        described ??
          (error instanceof AdminError && error.kind === "conflict" ? conflict() : undefined),
      );
      return;
    }
    setRefused(mapped.fields.length > 0);
    openStep(mapped.fields.map(({ name }) => name));
    mapped.fields.forEach(({ name, message }, index) =>
      methods.setError(name, { type: "server", message }, { shouldFocus: index === 0 }),
    );
    setAlert(mapped.form === undefined ? undefined : { message: mapped.form, reload: false });
  };
  const submit = methods.handleSubmit(
    async (values) => {
      setAlert(undefined);
      setRefused(false);
      try {
        const sent = submittedValues(fields, values);
        for (const name of hidden) delete sent[name];
        await onSubmit(
          sent,
          holdsFile(sent)
            ? {
                onUploadProgress: (loaded, total) =>
                  setUpload(total > 0 ? Math.min(loaded / total, 1) : undefined),
              }
            : {},
        );
        setDone(true);
      } catch (error) {
        fail(error);
      } finally {
        setUpload(undefined);
      }
    },
    (invalid) => {
      setRefused(false);
      openStep(Object.keys(invalid));
      focusFirstInvalid(document.activeElement);
    },
  );
  return {
    alert,
    dismiss: () => setAlert(undefined),
    refused,
    done,
    upload,
    onKeyDown: (event) => {
      if (event.key === SUBMIT_KEY && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        event.stopPropagation();
        void submit();
      }
    },
    onSubmit: (event) => {
      event.stopPropagation();
      void submit(event);
    },
  };
}
