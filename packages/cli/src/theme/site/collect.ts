import { lookup } from "node:dns/promises";
import fs from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { BlockList, isIP } from "node:net";
import { dirname, join, relative, resolve } from "node:path";
import enhancedResolve from "enhanced-resolve";
import { DomUtils, parseDocument } from "htmlparser2";
import { glob } from "tinyglobby";
import { InstallerError } from "../../errors.js";
import { detectProject } from "../../project/detect.js";
import { checkedUrl } from "../../sources/network.js";
import { scriptFonts, tailwindConfigTokens } from "./scripts.js";
import type { ScriptFont } from "./scripts.js";
import { collectTokens, emptyTokens } from "./tokens.js";
import type { StyleTokens } from "./tokens.js";
import { isInside } from "../../internal/files.js";

interface Manifest {
  readonly name?: string;
  readonly short_name?: string;
}

export interface Collected {
  readonly label: string;
  readonly sources: readonly string[];
  readonly tokens: StyleTokens;
  readonly palette: ReadonlyMap<string, string>;
  readonly scripts: readonly ScriptFont[];
  readonly google: ReadonlyMap<string, string>;
  readonly name?: string;
  readonly icons: readonly string[];
  readonly navAccent: boolean;
  readonly read: (location: string) => Promise<Uint8Array | undefined>;
  readonly locate: (reference: string, base: string) => string | undefined;
}

export interface CollectOptions {
  readonly ignore?: readonly string[];
  readonly allowPrivate?: boolean;
}

const IGNORED = [
  "**/node_modules/**",
  "**/vendor/**",
  "**/dist/**",
  "**/build/**",
  "**/.next/**",
  "**/.next-*/**",
  "**/.nuxt/**",
  "**/.svelte-kit/**",
  "**/.output/**",
  "**/storage/**",
  "**/coverage/**",
  "**/.git/**",
  "**/test/**",
  "**/tests/**",
  "**/__tests__/**",
];
const STYLE_FILES = ["**/*.css"];
const CONFIG_FILES = [
  "tailwind.config.{js,cjs,mjs,ts,cts,mts}",
  "*/tailwind.config.{js,cjs,mjs,ts,cts,mts}",
];
const DOCUMENT_FILES = [
  "{,public/,src/}index.html",
  "{app,src}/**/*.{tsx,jsx}",
  "pages/_document.{tsx,jsx}",
  "resources/views/**/*.blade.php",
  "{templates,layouts,_includes,views}/**/*.{html,njk,liquid,hbs,ejs}",
];
const MANIFEST_FILES = ["**/{manifest.json,site.webmanifest,manifest.webmanifest}"];
const ICON_FILES = [
  "**/favicon.svg",
  "**/{icon,icon0}.svg",
  "**/{logo-mark,logomark,mark}.svg",
  "**/logo.svg",
  "**/logo.png",
  "**/favicon.ico",
];
const PUBLIC_DIRECTORIES = ["", "public", "static", "web", "assets", "app", "src/app"];
const STYLE_SIGNAL = /@theme|:root|@tailwind|@import\s+["']tailwindcss|@font-face|--[\w-]+\s*:/;
const DOCUMENT_SIGNAL = /<link|next\/font\/|<title/;
const TAILWIND_ENTRY = /@import\s+["']tailwindcss|@tailwind\b|@theme\b/;
const GOOGLE_HOST = "fonts.googleapis.com";
const TAG = /<[A-Za-z][\w.:-]*\b[^<>]*>/g;
const ACTIVE_MARK = /aria-current|\bactive\b|\bcurrent\b|isActive|data-active/;
const ACCENT_CLASS =
  /\b(?:bg|text)-(?:accent|primary|brand)(?:-[a-z0-9]+)?(?:\/\d+)?(?=[\s"'`}]|$)/;
const ACTIVE_RULE = /([^{}]*)\{([^{}]*)\}/g;
const ACTIVE_SELECTOR =
  /(?:nav|menu|sidebar)[^,{]*(?:\[aria-current|\.active\b|\.current\b|\.is-active\b|\[data-active)/i;
const ACCENT_PAINT = /(?:background|color)[^;]*var\(--(?:color-)?(?:accent|primary|brand)\b/;

function markedNav(text: string): boolean {
  return [...text.matchAll(TAG)].some(([tag]) => ACTIVE_MARK.test(tag) && ACCENT_CLASS.test(tag));
}

function accentRule(css: string): boolean {
  return [...css.matchAll(ACTIVE_RULE)].some(
    ([, selector = "", body = ""]) => ACTIVE_SELECTOR.test(selector) && ACCENT_PAINT.test(body),
  );
}
const MAX_FILES = 400;
const MAX_TEXT_BYTES = 2_000_000;
const MAX_ASSET_BYTES = 2_000_000;
const MAX_SHEETS = 12;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 15000;
const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);
const PRIVATE_V4 = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const;
const PRIVATE_V6 = [
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
] as const;

const privateNetwork = new BlockList();
for (const [address, prefix] of PRIVATE_V4) privateNetwork.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of PRIVATE_V6) privateNetwork.addSubnet(address, prefix, "ipv6");

const TAILWIND_IMPORT = /^tailwindcss(?:\/|$)/;
const styleResolver = enhancedResolve.ResolverFactory.createResolver({
  fileSystem: new enhancedResolve.CachedInputFileSystem(fs, 4000),
  useSyncFileSystemCalls: true,
  extensions: [".css"],
  mainFields: ["style"],
  conditionNames: ["style"],
});

interface ImportedSheet {
  readonly path: string;
  readonly packageRoot?: string;
}

async function real(path: string): Promise<string | undefined> {
  try {
    return await realpath(path);
  } catch {
    return undefined;
  }
}

async function packageRootOf(file: string): Promise<string | undefined> {
  for (let directory = dirname(file); dirname(directory) !== directory;) {
    if ((await existing([join(directory, "package.json")])) !== undefined) return directory;
    directory = dirname(directory);
  }
  return undefined;
}

async function importedSheet(url: string, from: string): Promise<ImportedSheet | undefined> {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//")) return undefined;
  if (url.startsWith(".") || url.startsWith("/"))
    return url.endsWith(".css") ? { path: resolve(dirname(from), url) } : undefined;
  if (TAILWIND_IMPORT.test(url)) return undefined;
  let found: string | false | undefined;
  try {
    found = styleResolver.resolveSync({}, dirname(from), url);
  } catch {
    return undefined;
  }
  if (typeof found !== "string" || !found.endsWith(".css")) return undefined;
  const path = await real(found);
  const packageRoot = path === undefined ? undefined : await packageRootOf(path);
  return path === undefined || packageRoot === undefined ? undefined : { path, packageRoot };
}

let ownPalette: Promise<Map<string, string>> | undefined;

async function paletteFrom(path: string): Promise<Map<string, string>> {
  const tokens = emptyTokens();
  collectTokens(tokens, await readFile(path, "utf8"), path);
  return tokens.light;
}

async function tailwindPalette(root: string | undefined): Promise<Map<string, string>> {
  if (root !== undefined) {
    try {
      return await paletteFrom(
        createRequire(join(root, "package.json")).resolve("tailwindcss/theme.css"),
      );
    } catch {
      return tailwindPalette(undefined);
    }
  }
  ownPalette ??= paletteFrom(createRequire(import.meta.url).resolve("tailwindcss/theme.css"));
  return ownPalette;
}

function googleFamilies(url: string, into: Map<string, string>): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return;
  }
  if (parsed.hostname !== GOOGLE_HOST) return;
  for (const value of parsed.searchParams.getAll("family")) {
    const family = value.split(":")[0]?.replaceAll("+", " ").trim();
    if (family) into.set(family.toLowerCase(), url);
  }
}

type Element = ReturnType<typeof DomUtils.getElementsByTagName>[number];

interface Page {
  readonly stylesheets: string[];
  readonly styles: string[];
  readonly icons: string[];
  readonly manifest?: string;
  readonly title?: string;
}

function attribute(element: Element, name: string): string | undefined {
  const value = element.attribs[name]?.trim();
  return value === undefined || value === "" || value.includes("{{") || value.includes("{!!")
    ? undefined
    : value;
}

function readPage(html: string): Page {
  const document = parseDocument(html);
  const links = DomUtils.getElementsByTagName("link", document);
  const relOf = (link: Element) => (attribute(link, "rel") ?? "").toLowerCase().split(/\s+/);
  const hrefs = (wanted: (rels: string[]) => boolean) =>
    links.flatMap((link) => {
      const href = attribute(link, "href");
      return href !== undefined && wanted(relOf(link)) ? [href] : [];
    });
  const siteName = DomUtils.getElementsByTagName("meta", document).find(
    (meta) => attribute(meta, "property") === "og:site_name",
  );
  const title = DomUtils.getElementsByTagName("title", document)[0];
  const titleText = title === undefined ? undefined : DomUtils.textContent(title).trim();
  const name = (siteName && attribute(siteName, "content")) ?? (titleText || undefined);
  const manifest = hrefs((rels) => rels.includes("manifest"))[0];
  return {
    stylesheets: hrefs((rels) => rels.includes("stylesheet")),
    styles: DomUtils.getElementsByTagName("style", document).map((style) =>
      DomUtils.textContent(style),
    ),
    icons: hrefs((rels) => rels.includes("icon") || rels.includes("apple-touch-icon")).sort(
      (a, b) => Number(b.endsWith(".svg")) - Number(a.endsWith(".svg")),
    ),
    ...(manifest !== undefined && { manifest }),
    ...(name !== undefined && !name.includes("{{") && { title: name }),
  };
}

function manifestName(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return undefined;
    const { name, short_name: shortName } = parsed as Manifest;
    return typeof name === "string" && name.trim() !== ""
      ? name.trim()
      : typeof shortName === "string" && shortName.trim() !== ""
        ? shortName.trim()
        : undefined;
  } catch {
    return undefined;
  }
}

async function textFile(path: string): Promise<string | undefined> {
  try {
    if ((await stat(path)).size > MAX_TEXT_BYTES) return undefined;
    return await readFile(path, "utf8");
  } catch {
    return undefined;
  }
}

async function binaryFile(path: string): Promise<Uint8Array | undefined> {
  try {
    if ((await stat(path)).size > MAX_ASSET_BYTES) return undefined;
    return new Uint8Array(await readFile(path));
  } catch {
    return undefined;
  }
}

async function files(
  root: string,
  patterns: readonly string[],
  ignore: readonly string[],
): Promise<string[]> {
  const found = await glob([...patterns], {
    cwd: root,
    onlyFiles: true,
    ignore: [...IGNORED, ...ignore],
    deep: 7,
  });
  return found
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b))
    .slice(0, MAX_FILES);
}

function relativeIgnores(root: string, ignore: readonly string[]): string[] {
  return ignore
    .map((path) => resolve(path))
    .filter((path) => isInside(root, path) && path !== root)
    .map((path) => `${relative(root, path)}/**`);
}

function localLocator(root: string) {
  return (reference: string, base: string): string | undefined => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(reference) || reference.startsWith("//")) return undefined;
    const clean = reference.split(/[?#]/)[0] ?? "";
    if (clean === "") return undefined;
    if (!clean.startsWith("/")) return resolve(dirname(base), clean);
    return PUBLIC_DIRECTORIES.map((directory) => join(root, directory, clean)).find((path) =>
      isInside(root, path),
    );
  };
}

async function existing(paths: readonly (string | undefined)[]): Promise<string | undefined> {
  for (const path of paths) {
    if (path === undefined) continue;
    try {
      if ((await stat(path)).isFile()) return path;
    } catch {
      continue;
    }
  }
  return undefined;
}

const PROJECT_MARKERS = ["package.json", "composer.json", "Gemfile", "pyproject.toml", ".git"];
const MAX_ANCESTORS = 6;

async function projectRoot(file: string): Promise<string> {
  let directory = dirname(file);
  for (let level = 0; level < MAX_ANCESTORS; level += 1) {
    for (const marker of PROJECT_MARKERS)
      try {
        await stat(join(directory, marker));
        return directory;
      } catch {
        continue;
      }
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return dirname(file);
}

async function entrySheets(root: string, ignore: readonly string[]): Promise<string[]> {
  const sheets = (await files(root, STYLE_FILES, ignore)).map((file) => join(root, file));
  for (const path of sheets) if (TAILWIND_ENTRY.test((await textFile(path)) ?? "")) return [path];
  return sheets;
}

async function iconFiles(
  root: string,
  ignore: readonly string[],
  near: string | undefined,
): Promise<string[]> {
  const found: string[] = [];
  for (const pattern of ICON_FILES) {
    const paths = (await files(root, [pattern], ignore)).map((file) => join(root, file));
    const close = near === undefined ? [] : paths.filter((path) => dirname(path) === near);
    found.push(...close, ...paths.filter((path) => !close.includes(path)));
  }
  return found;
}

interface Documents {
  readonly scripts: ScriptFont[];
  readonly icons: string[];
  readonly sheets: string[];
  readonly styles: { readonly css: string; readonly base: string }[];
  title?: string;
  manifest?: string;
  navAccent: boolean;
}

async function readDocuments(
  root: string,
  ignore: readonly string[],
  locate: (reference: string, base: string) => string | undefined,
  google: Map<string, string>,
): Promise<Documents> {
  const documents: Documents = {
    scripts: [],
    icons: [],
    sheets: [],
    styles: [],
    navAccent: false,
  };
  for (const file of await files(root, DOCUMENT_FILES, ignore)) {
    const path = join(root, file);
    const text = await textFile(path);
    if (text !== undefined && markedNav(text)) documents.navAccent = true;
    if (text === undefined || !DOCUMENT_SIGNAL.test(text)) continue;
    if (/\.[jt]sx$/.test(file)) {
      documents.scripts.push(...scriptFonts(text));
      continue;
    }
    const page = readPage(text);
    for (const href of page.stylesheets) {
      googleFamilies(href, google);
      const sheet = locate(href, path);
      if (sheet?.endsWith(".css")) documents.sheets.push(sheet);
    }
    documents.styles.push(...page.styles.map((css) => ({ css, base: path })));
    documents.icons.push(...page.icons.flatMap((icon) => locate(icon, path) ?? []));
    documents.title ??= page.title;
    documents.manifest ??= page.manifest === undefined ? undefined : locate(page.manifest, path);
  }
  return documents;
}

async function collectLocal(from: string, options: CollectOptions): Promise<Collected | undefined> {
  const target = resolve(from);
  let directory: boolean;
  try {
    directory = (await stat(target)).isDirectory();
  } catch {
    return undefined;
  }
  const root = (await real(directory ? target : await projectRoot(target))) ?? target;
  const ignore = relativeIgnores(root, options.ignore ?? []);
  const locate = localLocator(root);
  const tokens = emptyTokens();
  const sources: string[] = [];
  const seen = new Set<string>();
  const google = new Map<string, string>();
  let ruled = false;
  const imported = new Set<string>();
  const readable = async (location: string): Promise<string | undefined> => {
    const path = await real(location);
    if (path === undefined) return undefined;
    return isInside(root, path) || [...imported].some((directory) => isInside(directory, path))
      ? path
      : undefined;
  };
  const project = await detectProject(root);
  const boundary =
    project.layout === "workspace" ? ((await real(project.root)) ?? project.root) : root;
  const admit = (packageRoot: string) => {
    if (isInside(boundary, packageRoot) && !isInside(packageRoot, root)) imported.add(packageRoot);
  };
  const readSheet = async (location: string, depth: number): Promise<void> => {
    if (depth > MAX_SHEETS) return;
    const path = await readable(location);
    if (path === undefined || seen.has(path)) return;
    seen.add(path);
    const css = await textFile(path);
    if (css !== undefined && accentRule(css)) ruled = true;
    if (css === undefined || css.includes("admigo-theme") || !STYLE_SIGNAL.test(css)) return;
    const before = tokens.light.size + tokens.dark.size + tokens.faces.length;
    const imports = tokens.imports.length;
    collectTokens(tokens, css, path);
    for (const { url } of tokens.imports.slice(imports)) {
      googleFamilies(url, google);
      const sheet = await importedSheet(url, path);
      if (sheet === undefined) continue;
      if (sheet.packageRoot !== undefined) admit(sheet.packageRoot);
      await readSheet(sheet.path, depth + 1);
    }
    if (tokens.light.size + tokens.dark.size + tokens.faces.length > before)
      sources.push(relative(root, path) || path);
  };
  const documents = await readDocuments(root, ignore, locate, google);
  for (const path of directory ? await entrySheets(root, ignore) : [target])
    await readSheet(path, 0);
  if (directory) for (const path of documents.sheets) await readSheet(path, 0);
  for (const { css, base } of documents.styles) collectTokens(tokens, css, base);
  const configPath = directory
    ? (await files(root, CONFIG_FILES, ignore)).map((file) => join(root, file))[0]
    : undefined;
  const config = configPath === undefined ? undefined : await textFile(configPath);
  if (configPath !== undefined && config !== undefined) {
    const configTokens = tailwindConfigTokens(config);
    for (const [name, value] of configTokens)
      if (!tokens.light.has(name)) tokens.light.set(name, value);
    if (configTokens.size > 0) sources.push(relative(root, configPath));
  }
  for (const { variable, family } of documents.scripts)
    if (variable !== undefined && !tokens.light.has(variable))
      tokens.light.set(variable, `"${family}"`);
  const manifests = [
    ...(documents.manifest === undefined ? [] : [documents.manifest]),
    ...(await files(root, MANIFEST_FILES, ignore)).map((file) => join(root, file)),
  ];
  let name: string | undefined;
  let manifest: string | undefined;
  for (const path of manifests) {
    if (name !== undefined) break;
    name = manifestName(await textFile(path));
    if (name !== undefined) manifest = path;
  }
  const icons: string[] = [];
  for (const icon of [
    ...documents.icons,
    ...(await iconFiles(root, ignore, manifest === undefined ? undefined : dirname(manifest))),
  ])
    if (!icons.includes(icon) && (await existing([icon])) !== undefined) icons.push(icon);
  const resolvedName = name ?? documents.title;
  return {
    label: relative(process.cwd(), root) || ".",
    sources,
    tokens,
    palette: await tailwindPalette(root),
    scripts: documents.scripts,
    google,
    ...(resolvedName !== undefined && { name: resolvedName }),
    icons,
    navAccent: documents.navAccent || ruled || documents.styles.some(({ css }) => accentRule(css)),
    read: async (location) => {
      const path = await readable(location);
      return path === undefined ? undefined : binaryFile(path);
    },
    locate,
  };
}

async function assertPublic(url: URL, allowPrivate: boolean): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses =
    isIP(host) === 0
      ? await lookup(host, { all: true }).then(
          (found) => found.map(({ address, family }) => ({ address, family })),
          () => [],
        )
      : [{ address: host, family: isIP(host) }];
  const isPrivate =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    addresses.some(({ address, family }) =>
      privateNetwork.check(address, family === 6 ? "ipv6" : "ipv4"),
    );
  if (isPrivate && !allowPrivate)
    throw new InstallerError(
      "consent_required",
      `${url.origin} is on a private network. Reading it requires explicit consent (--allow-read).`,
    );
}

async function bounded(response: Response, limit: number): Promise<Uint8Array | undefined> {
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    return undefined;
  }
  const body = new Uint8Array(await response.arrayBuffer());
  return body.byteLength > limit ? undefined : body;
}

function remoteReader(allowPrivate: boolean) {
  return async (location: string, limit = MAX_ASSET_BYTES): Promise<Uint8Array | undefined> => {
    let current = checkedUrl(location);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      await assertPublic(current, allowPrivate);
      const response = await fetch(current, {
        method: "GET",
        redirect: "manual",
        credentials: "omit",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const next = response.headers.get("location");
      if (REDIRECT_CODES.has(response.status) && next !== null) {
        await response.body?.cancel();
        current = checkedUrl(new URL(next, current).href);
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        return undefined;
      }
      return bounded(response, limit);
    }
    return undefined;
  };
}

async function collectRemote(
  from: string,
  options: CollectOptions,
): Promise<Collected | undefined> {
  const start = checkedUrl(from);
  await assertPublic(start, options.allowPrivate === true);
  const fetchBytes = remoteReader(options.allowPrivate === true);
  const decoder = new TextDecoder();
  const text = async (url: string) => {
    const body = await fetchBytes(url, MAX_TEXT_BYTES).catch((error: unknown) => {
      if (error instanceof InstallerError) throw error;
      return undefined;
    });
    return body === undefined ? undefined : decoder.decode(body);
  };
  const html = await text(start.href);
  if (html === undefined) return undefined;
  const page = readPage(html);
  const tokens = emptyTokens();
  const google = new Map<string, string>();
  const locate = (reference: string, base: string) => {
    try {
      const url = new URL(reference, base);
      return ["http:", "https:"].includes(url.protocol) ? url.href : undefined;
    } catch {
      return undefined;
    }
  };
  const queue = page.stylesheets.flatMap((href) => locate(href, start.href) ?? []);
  const seen = new Set<string>();
  let navAccent = markedNav(html) || page.styles.some(accentRule);
  while (queue.length > 0 && seen.size < MAX_SHEETS) {
    const url = queue.shift() ?? "";
    if (seen.has(url)) continue;
    seen.add(url);
    googleFamilies(url, google);
    if (new URL(url).hostname === GOOGLE_HOST) continue;
    const css = await text(url);
    if (css === undefined) continue;
    const imports = tokens.imports.length;
    if (accentRule(css)) navAccent = true;
    collectTokens(tokens, css, url);
    for (const item of tokens.imports.slice(imports)) {
      const next = locate(item.url, url);
      if (next !== undefined) queue.push(next);
    }
  }
  for (const style of page.styles) collectTokens(tokens, style, start.href);
  const manifestUrl = page.manifest === undefined ? undefined : locate(page.manifest, start.href);
  const name =
    manifestName(manifestUrl === undefined ? undefined : await text(manifestUrl)) ?? page.title;
  const icons = [
    ...page.icons.flatMap((icon) => locate(icon, start.href) ?? []),
    new URL("/favicon.ico", start).href,
  ];
  return {
    label: start.href,
    sources: [start.href],
    tokens,
    palette: await tailwindPalette(undefined),
    scripts: [],
    google,
    ...(name !== undefined && { name }),
    icons,
    navAccent,
    read: (location) => fetchBytes(location),
    locate,
  };
}

export function isUrl(from: string): boolean {
  return /^[a-z][a-z0-9+.-]+:/i.test(from);
}

export async function collect(
  from: string,
  options: CollectOptions = {},
): Promise<Collected | undefined> {
  return isUrl(from) ? collectRemote(from, options) : collectLocal(from, options);
}
