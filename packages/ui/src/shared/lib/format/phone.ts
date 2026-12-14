import type { CountryCode } from "libphonenumber-js";
import { useEffect, useSyncExternalStore } from "react";

export type PhoneCountry = CountryCode;

export interface DisplayedPhone {
  readonly text: string;
  readonly uri: string | undefined;
}

export interface TypedPhone {
  readonly text: string;
  readonly value: string;
}

type PhoneLibrary = typeof import("libphonenumber-js");

const FALLBACK_COUNTRY: PhoneCountry = "US";
const MIN_DIGITS = 7;
const PHONE_TEXT = /^[+\d\s().-]+$/u;
const REGION = /^[A-Z]{2}$/u;
const REGIONS = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const NO_COUNTRIES: readonly PhoneCountry[] = [];
const listeners = new Set<() => void>();
let library: PhoneLibrary | undefined;
let supported = NO_COUNTRIES;
let loading: Promise<PhoneLibrary> | undefined;

export function loadPhoneNumbers(): Promise<PhoneLibrary> {
  loading ??= import("libphonenumber-js").then(
    (loaded) => {
      library = loaded;
      supported = loaded.getCountries();
      for (const listener of listeners) listener();
      return loaded;
    },
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  );
  return loading;
}

function request(): void {
  loadPhoneNumbers().catch(() => undefined);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function supportedCountries(): readonly PhoneCountry[] {
  return supported;
}

function loaded(): boolean {
  return library !== undefined;
}

export function usePhoneNumbersLoaded(): boolean {
  return useSyncExternalStore(subscribe, loaded);
}

export function usePhoneCountries(): readonly PhoneCountry[] {
  useEffect(request, []);
  return useSyncExternalStore(subscribe, supportedCountries);
}

function phones(): PhoneLibrary | undefined {
  if (library === undefined) request();
  return library;
}

function country(code: string | undefined): PhoneCountry | undefined {
  if (code === undefined) return undefined;
  if (library !== undefined) return library.isSupportedCountry(code) ? code : undefined;
  return REGION.test(code) && REGIONS.of(code) !== undefined ? (code as PhoneCountry) : undefined;
}

export function callingCode(code: PhoneCountry): string {
  const loaded = phones();
  return loaded === undefined ? "" : `+${loaded.getCountryCallingCode(code)}`;
}

export function defaultPhoneCountry(locale: string, configured: string | undefined): PhoneCountry {
  const region = new Intl.Locale(locale).maximize().region;
  return country(configured?.toUpperCase()) ?? country(region) ?? FALLBACK_COUNTRY;
}

export function preferredPhoneCountries(
  home: PhoneCountry,
  configured: readonly string[] | undefined,
): readonly PhoneCountry[] {
  const listed = (configured ?? [home]).flatMap((code) => {
    const known = country(code.toUpperCase());
    return known === undefined ? [] : [known];
  });
  return [...new Set(listed.length === 0 ? [home] : listed)];
}

export function phoneCountryOf(value: string, home: PhoneCountry): PhoneCountry {
  return phones()?.parsePhoneNumberFromString(value, home)?.country ?? home;
}

export function displayPhone(value: string, home: PhoneCountry): DisplayedPhone {
  const phone = phones()?.parsePhoneNumberFromString(value, home);
  if (phone === undefined || !phone.isPossible()) return { text: value, uri: undefined };
  return {
    text: phone.country === home ? phone.formatNational() : phone.formatInternational(),
    uri: phone.getURI(),
  };
}

function phoneLike(term: string): boolean {
  return PHONE_TEXT.test(term) && term.replace(/\D/gu, "").length >= MIN_DIGITS;
}

function searchable(loaded: PhoneLibrary | undefined, term: string, home: PhoneCountry): string {
  if (!phoneLike(term)) return term;
  const phone = loaded?.parsePhoneNumberFromString(term, home);
  return phone?.isValid() === true ? phone.number : term;
}

export function searchablePhone(term: string, home: PhoneCountry): string {
  return searchable(phoneLike(term) ? phones() : undefined, term, home);
}

export async function phoneSearch(term: string, home: PhoneCountry): Promise<string> {
  return phoneLike(term) ? searchable(await loadPhoneNumbers(), term, home) : term;
}

export function usePhoneSearch(term: string, home: PhoneCountry): string | undefined {
  const ready = usePhoneNumbersLoaded();
  const waiting = !ready && phoneLike(term);
  useEffect(() => {
    if (waiting) request();
  }, [waiting]);
  return waiting ? undefined : searchablePhone(term, home);
}

export function phoneInputText(value: string, country: PhoneCountry): string {
  if (value.trim() === "") return "";
  const phone = phones()?.parsePhoneNumberFromString(value, country);
  return phone?.country === country ? phone.formatNational() : typedPhone(value, country).text;
}

function typed(loaded: PhoneLibrary | undefined, text: string, home: PhoneCountry): TypedPhone {
  if (text.trim() === "") return { text: "", value: "" };
  if (loaded === undefined) return { text, value: text };
  const typer = new loaded.AsYouType(home);
  const formatted = typer.input(text);
  return { text: formatted, value: typer.getNumberValue() ?? text };
}

export function typedPhone(text: string, home: PhoneCountry): TypedPhone {
  return typed(text.trim() === "" ? undefined : phones(), text, home);
}

export async function storedPhone(text: string, home: PhoneCountry): Promise<string> {
  return text.trim() === "" ? text : typed(await loadPhoneNumbers(), text, home).value;
}

export async function phoneIssue(value: string): Promise<"format" | undefined> {
  if (value === "") return undefined;
  return (await loadPhoneNumbers()).isValidPhoneNumber(value) ? undefined : "format";
}
