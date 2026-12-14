import { isEmptyValue, isRecord } from "@admigo/core/primitives";
import type { FieldDef } from "@admigo/core";
import type { FieldErrors, Resolver } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { CHOICE, isPhone, PICKED, placeholderIssues } from "@/entities/resource";
import type { PlaceholderIssues } from "@/entities/resource";
import { findKind, useKindFormat, useSettings } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import { phoneIssue, storedPhone } from "@/shared/lib";
import type { PhoneCountry } from "@/shared/lib";
import { usePlaceholderText } from "../ui/translation-input";
import { boundIssue, rangeIssue } from "./date-ranges";
import type { DateRange } from "./date-ranges";
import type { Branches } from "./form-branches";
import { withoutBlankTranslations } from "./form-values";

type Values = Record<string, unknown>;

export interface ResolverMessages {
  readonly phone: string;
  readonly placeholders: (issues: PlaceholderIssues, source: string) => string | undefined;
  readonly order: string;
  readonly bound: (field: FieldDef, value: unknown) => string | undefined;
  readonly kind: (field: FieldDef, value: unknown) => string | undefined;
  readonly required: string;
}

function placeholderErrors(
  field: FieldDef,
  value: unknown,
  describe: (issues: PlaceholderIssues, source: string) => string | undefined,
): FieldErrors<Values>[string] | undefined {
  const source = field.locales?.[0];
  if (field.type !== "translatable" || source === undefined || !isRecord(value)) return undefined;
  const text = value[source];
  if (typeof text !== "string" || text === "") return undefined;
  const failing = Object.entries(value).flatMap(([locale, translation]) => {
    if (locale === source || typeof translation !== "string" || translation === "") return [];
    const message = describe(placeholderIssues(text, translation), source);
    return message === undefined ? [] : [[locale, { type: "placeholder", message }] as const];
  });
  return failing.length === 0 ? undefined : { type: "placeholder", ...Object.fromEntries(failing) };
}

async function withStoredPhones(
  phones: readonly FieldDef[],
  values: Values,
  home: PhoneCountry,
): Promise<Values> {
  const stored = await Promise.all(
    phones.map(async (field) => {
      const value = values[field.name];
      return typeof value === "string" ? [[field.name, await storedPhone(value, home)]] : [];
    }),
  );
  return { ...values, ...Object.fromEntries(stored.flat()) };
}

export function useResolverMessages(resource: string | undefined): ResolverMessages {
  const { t } = useTranslation();
  const settings = useSettings();
  const kindFormat = useKindFormat(resource);
  const format = useFormat();
  const placeholders = usePlaceholderText();
  const shownBound = (bound: string) =>
    bound.includes("T") ? format.entry.formatInstant(bound) : format.entry.formatDay(bound);
  return {
    phone: t(($) => $.validation.format, { format: "phone" }),
    placeholders,
    order: t(($) => $.form.date.order),
    bound: (field, value) => {
      const issue = boundIssue(field, value);
      if (issue === undefined) return undefined;
      const date = shownBound(issue.bound);
      return issue.side === "min"
        ? t(($) => $.form.date.notBefore, { date })
        : t(($) => $.form.date.notAfter, { date });
    },
    kind: (field, value) =>
      findKind(settings, field, resource)?.validate?.(value, field, kindFormat),
    required: t(($) => $.validation.required),
  };
}

export function scopedResolver(
  resolver: Resolver<Values>,
  fields: readonly FieldDef[],
  ranges: readonly DateRange[],
  home: PhoneCountry,
  messages: ResolverMessages,
  pickedOf: (values: Values) => Values,
  scope: Values = {},
): Resolver<Values, Branches> {
  const names = new Set(fields.map((field) => field.name));
  const phones = fields.filter(isPhone);
  return async (entered, context, options) => {
    const values = await withStoredPhones(phones, entered, home);
    const picked = pickedOf(values);
    const checked = withoutBlankTranslations(fields, values);
    const result = await resolver(
      {
        ...checked,
        ...scope,
        ...(Object.keys(picked).length === 0 ? {} : { [PICKED]: picked }),
        ...(context === undefined ? {} : { [CHOICE]: context.chosen }),
      },
      context,
      options,
    );
    const errors: FieldErrors<Values> = {};
    for (const name of names) {
      const error = result.errors[name];
      if (error !== undefined) errors[name] = error;
    }
    const issues = await Promise.all(
      phones.map(async (field) => {
        const value = values[field.name];
        return typeof value === "string" ? phoneIssue(value) : undefined;
      }),
    );
    phones.forEach((field, index) => {
      if (issues[index] !== undefined && errors[field.name] === undefined) {
        errors[field.name] = { type: "format", message: messages.phone };
      }
    });
    for (const field of fields) {
      const locales = placeholderErrors(field, values[field.name], messages.placeholders);
      if (locales !== undefined && errors[field.name] === undefined) errors[field.name] = locales;
      const bound = messages.bound(field, values[field.name]);
      if (bound !== undefined && errors[field.name] === undefined) {
        errors[field.name] = { type: "bound", message: bound };
      }
      const custom = messages.kind(field, values[field.name]);
      if (custom !== undefined && errors[field.name] === undefined) {
        errors[field.name] = { type: "kind", message: custom };
      }
    }
    for (const range of ranges) {
      if (rangeIssue(range, values) && errors[range.end.name] === undefined) {
        errors[range.end.name] = { type: "order", message: messages.order };
      }
    }
    const hidden = context?.hidden ?? [];
    const required = context?.required ?? [];
    for (const name of hidden) delete errors[name];
    for (const name of required) {
      if (errors[name] === undefined && isEmptyValue(values[name])) {
        const own = fields.find((field) => field.name === name)?.messages?.["required"];
        errors[name] = { type: "required", message: own ?? messages.required };
      }
    }
    if (Object.keys(errors).length > 0) return { values: {}, errors };
    return Object.keys(result.errors).length === 0 ? result : { values, errors: {} };
  };
}
