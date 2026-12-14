const ORIGIN = "http://admigo.invalid";

export type RouteSearch = Record<string, string | string[]>;

export function routeSearch(params: URLSearchParams): RouteSearch {
  const search: RouteSearch = {};
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    search[key] = values.length === 1 ? (values[0] ?? "") : values;
  }
  return search;
}

export function pageLocation(href: string): {
  readonly to: string;
  readonly search: Readonly<Record<string, string | readonly string[]>>;
  readonly hash: string;
} {
  const url = new URL(href, ORIGIN);
  return { to: url.pathname, search: routeSearch(url.searchParams), hash: url.hash.slice(1) };
}

const SAFE_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:", "mailto:", "tel:"]);
const DOWNLOAD_PROTOCOLS: ReadonlySet<string> = new Set([...SAFE_PROTOCOLS, "blob:", "data:"]);

export function safeHref(
  href: string,
  options: { readonly download?: boolean } = {},
): string | undefined {
  const base = "location" in globalThis ? globalThis.location.href : ORIGIN;
  if (!URL.canParse(href, base)) return undefined;
  const allowed = options.download === true ? DOWNLOAD_PROTOCOLS : SAFE_PROTOCOLS;
  return allowed.has(new URL(href, base).protocol) ? href.trim() : undefined;
}

const WEB_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:"]);

export function webUrl(value: unknown, base?: string): URL | undefined {
  if (typeof value !== "string" || !URL.canParse(value, base)) return undefined;
  const url = new URL(value, base);
  return WEB_PROTOCOLS.has(url.protocol) ? url : undefined;
}

export function webHref(value: unknown): string | undefined {
  return webUrl(value) === undefined ? undefined : String(value).trim();
}

export function leaveTo(href: string, newTab = false): void {
  const safe = safeHref(href);
  if (safe === undefined) return;
  if (newTab) globalThis.open(safe, "_blank", "noopener");
  else globalThis.location.assign(safe);
}
