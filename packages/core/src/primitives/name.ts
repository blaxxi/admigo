const WORD_BOUNDARY = /([a-z\d])([A-Z])/g;
const TIME_WINDOW_BOUNDARY = /([A-Za-z])(\d+[hdwmy])(?![a-z])/g;
const NUMBER_BOUNDARY = /([A-Za-z]{2,})(\d{2,})(?!\d)/g;
const TIME_WINDOW = /^(\d+)([hdwmy])$/;
const WORD_SEPARATORS = /[_\-.\s]+/;
const LABEL_SEPARATORS = /[_\-\s]+/;
const CAPITALIZED = /^[A-Z][a-z][a-z\d]*$/;
const LETTERS = /^[a-z]{3,5}$/;
const VOWELS = /[aeiouy]/;
const LEADING_CONSONANTS = /^[^aeiouy]{3,}/;
const PLURAL = "s";
const ACRONYMS: ReadonlySet<string> = new Set([
  "api",
  "aud",
  "cad",
  "chf",
  "cny",
  "csv",
  "eta",
  "eu",
  "eur",
  "gbp",
  "html",
  "http",
  "iban",
  "id",
  "inr",
  "ip",
  "jpy",
  "json",
  "pdf",
  "sku",
  "sla",
  "sms",
  "sso",
  "uk",
  "uri",
  "url",
  "us",
  "usa",
  "usd",
  "uuid",
  "vat",
]);
const SPOKEN_ONSETS: ReadonlySet<string> = new Set([
  "chr",
  "phr",
  "sch",
  "scr",
  "shr",
  "spl",
  "spr",
  "str",
  "thr",
]);
const PLAIN_WORDS: ReadonlySet<string> = new Set(["lbs", "mrs", "pcs", "pts"]);

function split(name: string, separators: RegExp): string[] {
  return name
    .replaceAll(TIME_WINDOW_BOUNDARY, "$1 $2")
    .replaceAll(NUMBER_BOUNDARY, "$1 $2")
    .replaceAll(WORD_BOUNDARY, "$1 $2")
    .split(separators)
    .filter(Boolean);
}

function timeWindow(word: string, last: boolean): string | undefined {
  const match = TIME_WINDOW.exec(word);
  if (match === null) return undefined;
  const spaced = `${match[1] ?? ""} ${match[2] ?? ""}`;
  return last ? `(${spaced})` : spaced;
}

function sentence(words: readonly string[]): string {
  const text = words
    .map((word, index) => timeWindow(word, index === words.length - 1) ?? word)
    .join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function unpronounceable(lower: string): boolean {
  if (!LETTERS.test(lower) || PLAIN_WORDS.has(lower)) return false;
  if (!VOWELS.test(lower)) return true;
  const onset = LEADING_CONSONANTS.exec(lower)?.[0];
  return onset !== undefined && !SPOKEN_ONSETS.has(onset);
}

export function splitWords(name: string): string[] {
  return split(name, WORD_SEPARATORS);
}

export function nameWords(name: string): string[] {
  return splitWords(name).map((word) => word.toLowerCase());
}

export function withAcronym(word: string): string {
  const lower = word.toLowerCase();
  if (ACRONYMS.has(lower) || unpronounceable(lower)) return lower.toUpperCase();
  const stem = lower.slice(0, -PLURAL.length);
  return lower.endsWith(PLURAL) && ACRONYMS.has(stem) ? `${stem.toUpperCase()}${PLURAL}` : word;
}

export function sentenceCase(name: string): string {
  return sentence(nameWords(name).map(withAcronym));
}

export function labelFromName(name: string): string {
  return sentence(
    split(name, LABEL_SEPARATORS).map((word, index) =>
      withAcronym(index > 0 && CAPITALIZED.test(word) ? word.toLowerCase() : word),
    ),
  );
}

export function resourceFor(value: string, resources: readonly string[]): string | undefined {
  const forms = (base: string) => {
    const candidates = [base, `${base}s`, `${base}es`];
    if (base.endsWith("y")) candidates.push(`${base.slice(0, -1)}ies`);
    return candidates;
  };
  const hyphenated = value.replaceAll("_", "-");
  const candidates = [...forms(value), ...(hyphenated === value ? [] : forms(hyphenated))];
  const exact = candidates.find((candidate) => resources.includes(candidate));
  if (exact !== undefined) return exact;
  const namespaced = resources.filter(
    (name) =>
      candidates.some((candidate) => name.endsWith(`-${candidate}`)) &&
      !resources.some((parent) => name.startsWith(`${parent}-`)),
  );
  return namespaced.length === 1 ? namespaced[0] : undefined;
}
