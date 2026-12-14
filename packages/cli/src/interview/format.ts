import type { z } from "zod";
import { formatSchema } from "./state.js";
import { InstallerError } from "../errors.js";
import type { Prompter } from "./run.js";
import { prompts } from "./run.js";

export type FormatChoice = z.infer<typeof formatSchema>;

export const formatPresets = {
  european: { locale: "fr-FR", date: "dd.MM.yyyy", dateTime: "dd.MM.yyyy HH:mm", hour12: false },
  us: { locale: "en-US", date: "MM/dd/yyyy", dateTime: "MM/dd/yyyy h:mm a", hour12: true },
  iso: { date: "yyyy-MM-dd", dateTime: "yyyy-MM-dd HH:mm", hour12: false },
} as const satisfies Record<string, FormatChoice>;

export const formatNames = ["browser", ...Object.keys(formatPresets)] as const;

function preset(name: string): FormatChoice {
  if (name === "browser") return "browser";
  if (Object.hasOwn(formatPresets, name))
    return { ...formatPresets[name as keyof typeof formatPresets] };
  throw new InstallerError(
    "invalid_format",
    `Unknown format ${name}. Use ${formatNames.join(", ")}.`,
  );
}

type ShownFormat = Exclude<FormatChoice, "browser"> & { readonly timeZone?: string };

const FORMAT_PROP = /\bformat=\{\{([\s\S]*?)\}\}/;
const FORMAT_ENTRY =
  /\b(locale|date|dateTime|timeZone|currency|hour12|numberGrouping)\s*:\s*(?:'([^']*)'|"([^"]*)"|(true|false))/g;

function pinned(main: string | undefined): ShownFormat | undefined {
  const body = main === undefined ? undefined : FORMAT_PROP.exec(main)?.[1];
  if (body === undefined) return undefined;
  const found = new Map(
    [...body.matchAll(FORMAT_ENTRY)].map(([, key = "", single, double, flag]) => [
      key,
      flag === undefined ? (single ?? double ?? "") : flag === "true",
    ]),
  );
  if (found.size === 0) return undefined;
  const text = (key: string) => {
    const value = found.get(key);
    return typeof value === "string" ? value : undefined;
  };
  const flag = (key: string) => {
    const value = found.get(key);
    return typeof value === "boolean" ? value : undefined;
  };
  return {
    locale: text("locale"),
    date: text("date"),
    dateTime: text("dateTime"),
    timeZone: text("timeZone"),
    currency: text("currency"),
    hour12: flag("hour12"),
    numberGrouping: flag("numberGrouping"),
  };
}

export function describeFormat(saved: FormatChoice | undefined, main?: string): string {
  const format = pinned(main) ?? saved;
  if (format === undefined || format === "browser")
    return "Formats: numbers and dates follow each user's browser";
  const parts = [
    format.locale && `numbers ${format.locale}`,
    format.date && `dates ${format.date}`,
    format.dateTime && `date-times ${format.dateTime}`,
    "timeZone" in format && format.timeZone && `time zone ${format.timeZone}`,
    format.hour12 !== undefined && (format.hour12 ? "12-hour clock" : "24-hour clock"),
    format.currency && `currency ${format.currency}`,
    format.numberGrouping === false && "no digit grouping",
  ].filter(Boolean);
  return `Formats: fixed (${parts.join(", ")})`;
}

export async function chooseFormat(
  options: { readonly format?: string; readonly yes?: boolean },
  prompt: Prompter | undefined,
): Promise<FormatChoice> {
  if (options.format !== undefined) return preset(options.format);
  if (options.yes || (!prompt && !process.stdin.isTTY)) return "browser";
  const ask = prompt ?? prompts;
  const choice = await ask.select(
    "Numbers and dates: follow the user's browser, or a fixed format?",
    [
      { value: "browser", label: "Follow each user's browser" },
      { value: "european", label: "European: 05.03.2026 · 1 234,56 € · 24-hour clock" },
      { value: "us", label: "US: 03/05/2026 · 1,234.56 · 12-hour clock" },
      { value: "iso", label: "ISO dates: 2026-03-05 · 24-hour clock" },
      { value: "custom", label: "Custom locale and date pattern" },
    ],
    "browser",
  );
  if (choice !== "custom") return preset(choice);
  const locale = await ask.text("Locale for numbers and money (for example de-DE)", "de-DE");
  const date = await ask.text("Date pattern (dd, MM, yyyy)", "dd.MM.yyyy");
  return { locale, date, dateTime: `${date} HH:mm`, hour12: false };
}
