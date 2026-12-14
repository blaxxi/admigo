import type { AdminForm, FieldDef, Id, OperationDef } from "@admigo/core";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useForm } from "react-hook-form";
import type { UseFormReturn } from "react-hook-form";
import { holds, SUBJECT } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import type { FormSettings } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import { idOf } from "@/shared/lib";
import { dateRanges } from "../model/date-ranges";
import type { Branches } from "../model/form-branches";
import { formSections, marksOptional } from "../model/form-sections";
import { editableFields, formValues } from "../model/form-values";
import { scopedResolver, useResolverMessages } from "../model/form-resolver";
import { useFormRules, useRuleContext, useSiblings } from "../model/use-form-rules";
import { useFormSteps } from "../model/use-form-steps";
import { useFormSubmit } from "../model/use-form-submit";
import type { FormFailure, FormSubmit } from "../model/use-form-submit";
import { useOneOf } from "../model/use-one-of";
import { cachedPicked } from "../model/use-picked";
import { useServerChecks } from "../model/use-server-checks";
import { useTemplates } from "../model/use-templates";
import { Consent, consentKey } from "./consent";
import { CompactFormBody, PageFormBody } from "./form-body";
import { FormButtons } from "./form-buttons";
import { fieldRenderer } from "./form-field-engine";
import type { FormLayout } from "./form-field-engine";
import { FormFeedback, FormNotices } from "./form-feedback";
import type { ExtraSection, FormPreviewSlot } from "./form-page";
import { FormShell } from "./form-shell";
import { hasPreselect, Preselect } from "./preselect";

export type { FormFailure, FormSubmit } from "../model/use-form-submit";
export type { FormLayout } from "./form-field-engine";
export type { ExtraSection, FormPreviewSlot } from "./form-page";

type Values = Record<string, unknown>;

export interface RecordFormProps {
  readonly form: AdminForm;
  readonly record?: Readonly<Values>;
  readonly subject?: Readonly<Values>;
  readonly scope?: Readonly<Values>;
  readonly recordId?: Id;
  readonly idField?: string;
  readonly only?: readonly string[];
  readonly titleField?: string;
  readonly layout?: FormLayout;
  readonly fieldLabel: (field: FieldDef) => string;
  readonly enumLabel: (field: FieldDef, value: string | number | boolean) => string;
  readonly submitLabel: string;
  readonly pendingLabel?: string;
  readonly uploadingLabel?: string;
  readonly submitWhen?: OperationDef["submitWhen"];
  readonly invalidText?: string;
  readonly errorSummary?: "submit" | "server";
  readonly description?: string;
  readonly onSubmit: (values: Values, submit: FormSubmit) => Promise<unknown>;
  readonly onCancel?: () => void;
  readonly onReload?: () => void;
  readonly describeError?: (error: unknown) => FormFailure | undefined;
  readonly destructive?: boolean;
  readonly extraAction?: ReactNode;
  readonly extraSections?: readonly ExtraSection[];
  readonly preview?: FormPreviewSlot;
  readonly aside?: (values: Readonly<Values>) => ReactNode;
  readonly autosave?: (name: string, value: unknown) => Promise<unknown>;
  readonly resource?: string;
  readonly formSettings?: FormSettings;
  readonly describeChange?: FormSettings["describeChange"];
  readonly onDirtyChange?: (dirty: boolean) => void;
  readonly label?: string;
  readonly quietLabels?: boolean;
  readonly acknowledge?: { readonly label: string; readonly resetOn?: readonly string[] };
}

function focusField(
  methods: ReturnType<typeof useForm<Values, Branches>>,
  field: FieldDef,
  from: HTMLElement,
): void {
  const nested = from
    .closest("form")
    ?.querySelector<HTMLElement>(`[data-field="${CSS.escape(field.name)}"] [aria-invalid="true"]`);
  if (nested === null || nested === undefined) methods.setFocus(field.name);
  else nested.focus();
}

function useFormFields(
  form: AdminForm,
  idField: string | undefined,
  only: readonly string[] | undefined,
): readonly FieldDef[] {
  return useMemo(() => {
    const editable = editableFields(form.fields, idField);
    return only === undefined ? editable : editable.filter((field) => only.includes(field.name));
  }, [form.fields, idField, only]);
}

interface RecordMethodsInput {
  readonly form: AdminForm;
  readonly fields: readonly FieldDef[];
  readonly ranges: ReturnType<typeof dateRanges>;
  readonly picked: Parameters<typeof cachedPicked>[3];
  readonly scope: Readonly<Values> | undefined;
  readonly worked: Readonly<Values> | undefined;
  readonly resource: string | undefined;
  readonly startValues: Values;
  readonly branched: Branches;
}

function useRecordMethods({
  form,
  fields,
  ranges,
  picked,
  scope,
  worked,
  resource,
  startValues,
  branched,
}: RecordMethodsInput): UseFormReturn<Values, Branches> {
  const admin = useAdmin();
  const client = useQueryClient();
  const format = useFormat();
  const messages = useResolverMessages(resource);
  const methods = useForm<Values, Branches>({
    resolver: scopedResolver(
      standardSchemaResolver(form.schema),
      fields,
      ranges,
      format.phoneCountry,
      messages,
      (values) => cachedPicked(client, admin, fields, picked, { ...values, [SUBJECT]: worked }),
      { ...scope, [SUBJECT]: worked },
    ),
    context: branched,
    defaultValues: startValues,
    mode: "onSubmit",
    reValidateMode: "onChange",
    shouldFocusError: false,
  });
  useTemplates(fields, methods);
  return methods;
}

function useConsent(
  acknowledge: RecordFormProps["acknowledge"],
  subject: Readonly<Values> | undefined,
): { readonly missing: boolean; readonly element: ReactElement | null } {
  const consentFor = consentKey(acknowledge?.resetOn, subject);
  const [consented, setConsented] = useState<string | undefined>(undefined);
  const missing = acknowledge !== undefined && consented !== consentFor;
  return {
    missing,
    element:
      acknowledge === undefined ? null : (
        <Consent
          label={acknowledge.label}
          checked={!missing}
          onChange={(checked) => setConsented(checked ? consentFor : undefined)}
        />
      ),
  };
}

function failingFields(
  sections: readonly { readonly fields: readonly FieldDef[] }[],
  fields: readonly FieldDef[],
  errors: Readonly<Record<string, unknown>>,
): readonly FieldDef[] {
  const shown = sections.flatMap((section) => section.fields);
  return [...shown, ...fields.filter((field) => !shown.includes(field))].filter(
    (field) => errors[field.name] !== undefined,
  );
}

function useFormPlan(props: RecordFormProps) {
  const { form, idField, titleField, resource } = props;
  const fields = useFormFields(form, idField, props.only);
  const names = useMemo(() => fields.map((field) => field.name), [fields]);
  const settings = useSettings();
  const own =
    props.formSettings ?? (resource === undefined ? undefined : settings.forms?.[resource]);
  const configured = resource === undefined ? undefined : settings.ranges?.[resource];
  const ranges = useMemo(() => dateRanges(fields, configured), [fields, configured]);
  const submitWhen = props.submitWhen ?? own?.submitWhen;
  const declared = own?.sections;
  const sections = useMemo(
    () => formSections(fields, titleField, declared),
    [fields, titleField, declared],
  );
  const submitRule = typeof submitWhen === "object" ? submitWhen.when : undefined;
  return {
    fields,
    names,
    own,
    optionalMarks:
      own?.optionalMark !== false &&
      fields.filter((field) => !marksOptional(field)).length * 2 > fields.length,
    ranges,
    submitWhen,
    declared,
    sections,
    submitRule,
    rules: useFormRules(fields, own?.notices, submitRule),
  };
}

export function RecordForm(props: RecordFormProps): ReactElement {
  const { form, record, subject, scope, recordId, idField, layout = "page" } = props;
  const { fieldLabel, resource, acknowledge, extraSections = [] } = props;
  const base = useId();
  const plan = useFormPlan(props);
  const { fields, names, own, ranges, submitWhen, declared, sections, submitRule, rules } = plan;
  const worked = subject ?? record;
  const [startValues] = useState(() => formValues(fields, form.defaults(), record));
  const oneOf = useOneOf(own?.oneOf, fields, startValues);
  const methods = useRecordMethods({
    form,
    fields,
    ranges,
    picked: rules.pickedNames,
    scope,
    worked,
    resource,
    startValues,
    branched: oneOf.branched,
  });
  const { errors, isDirty, isSubmitting, isValid, submitCount } = methods.formState;
  const ruleScope = { control: methods.control, fields, record, scope, worked };
  const ruled = useRuleContext({ ...ruleScope, rules, branched: oneOf.branched });
  const siblings = useSiblings(ruleScope, ruled.picked);
  const shownNotices = (own?.notices ?? []).filter((notice) => holds(notice.when, ruled.values));
  const consent = useConsent(acknowledge, subject ?? record);
  const { onDirtyChange } = props;
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange]);
  const server = useServerChecks({ methods, form, recordId, autosave: props.autosave, fieldLabel });
  const steps = useFormSteps(sections, ruled.values, own?.layout === "steps");
  const submission = useFormSubmit({
    methods,
    fields,
    names,
    hidden: oneOf.branched.hidden,
    onSubmit: props.onSubmit,
    describeError: props.describeError,
    openStep: steps.open,
  });
  const render = fieldRenderer({
    base,
    methods,
    names,
    layout,
    optionalMarks: plan.optionalMarks,
    fieldLabel,
    enumLabel: props.enumLabel,
    context: ruled.values,
    siblings,
    worked,
    record,
    ownId: idField === undefined ? undefined : idOf(record?.[idField]),
    resource,
    ranges,
    oneOf,
    server,
  });
  const failing = failingFields(sections, fields, errors);
  const invalidText = props.invalidText ?? own?.copy?.invalid;
  const summarized =
    submitCount > 0 &&
    (failing.length > 1 || (failing.length === 1 && invalidText !== undefined)) &&
    ((props.errorSummary ?? "submit") === "submit" || submission.refused);
  const bodyProps = {
    base,
    fields,
    sections,
    declared: declared !== undefined,
    lone: sections.length === 1 && extraSections.length === 0,
    steps,
    stepped: own?.layout === "steps",
    label: props.label,
    fieldLabel,
    render,
  };
  const blocked =
    consent.missing ||
    shownNotices.some((notice) => notice.blocksSubmit === true) ||
    (submitRule !== undefined && !holds(submitRule, ruled.values));
  const saved =
    record !== undefined && (recordId !== undefined || !["sheet", "dialog"].includes(layout));
  return (
    <FormShell
      layout={layout}
      methods={methods}
      siblings={siblings}
      label={props.label}
      submission={submission}
      preselects={fields.filter(hasPreselect).map((field) => (
        <Preselect key={field.name} field={field} name={field.name} values={siblings} />
      ))}
      feedback={
        summarized || submission.alert !== undefined ? (
          <FormFeedback
            failing={failing}
            summarized={summarized}
            invalidText={invalidText}
            alert={submission.alert}
            fieldLabel={fieldLabel}
            onFocus={(field, from) => focusField(methods, field, from)}
            onReload={props.onReload}
            onDismiss={submission.dismiss}
          />
        ) : null
      }
      notices={shownNotices.length === 0 ? null : <FormNotices notices={shownNotices} />}
      body={
        layout === "page" ? <PageFormBody {...bodyProps} /> : <CompactFormBody {...bodyProps} />
      }
      inline={fields.map((field) => render.field(field, layout === "cells" || props.quietLabels))}
      consent={consent.element}
      buttons={
        <FormButtons
          fields={fields}
          fieldLabel={fieldLabel}
          describeChange={props.describeChange}
          extraAction={props.extraAction}
          summarizeChanges={(record !== undefined && layout === "page") || submitWhen === "changed"}
          upload={submission.upload}
          uploadingLabel={props.uploadingLabel}
          compact={layout !== "page"}
          shortcut={layout === "page"}
          submitting={isSubmitting}
          disabled={
            isSubmitting ||
            blocked ||
            (submitWhen === "changed" && !isDirty) ||
            (submitWhen === "valid" && !isValid) ||
            (saved && !isDirty)
          }
          destructive={props.destructive === true}
          submitLabel={props.submitLabel}
          pendingLabel={props.pendingLabel}
          onCancel={props.onCancel}
        />
      }
      page={{
        guard: isDirty && !submission.done && !isSubmitting,
        description: props.description,
        preview: props.preview,
        extraSections,
        aside: props.aside,
      }}
    />
  );
}
