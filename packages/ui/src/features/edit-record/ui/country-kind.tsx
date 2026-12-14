import type { FieldDef } from "@admigo/core";
import { useMemo } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { builtInKind } from "@/shared/config";
import type { KindFilterProps, KindInputProps, KindValueProps } from "@/shared/config";
import { countryCode, countryItems, countryName, usePhoneCountries } from "@/shared/lib";
import { CountryFlag, SearchSelect } from "@/shared/ui/data";

const COUNTRY_NAME = /^(country|.+_country|country_code|.+_country_code)$/u;
const WORDS: ReadonlySet<FieldDef["type"]> = new Set(["string", "text"]);

export function isCountryField(field: FieldDef): boolean {
  if (field.format === "country") return true;
  return WORDS.has(field.type) && field.enumValues === undefined && COUNTRY_NAME.test(field.name);
}

function flag(code: string): ReactElement {
  return <CountryFlag code={code} />;
}

function CountryValue({ value, text }: KindValueProps<string>): ReactElement {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <CountryFlag code={value} />
      <span className="truncate">{text}</span>
    </span>
  );
}

function CountryPicker({
  id,
  value,
  compact,
  invalid,
  describedBy,
  onPick,
  onBlur,
  locale,
}: {
  readonly id?: string;
  readonly value: string | null | undefined;
  readonly compact: boolean;
  readonly invalid?: boolean;
  readonly describedBy?: string | undefined;
  readonly onPick: (code: string) => void;
  readonly onBlur?: () => void;
  readonly locale: string;
}): ReactElement {
  const { t } = useTranslation();
  const regions = usePhoneCountries();
  const items = useMemo(
    () => countryItems(locale, regions, value ?? undefined),
    [locale, regions, value],
  );
  return (
    <SearchSelect
      {...(id === undefined ? {} : { id })}
      items={items}
      value={value ?? undefined}
      compact={compact}
      invalid={invalid}
      describedBy={describedBy}
      searchLabel={t(($) => $.form.searchCountries)}
      mark={flag}
      onChange={onPick}
      {...(onBlur === undefined ? {} : { onBlur })}
    />
  );
}

function CountryInput(props: KindInputProps<string>): ReactElement {
  return (
    <CountryPicker
      id={props.id}
      value={props.value}
      compact={props.compact}
      invalid={props.invalid}
      describedBy={props.describedBy}
      locale={props.format.locale}
      onPick={props.onChange}
      onBlur={props.onBlur}
    />
  );
}

function CountryFilter(props: KindFilterProps<string>): ReactElement {
  return (
    <CountryPicker
      value={props.value}
      compact
      locale={props.format.locale}
      onPick={props.onCommit}
    />
  );
}

export const countryKind = builtInKind<string>({
  name: "country",
  match: isCountryField,
  parse: countryCode,
  text: (value, _field, format) => countryName(format.locale, value),
  cell: CountryValue,
  input: CountryInput,
  filter: { operators: ["eq", "neq", "in"], input: CountryFilter },
});
