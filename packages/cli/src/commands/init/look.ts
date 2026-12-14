import { join } from "node:path";
import { fileContent } from "../../generation/changes.js";
import { prompts } from "../../interview/run.js";
import type { Prompter } from "../../interview/run.js";
import {
  DEFAULT_LOOK,
  interviewLook,
  normalizeAccent,
  preset,
  readChoice,
  schemeKind,
  shellKind,
  signInLayout,
} from "../../theme/look.js";
import type { Look, MatchedSite, SchemeKind } from "../../theme/look.js";
import { findSiteSource } from "../../theme/site.js";
import { THEME_FILE, siteLook } from "../theme.js";
import type { InitOptions } from "../init.js";

interface SiteContext {
  readonly root: string;
  readonly directory: string;
  readonly cwd: string;
  readonly log: (message: string) => void;
}

async function detectedSite(
  options: Pick<InitOptions, "from" | "preset" | "allowRead">,
  context: SiteContext | undefined,
): Promise<MatchedSite | undefined> {
  if (context === undefined || options.preset !== undefined) return undefined;
  const from = options.from ?? (await findSiteSource(context.root, [context.directory]));
  if (from === undefined) return undefined;
  const site = await siteLook(
    from,
    {
      cwd: context.cwd,
      directory: context.directory,
      ...(options.allowRead !== undefined && { allowRead: options.allowRead }),
    },
    context.log,
  );
  if (site !== undefined && options.from === undefined)
    context.log(
      `Found the site's style in ${from}; the admin matches it. Pass --preset to use a preset instead.`,
    );
  return site;
}

export async function refreshSite(
  options: Pick<InitOptions, "from" | "allowRead">,
  context: Pick<SiteContext, "cwd" | "directory" | "log">,
): Promise<MatchedSite | undefined> {
  if (options.from === undefined) return undefined;
  const css = await fileContent(join(context.directory, THEME_FILE));
  const base = css === null ? undefined : readChoice(css);
  return siteLook(
    options.from,
    {
      cwd: context.cwd,
      directory: context.directory,
      ...(base && { base }),
      ...(options.allowRead !== undefined && { allowRead: options.allowRead }),
    },
    context.log,
  );
}

export async function chooseLook(
  options: Pick<
    InitOptions,
    "preset" | "accent" | "shell" | "scheme" | "signIn" | "yes" | "from" | "allowRead"
  >,
  prompt: Prompter | undefined,
  answered: SchemeKind = DEFAULT_LOOK.scheme,
  context?: SiteContext,
): Promise<Look> {
  const site = await detectedSite(options, context);
  const base =
    options.preset === undefined ? (site?.choice ?? DEFAULT_LOOK.choice) : preset(options.preset);
  const choice =
    options.accent === undefined ? base : { ...base, accent: normalizeAccent(options.accent) };
  const shell = options.shell === undefined ? DEFAULT_LOOK.shell : shellKind(options.shell);
  const scheme = options.scheme === undefined ? answered : schemeKind(options.scheme);
  const signIn = options.signIn === undefined ? undefined : signInLayout(options.signIn);
  const flagged =
    options.preset !== undefined ||
    options.accent !== undefined ||
    options.shell !== undefined ||
    options.scheme !== undefined ||
    options.signIn !== undefined;
  const assets = site && { site: { brand: site.brand, files: site.files } };
  if (options.yes || flagged || (!prompt && !process.stdin.isTTY))
    return { choice, shell, scheme, ...(signIn && { signIn }), ...assets };
  return interviewLook(
    prompt ?? prompts,
    { choice: DEFAULT_LOOK.choice, shell, scheme },
    site === undefined ? {} : { site },
  );
}
