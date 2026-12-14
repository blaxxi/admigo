import type { FieldDef } from "@admigo/core";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useContentLocale } from "../../model/content-locale";
import { matchedLocale, sourceLocale, translated } from "../../model/translation";
import { EmptyCell } from "./values";

export function useTranslated(field: FieldDef, value: unknown) {
  const { locale } = useContentLocale();
  const source = sourceLocale(field) ?? locale;
  return translated(value, locale, source);
}

export function TranslatedText({
  field,
  value,
  className,
}: {
  readonly field: FieldDef;
  readonly value: unknown;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const { locale, name } = useContentLocale();
  const shown = useTranslated(field, value);
  if (shown === undefined) return <EmptyCell />;
  if (!shown.fallback) return <span className={className}>{shown.text}</span>;
  return (
    <span data-slot="translation-fallback" className={cn("text-text-secondary italic", className)}>
      <span>{shown.text}</span>
      <span className="sr-only">
        {" "}
        {t(($) => $.content.fallback, { language: name(locale), source: name(shown.locale) })}
      </span>
    </span>
  );
}

export function TranslationCell({
  field,
  value,
}: {
  readonly field: FieldDef;
  readonly value: unknown;
}): ReactElement {
  const shown = useTranslated(field, value);
  if (shown === undefined) return <EmptyCell />;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <TranslatedText field={field} value={value} className="truncate" />
      {shown.fallback ? (
        <span
          aria-hidden
          className="shrink-0 rounded-sm bg-fill-subtle px-1 font-mono text-2xs text-text-tertiary"
        >
          {shown.locale.toUpperCase()}
        </span>
      ) : null}
    </span>
  );
}

export function LocaleCell({ value }: { readonly value: unknown }): ReactElement {
  const { t } = useTranslation();
  if (typeof value === "string" && value.trim() !== "") {
    return <span className="block truncate">{value}</span>;
  }
  return (
    <span
      data-slot="missing-translation"
      className="flex items-center gap-1.5 text-text-tertiary italic"
    >
      <span aria-hidden className="size-1.5 shrink-0 rounded-[50%] border border-border-strong" />
      {t(($) => $.content.missingCell)}
    </span>
  );
}

export function MatchedLocale({
  field,
  value,
  term,
  compact = false,
}: {
  readonly field: FieldDef;
  readonly value: unknown;
  readonly term: string;
  readonly compact?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const { locale, name } = useContentLocale();
  const match = matchedLocale(field, value, term, locale);
  if (match === undefined) return null;
  return (
    <span
      data-slot="matched-locale"
      lang={match.locale}
      title={compact ? match.text : undefined}
      className="flex min-w-0 shrink items-center gap-1 text-xs font-normal text-text-tertiary"
    >
      <span className="sr-only">
        {t(($) => $.content.matched, { language: name(match.locale) })}
      </span>
      <span className="shrink-0 rounded-sm bg-fill-subtle px-1 font-mono text-2xs">
        {match.locale.toUpperCase()}
      </span>
      <span className={compact ? "sr-only" : "truncate"}>{match.text}</span>
    </span>
  );
}
