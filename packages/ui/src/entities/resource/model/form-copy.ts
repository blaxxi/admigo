import type { ResourceDef } from "@admigo/core";
import { useTranslation } from "react-i18next";
import { useTemplate } from "./use-template";
import { useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";

type Row = Readonly<Record<string, unknown>>;

export interface StepCopy {
  readonly title: string;
  readonly description?: string;
  readonly submit: string;
  readonly submitting?: string;
  readonly uploading?: string;
  readonly done?: string;
}

export interface CreateCopy extends StepCopy {
  readonly label: string;
  readonly createNew: string;
}

function given(
  copy: {
    readonly description?: string;
    readonly submitting?: string;
    readonly uploading?: string;
    readonly done?: string;
  } = {},
) {
  return {
    ...(copy.description === undefined ? {} : { description: copy.description }),
    ...(copy.submitting === undefined ? {} : { submitting: copy.submitting }),
    ...(copy.uploading === undefined ? {} : { uploading: copy.uploading }),
    ...(copy.done === undefined ? {} : { done: copy.done }),
  };
}

export function useCreateCopies(): (def: ResourceDef) => CreateCopy {
  const { t } = useTranslation();
  const label = useLabel();
  const { forms } = useSettings();
  return (def) => {
    const copy = forms?.[def.name]?.copy?.create;
    const item = label.resourceOneInline(def);
    const title =
      item === undefined ? t(($) => $.list.newPlain) : t(($) => $.list.newRecord, { item });
    return {
      label: copy?.label ?? copy?.title ?? title,
      title: copy?.title ?? title,
      submit:
        copy?.submit ??
        (item === undefined ? t(($) => $.form.create) : t(($) => $.form.createRecord, { item })),
      createNew:
        item === undefined ? t(($) => $.form.createNewPlain) : t(($) => $.form.createNew, { item }),
      ...given(copy),
    };
  };
}

export function useCreateCopy(def: ResourceDef): CreateCopy {
  return useCreateCopies()(def);
}

export interface EditCopy extends Omit<StepCopy, "title"> {
  readonly title: (name: string) => string;
}

export function useEditCopy(def: ResourceDef | undefined): (record: Row) => EditCopy {
  const { t } = useTranslation();
  const fill = useTemplate();
  const { title, description, submit, ...rest } =
    useSettings().forms?.[def?.name ?? ""]?.copy?.edit ?? {};
  return (record) => {
    const filled = (template: string | undefined) =>
      template === undefined ? undefined : fill(template, record, def === undefined ? {} : { def });
    const described = filled(description);
    const titled = filled(title);
    return {
      ...given(rest),
      ...(described === undefined ? {} : { description: described }),
      title: (name) => titled ?? t(($) => $.shell.editRecord, { title: name }),
      submit: filled(submit) ?? t(($) => $.form.save),
    };
  };
}
