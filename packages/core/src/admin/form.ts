import { issueMessages } from "../forms/issues.js";
import {
  buildFormSchema,
  buildServerFormSchema,
  formDefaults,
  formFieldSchemas,
  serverFieldSchemas,
  writableFields,
} from "../forms/schema.js";
import { toStandardSchema } from "../forms/standard.js";
import { mergeRules } from "../forms/merge-rules.js";
import type { FormatIssue } from "../forms/types.js";
import { fieldChecks } from "./check-field.js";
import type { ResolvedValidation } from "./form-validation.js";
import { loadRuntimeRules } from "./runtime-rules.js";
import type { LoadRecord } from "./runtime-rules.js";
import { serverValidation } from "./server-validation.js";
import type { ServerValidationContext } from "./server-validation.js";
import type { AdminForm } from "./types.js";

export interface FormSpec extends Omit<ServerValidationContext, "route"> {
  readonly validation: ResolvedValidation;
  readonly formatIssue?: FormatIssue;
  readonly loadRecord?: LoadRecord;
}

type RulesInput = Parameters<AdminForm["withRuntimeRules"]>[0];
type RulesResult = Awaited<ReturnType<AdminForm["withRuntimeRules"]>>;
type RuntimeRulesOf = (form: AdminForm, input: RulesInput) => Promise<RulesResult>;

const ITSELF: RuntimeRulesOf = (form) => Promise.resolve({ form, dropped: [] });

function schemas(spec: FormSpec) {
  if (spec.validation.settings.mode === "server") {
    return { schema: buildServerFormSchema(spec), fieldSchemas: serverFieldSchemas(spec) };
  }
  return {
    schema: buildFormSchema(spec, spec.mode, spec.formatIssue),
    fieldSchemas: formFieldSchemas(spec, spec.mode, spec.formatIssue),
  };
}

function buildForm(spec: FormSpec, runtimeRules: RuntimeRulesOf): AdminForm {
  const { fields, checkField } = fieldChecks(writableFields(spec), {
    subject: spec.subject,
    mode: spec.validation.settings.mode,
    operations: spec.operations,
  });
  const { schema, fieldSchemas } = schemas(spec);
  const standardFields = Object.entries(fieldSchemas).map(([name, fieldSchema]) => [
    name,
    toStandardSchema(fieldSchema, issueMessages(spec.formatIssue, fields, name)),
  ]);
  const form: AdminForm = {
    schema: toStandardSchema(schema, issueMessages(spec.formatIssue, fields)),
    fieldSchemas: Object.fromEntries(standardFields),
    defaults: () => formDefaults(spec),
    fields,
    validation: spec.validation.settings,
    validateOnServer: serverValidation({ ...spec, fields, route: spec.validation.route }),
    checkField,
    withRuntimeRules: (input) => runtimeRules(form, input),
  };
  return form;
}

function mergedForm(spec: FormSpec): RuntimeRulesOf {
  const source = spec.validation.ruleSource;
  if (source === undefined) return ITSELF;
  const loader = {
    subject: spec.subject,
    source,
    operations: spec.operations,
    ...(spec.loadRecord !== undefined && { loadRecord: spec.loadRecord }),
  };
  return async (_form, input) => {
    const merged = mergeRules(spec.fields, await loadRuntimeRules(loader, input));
    return { form: buildForm({ ...spec, fields: merged.fields }, ITSELF), dropped: merged.dropped };
  };
}

export function createForm(spec: FormSpec): AdminForm {
  return buildForm(spec, mergedForm(spec));
}
