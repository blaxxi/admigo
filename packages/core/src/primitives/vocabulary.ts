import { nameWords } from "./name.js";

const IMAGE_WORDS: ReadonlyMap<string, string> = new Map([
  ["image", "image"],
  ["img", "image"],
  ["thumbnail", "thumbnail"],
  ["thumb", "thumbnail"],
  ["cover", "cover"],
  ["photo", "photo"],
  ["picture", "picture"],
  ["pic", "picture"],
  ["avatar", "avatar"],
  ["portrait", "avatar"],
  ["headshot", "avatar"],
  ["logo", "logo"],
  ["icon", "icon"],
  ["favicon", "icon"],
  ["banner", "cover"],
  ["poster", "cover"],
  ["backdrop", "cover"],
  ["artwork", "image"],
  ["screenshot", "image"],
]);
const CODE_WORDS: ReadonlySet<string> = new Set([
  "id",
  "ids",
  "uuid",
  "code",
  "sku",
  "ean",
  "upc",
  "gtin",
  "isbn",
]);

const EVENT_TAILS: ReadonlySet<string> = new Set(["at", "on"]);
const AUDIT_EVENTS: ReadonlySet<string> = new Set([
  "created",
  "updated",
  "modified",
  "changed",
  "edited",
  "inserted",
  "deleted",
]);
const IRREGULAR_EVENTS: ReadonlySet<string> = new Set([
  "paid",
  "sent",
  "sold",
  "held",
  "made",
  "won",
  "bought",
  "built",
]);
const PARTICIPLE = /[a-z]ed$/;

export function imageWord(word: string): string | undefined {
  return IMAGE_WORDS.get(word) ?? IMAGE_WORDS.get(word.replace(/s$/, ""));
}

export function isCodeWord(word: string | undefined): boolean {
  return word !== undefined && CODE_WORDS.has(word);
}

export function isEventDateName(name: string): boolean {
  const words = nameWords(name);
  const event = words.at(-2);
  if (event === undefined || !EVENT_TAILS.has(words.at(-1) ?? "")) return false;
  return !AUDIT_EVENTS.has(event) && (PARTICIPLE.test(event) || IRREGULAR_EVENTS.has(event));
}
