import { memoize } from "es-toolkit";

export interface VocabularyItem {
  readonly value: string;
  readonly label: string;
  readonly hint: string;
  readonly keywords: string;
}

const LANGUAGE = /^[a-z]{2}$/u;
const LETTERS = 26;
const FIRST_LETTER = 97;

function offsetOf(zone: string, at: Date): { readonly text: string; readonly minutes: number } {
  const text =
    new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" })
      .formatToParts(at)
      .find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = /GMT([+-])(\d{1,2})(?::(\d{2}))?/u.exec(text);
  const sign = match?.[1] === "-" ? -1 : 1;
  const minutes = match === null ? 0 : sign * (Number(match[2]) * 60 + Number(match[3] ?? 0));
  return { text, minutes };
}

function genericName(display: string, zone: string, at: Date): string {
  const name = new Intl.DateTimeFormat(display, { timeZone: zone, timeZoneName: "longGeneric" })
    .formatToParts(at)
    .find((part) => part.type === "timeZoneName")?.value;
  return name === undefined || name.startsWith("GMT") ? "" : name;
}

function place(zone: string): { readonly city: string; readonly area: string } {
  const parts = zone.split("/");
  const city = (parts.at(-1) ?? zone).replaceAll("_", " ");
  const area = parts.length > 1 ? parts.slice(0, -1).join(" · ").replaceAll("_", " ") : "";
  return { city, area };
}

export function timeZoneItems(
  display: string,
  at: Date,
  current?: string,
): readonly VocabularyItem[] {
  const zones = new Set(Intl.supportedValuesOf("timeZone"));
  if (current !== undefined && current !== "") zones.add(current);
  return [...zones]
    .map((zone) => {
      const { city, area } = place(zone);
      const offset = offsetOf(zone, at);
      const generic = genericName(display, zone, at);
      return {
        item: {
          value: zone,
          label: city,
          hint: generic === "" ? offset.text : `${generic} · ${offset.text}`,
          keywords: `${zone} ${city} ${area} ${generic} ${offset.text}`.toLocaleLowerCase(),
        },
        minutes: offset.minutes,
      };
    })
    .toSorted(
      (left, right) =>
        left.minutes - right.minutes || left.item.label.localeCompare(right.item.label),
    )
    .map(({ item }) => item);
}

function languages(): readonly string[] {
  const codes = Array.from({ length: LETTERS * LETTERS }, (_, index) =>
    String.fromCodePoint(
      FIRST_LETTER + Math.floor(index / LETTERS),
      FIRST_LETTER + (index % LETTERS),
    ),
  );
  return Intl.DateTimeFormat.supportedLocalesOf(codes).filter((code) => LANGUAGE.test(code));
}

function regional(seed: string): string | undefined {
  try {
    const full = new Intl.Locale(seed).maximize();
    if (full.region === undefined || !LANGUAGE.test(full.language)) return undefined;
    const plain = new Intl.Locale(`${full.language}-${full.region}`).maximize();
    const script = plain.script === full.script ? undefined : full.script;
    return new Intl.Locale(full.language, {
      region: full.region,
      ...(script === undefined ? {} : { script }),
    }).toString();
  } catch {
    return undefined;
  }
}

export function localeItems(
  display: string,
  regions: readonly string[],
  current?: string,
): readonly VocabularyItem[] {
  const known = new Set(languages());
  const tags = new Set(
    [...[...known].map(regional), ...regions.map((region) => regional(`und-${region}`))].filter(
      (tag): tag is string => tag !== undefined && known.has(new Intl.Locale(tag).language),
    ),
  );
  if (current !== undefined && current !== "") tags.add(current);
  const names = new Intl.DisplayNames([display], { type: "language", fallback: "code" });
  return [...tags]
    .map((tag) => {
      const label = names.of(tag) ?? tag;
      return { value: tag, label, hint: tag, keywords: `${label} ${tag}`.toLocaleLowerCase() };
    })
    .toSorted((left, right) => left.label.localeCompare(right.label, display));
}

export function countryItems(
  display: string,
  regions: readonly string[],
  current?: string,
): readonly VocabularyItem[] {
  const codes = new Set<string>(regions);
  if (current !== undefined && current !== "") codes.add(current);
  return [...codes]
    .map((code) => {
      const label = countryName(display, code);
      return { value: code, label, hint: code, keywords: `${label} ${code}`.toLocaleLowerCase() };
    })
    .toSorted((left, right) => left.label.localeCompare(right.label, display));
}

const REGION = /^[a-z]{2}$/iu;

export function countryCode(value: unknown): string | undefined {
  return typeof value === "string" && REGION.test(value.trim())
    ? value.trim().toUpperCase()
    : undefined;
}

const regionNames = memoize(
  (display: string) => new Intl.DisplayNames([display], { type: "region", fallback: "code" }),
);

export function countryName(display: string, code: string): string {
  return regionNames(display).of(code) ?? code;
}
