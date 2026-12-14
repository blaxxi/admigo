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

export function imageWord(word: string): string | undefined {
  return IMAGE_WORDS.get(word) ?? IMAGE_WORDS.get(word.replace(/s$/, ""));
}

export function isCodeWord(word: string | undefined): boolean {
  return word !== undefined && CODE_WORDS.has(word);
}
