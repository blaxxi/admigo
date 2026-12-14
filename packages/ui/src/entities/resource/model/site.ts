import type { FieldDef, ResourceDef } from "@admigo/core";
import type { FaceSite, FaviconProvider, SiteSetting } from "@/shared/config";
import { webUrl } from "@/shared/lib";

const SITE_NAME =
  /(^|_)(website|web_?site|url|uri|link|domain|homepage|site|platform|source|marketplace|provider)s?$/iu;
const DOMAIN = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/iu;
const WORD = /^[a-z][a-z0-9-]{2,30}$/iu;
const WWW = /^www\./iu;
const OWN_SITE_NAME = /^(website|web_?site|homepage|home_?page|domain|site|url)$/iu;
const ICON_PX = 32;
const GENERIC: ReadonlySet<string> = new Set([
  "admin",
  "android",
  "api",
  "app",
  "cli",
  "desktop",
  "direct",
  "email",
  "external",
  "import",
  "internal",
  "ios",
  "manual",
  "mobile",
  "none",
  "offline",
  "online",
  "organic",
  "other",
  "paid",
  "partner",
  "phone",
  "referral",
  "sms",
  "social",
  "system",
  "unknown",
  "web",
  "webhook",
]);

function clean(domain: string | undefined): string | undefined {
  const host = domain?.trim().toLowerCase().replace(WWW, "");
  return host === undefined || !DOMAIN.test(host) ? undefined : host;
}

function guessed(field: FieldDef, text: string): string | undefined {
  const host = webUrl(text)?.hostname;
  if (host !== undefined) return host;
  if (DOMAIN.test(text)) return text;
  if (!SITE_NAME.test(field.name) || !WORD.test(text)) return undefined;
  const word = text.toLowerCase();
  return GENERIC.has(word) ? undefined : `${word}.com`;
}

export function siteDomain(
  field: FieldDef,
  value: unknown,
  setting?: SiteSetting | false,
): string | undefined {
  if (setting === false) return undefined;
  if (setting !== undefined) return clean(setting.domain(value));
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (field.type === "url") return clean(webUrl(text)?.hostname);
  if (!SITE_NAME.test(field.name)) return undefined;
  return clean(guessed(field, text));
}

export function faviconUrl(
  provider: FaviconProvider | false | undefined,
  domain: string,
): string | undefined {
  if (provider === undefined || provider === false) return undefined;
  if (provider !== "google") return provider(domain);
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${String(ICON_PX)}`;
}

type Row = Readonly<Record<string, unknown>>;

function ownSiteField(def: ResourceDef): FieldDef | undefined {
  return def.fields.find((field) => OWN_SITE_NAME.test(field.name));
}

export function recordSite(def: ResourceDef, record: Row, site?: FaceSite): string | undefined {
  if (typeof site === "function") return clean(site(record));
  const field =
    site === undefined
      ? ownSiteField(def)
      : def.fields.find((candidate) => candidate.name === site);
  if (field === undefined) return undefined;
  const value = record[field.name];
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return clean(webUrl(text)?.hostname ?? text);
}
