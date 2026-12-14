function region(tag: string): string | undefined {
  try {
    return new Intl.Locale(tag).region;
  } catch {
    return undefined;
  }
}

function language(tag: string): string | undefined {
  try {
    return new Intl.Locale(tag).language;
  } catch {
    return undefined;
  }
}

export function regionalLocale(locale: string, preferred: readonly string[]): string {
  if (region(locale) !== undefined) return locale;
  const own = language(locale);
  const same = preferred.find((tag) => language(tag) === own && region(tag) !== undefined);
  if (same !== undefined) return same;
  return locale;
}

export function formatLocale(locale: string, preferred: readonly string[]): string {
  if (region(locale) !== undefined) return locale;
  return preferred.find((tag) => region(tag) !== undefined) ?? locale;
}
