export type RawSearch = Readonly<Record<string, string | readonly string[]>>;

export function parseSearch(searchStr: string): RawSearch {
  const params = new URLSearchParams(searchStr);
  return Object.fromEntries(
    [...new Set(params.keys())].map((key) => {
      const values = params.getAll(key);
      const [only] = values;
      return [key, values.length === 1 && only !== undefined ? only : values];
    }),
  );
}

export function stringifySearch(search: Readonly<Record<string, unknown>>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (typeof item === "string" || typeof item === "number" || typeof item === "boolean") {
        params.append(key, String(item));
      }
    }
  }
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}
