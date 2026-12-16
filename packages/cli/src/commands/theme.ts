import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { resolveConfig } from "prettier";
import { format } from "prettier";
import { appDirectory, readSavedDefault, writeSavedDefault } from "../config/load.js";
import { chooseFavicons, withFavicons } from "../interview/favicons.js";
import type { FaviconChoice } from "../interview/state.js";
import { prompts } from "../interview/run.js";
import type { Prompter } from "../interview/run.js";
import {
  DEFAULT_LOOK,
  contrastLines,
  interviewLook,
  layoutText,
  normalizeAccent,
  preset,
  readChoice,
  schemeKind,
  schemes,
  shellKind,
  shells,
  themeText,
  withColorScheme,
} from "../theme/look.js";
import type { Look, MatchedSite, SchemeKind, ShellKind } from "../theme/look.js";
import { matchSite } from "../theme/site.js";
import { isUrl } from "../theme/site/collect.js";
import { optionalText } from "../internal/files.js";

export const THEME_FILE = "src/app/theme.css";
export const LAYOUT_FILE = "src/app/layout.tsx";
export const MAIN_FILE = "src/app/main.tsx";
const PAGE_FILE = "index.html";

const BRAND_PROP =
  /brand=\{\{\s*name:\s*(["'])((?:(?!\1).)*)\1\s*(?:,\s*logoUrl:\s*(["'])(?:(?!\3).)*\3\s*)?,?\s*\}\}/;

export interface ThemeOptions {
  readonly cwd?: string;
  readonly dir?: string;
  readonly preset?: string;
  readonly accent?: string;
  readonly navActive?: string;
  readonly shell?: string;
  readonly scheme?: string;
  readonly from?: string;
  readonly allowRead?: boolean;
  readonly favicons?: string;
  readonly yes?: boolean;
}

function squash(text: string): string {
  return text.replace(/\s+/g, "");
}

async function generatedLayout(
  layout: string | undefined,
): Promise<{ readonly shell: ShellKind; readonly scheme: SchemeKind } | undefined> {
  if (layout === undefined) return undefined;
  for (const shell of shells)
    for (const scheme of schemes)
      if (squash(await layoutText(shell, scheme)) === squash(layout)) return { shell, scheme };
  return undefined;
}

export async function shellOf(layout: string | undefined): Promise<ShellKind | undefined> {
  return (await generatedLayout(layout))?.shell;
}

export async function siteLook(
  from: string,
  options: {
    readonly cwd: string;
    readonly directory: string;
    readonly base?: Look["choice"];
    readonly allowRead?: boolean;
  },
  log: (message: string) => void,
): Promise<MatchedSite | undefined> {
  const match = await matchSite(isUrl(from) ? from : resolve(options.cwd, from), {
    ignore: [options.directory],
    allowPrivate: options.allowRead === true,
    ...(options.base && { base: options.base }),
  });
  if (match.kind === "matched") return match;
  log(match.reason);
  return undefined;
}

function siteAssets(site: MatchedSite): NonNullable<Look["site"]> {
  return { brand: site.brand, files: site.files };
}

function interactive(options: ThemeOptions, prompt: Prompter | undefined): boolean {
  const flagged =
    options.preset !== undefined ||
    options.accent !== undefined ||
    options.navActive !== undefined ||
    options.shell !== undefined ||
    options.scheme !== undefined ||
    options.favicons !== undefined;
  return !flagged && !options.yes && (prompt !== undefined || process.stdin.isTTY);
}

async function pick(
  options: ThemeOptions,
  current: Partial<Look>,
  prompt: Prompter | undefined,
  site: MatchedSite | undefined,
): Promise<Look> {
  if (interactive(options, prompt))
    return interviewLook(prompt ?? prompts, current, site === undefined ? {} : { site });
  const base =
    options.preset === undefined
      ? (site?.choice ?? current.choice ?? DEFAULT_LOOK.choice)
      : preset(options.preset);
  const accented =
    options.accent === undefined ? base : { ...base, accent: normalizeAccent(options.accent) };
  return {
    choice:
      options.navActive === undefined
        ? accented
        : withNavActive(accented, navActiveKind(options.navActive)),
    shell:
      options.shell === undefined
        ? (current.shell ?? DEFAULT_LOOK.shell)
        : shellKind(options.shell),
    scheme:
      options.scheme === undefined
        ? (current.scheme ?? DEFAULT_LOOK.scheme)
        : schemeKind(options.scheme),
    ...(site !== undefined && options.preset === undefined && { site: siteAssets(site) }),
  };
}

function navActiveKind(value: string): "neutral" | "accent" {
  if (value === "neutral" || value === "accent") return value;
  throw new Error(`Unknown navigation highlight "${value}". Choose one of: neutral, accent.`);
}

function withNavActive(choice: Look["choice"], kind: "neutral" | "accent"): Look["choice"] {
  return { ...choice, navActive: kind === "accent" ? kind : undefined };
}

export type ThemeWriter = (path: string, text: string) => Promise<void>;

async function writeText(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
}

async function writeSite(
  directory: string,
  site: NonNullable<Look["site"]>,
  log: (message: string) => void,
  write: ThemeWriter,
): Promise<void> {
  for (const [file, text] of site.files) {
    await write(join(directory, file), text);
    log(`Wrote ${file}.`);
  }
  const logo = site.brand.logo;
  if (logo === undefined) return;
  const mainPath = join(directory, MAIN_FILE);
  const main = await optionalText(mainPath);
  const found = main === undefined ? null : BRAND_PROP.exec(main);
  if (main === undefined || found === null) {
    log(
      `Set logoUrl: ${JSON.stringify(logo)} in the brand prop of AdmigoApp in ${MAIN_FILE} to show the site logo.`,
    );
    return;
  }
  const [prop, quote = '"', name = ""] = found;
  await write(
    mainPath,
    main.replace(
      prop,
      `brand={{ name: ${quote}${name}${quote}, logoUrl: ${quote}${logo}${quote} }}`,
    ),
  );
  log(`Set the brand logo to ${logo} in ${MAIN_FILE}.`);
}

export async function applySiteLook(
  directory: string,
  site: MatchedSite,
  log: (message: string) => void,
  write: ThemeWriter = writeText,
): Promise<void> {
  const themePath = join(directory, THEME_FILE);
  const prettier = (await resolveConfig(themePath)) ?? {};
  const { text, issues } = await themeText(await optionalText(themePath), site.choice, prettier);
  await write(themePath, text);
  log(`Matched the site: ${site.choice.source ?? ""}.`);
  for (const line of contrastLines(issues)) log(line);
  await writeSite(directory, siteAssets(site), log, write);
}

export async function theme(
  options: ThemeOptions,
  io: { readonly log?: (message: string) => void; readonly prompt?: Prompter } = {},
): Promise<Look> {
  const log = io.log ?? console.log;
  const directory = await appDirectory(options.cwd ?? process.cwd(), options.dir);
  const themePath = join(directory, THEME_FILE);
  const layoutPath = join(directory, LAYOUT_FILE);
  const existing = await optionalText(themePath);
  const layout = await optionalText(layoutPath);
  const generated = await generatedLayout(layout);
  const currentShell = generated?.shell;
  const saved = await readSavedDefault(directory, "look");
  const currentScheme = saved === undefined ? undefined : schemeKind(saved);
  const currentChoice = existing === undefined ? undefined : readChoice(existing);
  const site =
    options.from === undefined
      ? undefined
      : await siteLook(
          options.from,
          {
            cwd: options.cwd ?? process.cwd(),
            directory,
            ...(currentChoice && { base: currentChoice }),
            ...(options.allowRead !== undefined && { allowRead: options.allowRead }),
          },
          log,
        );
  const look = await pick(
    options,
    {
      ...(currentChoice !== undefined && { choice: currentChoice }),
      ...(currentShell !== undefined && { shell: currentShell }),
      ...(currentScheme !== undefined && { scheme: currentScheme }),
    },
    io.prompt,
    site,
  );
  const prettier = (await resolveConfig(themePath)) ?? {};
  const { text, issues } = await themeText(existing, look.choice, prettier);
  await mkdir(dirname(themePath), { recursive: true });
  await writeFile(themePath, text);
  log(`Updated ${THEME_FILE}; your own rules outside the admigo-theme layer were kept.`);
  if (look.choice.source !== undefined) log(`Matched the site: ${look.choice.source}.`);
  for (const line of contrastLines(issues)) log(line);
  if (look.site !== undefined) await writeSite(directory, look.site, log, writeText);
  if (saved !== undefined && look.scheme !== currentScheme) {
    await writeSavedDefault(directory, "look", look.scheme);
    log(`Set the color scheme to ${look.scheme} in src/admin.config.ts.`);
  }
  await syncPageScheme(directory, look.scheme, log);
  const layoutAsked =
    layout === undefined ||
    currentShell !== undefined ||
    options.shell !== undefined ||
    options.scheme !== undefined ||
    interactive(options, io.prompt);
  if (layoutAsked && (look.shell !== currentShell || look.scheme !== generated?.scheme)) {
    const next = await format(await layoutText(look.shell, look.scheme), {
      ...((await resolveConfig(layoutPath)) ?? {}),
      filepath: layoutPath,
    });
    if (layout === undefined || currentShell !== undefined) {
      await writeFile(layoutPath, next);
      log(`Updated ${LAYOUT_FILE} to the ${look.shell} shell (${look.scheme} color scheme).`);
    } else {
      log(
        `${LAYOUT_FILE} has your own edits, so it was left as is. To use the ${look.shell} shell, compose it like this:\n\n${next}`,
      );
    }
  }
  await applyFavicons(directory, options, io.prompt, log);
  return look;
}

async function syncPageScheme(
  directory: string,
  scheme: SchemeKind,
  log: (message: string) => void,
): Promise<void> {
  const path = join(directory, PAGE_FILE);
  const page = await optionalText(path);
  if (page === undefined) return;
  const next = withColorScheme(page, scheme);
  if (next === page) return;
  await writeFile(path, next);
  log(`Set the page color scheme in ${PAGE_FILE}.`);
}

async function applyFavicons(
  directory: string,
  options: ThemeOptions,
  prompt: Prompter | undefined,
  log: (message: string) => void,
): Promise<void> {
  const saved = await readSavedDefault(directory, "favicons");
  const current: FaviconChoice = saved === "google" ? "google" : "off";
  const choice = await chooseFavicons(
    {
      current,
      yes: !interactive(options, prompt),
      ...(options.favicons !== undefined && { favicons: options.favicons }),
    },
    prompt ?? prompts,
  );
  const mainPath = join(directory, MAIN_FILE);
  const main = await optionalText(mainPath);
  const edit = main === undefined ? { kind: "missing" as const } : withFavicons(main, choice);
  if (edit.kind === "custom") {
    if (choice !== current || options.favicons !== undefined)
      log(`${MAIN_FILE} sets its own favicons provider; it was left as is.`);
    return;
  }
  if (edit.kind === "missing") {
    if (choice !== current)
      log(
        `Set display.favicons${choice === "google" ? ': "google"' : ": false"} on AdmigoApp to ${choice === "google" ? "show" : "hide"} site icons.`,
      );
  } else if (edit.kind === "written") {
    await writeFile(
      mainPath,
      await format(edit.text, { ...((await resolveConfig(mainPath)) ?? {}), filepath: mainPath }),
    );
    log(
      choice === "google"
        ? `Site icons on in ${MAIN_FILE}: each site's domain is sent to Google's favicon service.`
        : `Site icons off in ${MAIN_FILE}: values show a colored dot and nothing loads externally.`,
    );
  }
  if (saved !== undefined && choice !== saved) {
    await writeSavedDefault(directory, "favicons", choice);
    log(`Saved the site icon choice (${choice}) in src/admin.config.ts.`);
  }
}
