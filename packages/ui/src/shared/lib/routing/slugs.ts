import { kebabCase } from "es-toolkit/string";

export interface RouteSlugs {
  readonly slug: (name: string) => string;
  readonly name: (segment: string) => string | undefined;
}

export function routeSlugs(
  names: readonly string[],
  configured: Readonly<Record<string, string>> = {},
): RouteSlugs {
  const bySlug = new Map<string, string>();
  const byName = new Map<string, string>();
  const claim = (name: string, slug: string): void => {
    bySlug.set(slug, name);
    byName.set(name, slug);
  };
  for (const name of names) {
    const wanted = configured[name];
    if (wanted !== undefined) claim(name, wanted);
  }
  for (const name of names) {
    if (byName.has(name)) continue;
    const base = kebabCase(name) || name;
    let slug = base;
    for (let suffix = 2; bySlug.has(slug); suffix += 1) slug = `${base}-${String(suffix)}`;
    claim(name, slug);
  }
  return {
    slug: (name) => byName.get(name) ?? name,
    name: (segment) => bySlug.get(segment) ?? (byName.has(segment) ? segment : undefined),
  };
}
