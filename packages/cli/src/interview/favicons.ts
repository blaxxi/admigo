import { InstallerError } from "../errors.js";
import { faviconChoices } from "./state.js";
import type { FaviconChoice } from "./state.js";
import { prompts } from "./run.js";
import type { Prompter } from "./run.js";

export const FAVICON_QUESTION =
  "Show site icons for website values? Icons load from Google's favicon service (this sends each domain to Google)";

const GOOGLE_HOST = "www.google.com";
const OWN = /\bfavicons\s*:/;
const LITERAL = /\bfavicons\s*:\s*(?:(["'])(google)\1|(false))/;
const HOST = /https?:\/\/([^/"'`\s$]+)/;
const APP = /<AdmigoApp\b/;
const DISPLAY = /\bdisplay=\{\{/;

export function faviconChoice(value: string): FaviconChoice {
  const found = faviconChoices.find((choice) => choice === value);
  if (found === undefined)
    throw new InstallerError(
      "invalid_favicons",
      `Unknown favicon provider ${value}. Use ${faviconChoices.join(" or ")}.`,
    );
  return found;
}

export async function chooseFavicons(
  options: {
    readonly favicons?: string;
    readonly current?: FaviconChoice;
    readonly yes?: boolean;
  },
  prompt: Prompter | undefined,
): Promise<FaviconChoice> {
  if (options.favicons !== undefined) return faviconChoice(options.favicons);
  const current = options.current ?? "off";
  if (options.yes || (!prompt && !process.stdin.isTTY)) return current;
  return faviconChoice(
    await (prompt ?? prompts).select(
      FAVICON_QUESTION,
      [
        { value: "off", label: "No, show a colored dot and make no external requests" },
        { value: "google", label: "Yes, load each site's icon from Google's favicon service" },
      ],
      current,
    ),
  );
}

export function faviconDisplay(choice: FaviconChoice | undefined): { favicons?: "google" } {
  return choice === "google" ? { favicons: "google" } : {};
}

export type FaviconEdit =
  | { readonly kind: "written"; readonly text: string }
  | { readonly kind: "unchanged" }
  | { readonly kind: "custom" }
  | { readonly kind: "missing" };

export function withFavicons(main: string, choice: FaviconChoice): FaviconEdit {
  const literal = LITERAL.exec(main);
  if (literal === null && OWN.test(main)) return { kind: "custom" };
  const set = literal?.[2] === "google";
  if (set === (choice === "google")) return { kind: "unchanged" };
  if (literal !== null)
    return {
      kind: "written",
      text: main
        .replace(new RegExp(`${LITERAL.source}\\s*,?\\s*`), "")
        .replace(/\s*display=\{\{\s*\}\}/, ""),
    };
  if (DISPLAY.test(main))
    return { kind: "written", text: main.replace(DISPLAY, 'display={{ favicons: "google", ') };
  if (!APP.test(main)) return { kind: "missing" };
  return {
    kind: "written",
    text: main.replace(APP, '<AdmigoApp display={{ favicons: "google" }}'),
  };
}

export function describeFavicons(main: string | undefined, saved: FaviconChoice | undefined) {
  if (main !== undefined && OWN.test(main) && !LITERAL.test(main)) {
    const host = HOST.exec(main.slice(main.search(OWN)))?.[1];
    return host === undefined
      ? "Site icons: on; icons load from your own favicons provider in src/app/main.tsx"
      : `Site icons: on; icons load from ${host}`;
  }
  const on = main === undefined ? saved === "google" : LITERAL.exec(main)?.[2] === "google";
  return on
    ? `Site icons: on; each site's domain is sent to Google's favicon service (${GOOGLE_HOST})`
    : "Site icons: off; no external icon requests (values show a colored dot)";
}
