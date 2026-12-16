import Color from "colorjs.io";
import {
  THEME_FONTS,
  THEME_PRESETS,
  checkThemeCss,
  readThemeChoice,
  resolveThemeColors,
  updateThemeCss,
} from "@admigo/ui/theme";
import type { ContrastIssue, ThemeChoice, ThemeFamily } from "@admigo/ui/theme";
import { SIGN_IN_LAYOUTS } from "@admigo/ui/catalog";
import type { SignInLayoutChoice } from "@admigo/ui/catalog";
import { format } from "prettier";
import type { Options } from "prettier";
import type { Prompter } from "../interview/run.js";
import { readTemplate } from "../generation/runtime.js";
import type { SiteBrand, SiteMatch } from "./site.js";

export const shells = ["sidebar", "rail", "top"] as const;
export type ShellKind = (typeof shells)[number];
export const schemes = ["switch", "light", "dark", "system"] as const;
export type SchemeKind = (typeof schemes)[number];

export type SignInLayout = SignInLayoutChoice;

export function signInLayouts(): readonly SignInLayout[] {
  return SIGN_IN_LAYOUTS;
}

export function signInLayout(id: string, layouts = signInLayouts()): SignInLayout {
  const found = layouts.find((layout) => layout.id === id);
  if (found === undefined)
    throw new Error(
      `Unknown sign-in layout "${id}". Choose one of: ${layouts.map((layout) => layout.id).join(", ") || "none available"}.`,
    );
  return found;
}

export interface SiteAssets {
  readonly brand: SiteBrand;
  readonly files: ReadonlyMap<string, string>;
}

export interface Look {
  readonly choice: ThemeChoice;
  readonly shell: ShellKind;
  readonly scheme: SchemeKind;
  readonly signIn?: SignInLayout;
  readonly site?: SiteAssets;
}

export type MatchedSite = Extract<SiteMatch, { readonly kind: "matched" }>;

const SHELL_LABELS: Readonly<Record<ShellKind, string>> = {
  sidebar: "Sidebar with sections",
  rail: "Icon rail with a section panel and workspace switcher",
  top: "Top bar with menus, for small admins",
};
const SCHEME_LABELS: Readonly<Record<SchemeKind, string>> = {
  switch: "Light and dark with a switch",
  light: "Light only",
  dark: "Dark only",
  system: "Follow the system, no switch",
};
const SCHEME_CONTENT: Readonly<Record<SchemeKind, string>> = {
  switch: "light dark",
  system: "light dark",
  light: "light",
  dark: "dark",
};
const COLOR_SCHEME_META = /<meta\s+name="color-scheme"[^>]*>/i;
const VIEWPORT_META = /^([ \t]*)(<meta\s+name="viewport"[^>]*>)/m;
const ACCENTS: readonly (readonly [string, string])[] = [
  ["Ink", "oklch(0.25 0.012 70)"],
  ["Cobalt", "oklch(0.54 0.23 262)"],
  ["Violet", "oklch(0.55 0.24 286)"],
  ["Raspberry", "oklch(0.555 0.225 352)"],
  ["Orange", "oklch(0.55 0.175 38)"],
  ["Green", "oklch(0.52 0.132 152)"],
  ["Teal", "oklch(0.53 0.09 195)"],
];
const RADII = [0, 2, 4, 6, 8, 10, 12];
const CUSTOM = "custom";
const KEEP = "keep";
const SITE = "site";
const SWATCH = "  ";
const RGB_MAX = 255;

export const DEFAULT_LOOK: Look = { choice: preset("harbor"), shell: "sidebar", scheme: "switch" };

export function preset(id: string): ThemeChoice {
  const found = THEME_PRESETS.find((candidate) => candidate.id === id);
  if (found === undefined)
    throw new Error(
      `Unknown theme preset "${id}". Choose one of: ${THEME_PRESETS.map(({ id: name }) => name).join(", ")}.`,
    );
  return found.choice;
}

export function shellKind(value: string): ShellKind {
  const found = shells.find((shell) => shell === value);
  if (found === undefined)
    throw new Error(`Unknown shell "${value}". Choose one of: ${shells.join(", ")}.`);
  return found;
}

export function schemeKind(value: string): SchemeKind {
  const found = schemes.find((scheme) => scheme === value);
  if (found === undefined)
    throw new Error(`Unknown color scheme "${value}". Choose one of: ${schemes.join(", ")}.`);
  return found;
}

export function normalizeAccent(value: string): string {
  let color: Color;
  try {
    color = new Color(value.trim());
  } catch {
    throw new Error(`"${value}" is not a CSS color. Use oklch(L C H) or a hex value.`);
  }
  const [l, c, h] = color.to("oklch").toGamut({ space: "srgb" }).coords;
  return `oklch(${(l ?? 0).toFixed(3)} ${(c ?? 0).toFixed(3)} ${Math.round(h ?? 0)})`;
}

function swatch(value: string): string {
  const [r, g, b] = new Color(value)
    .to("srgb")
    .toGamut()
    .coords.map((channel) => Math.round((channel ?? 0) * RGB_MAX));
  return `\u001B[48;2;${String(r)};${String(g)};${String(b)}m${SWATCH}\u001B[0m`;
}

export function previewLook(look: Look): string {
  const css = updateThemeCss(undefined, look.choice);
  const rows = (["light", "dark"] as const).map((scheme) => {
    const colors = resolveThemeColors(css, scheme);
    const tokens = [
      "chrome",
      "canvas",
      "background",
      "border",
      "text-secondary",
      "text-strong",
      "primary",
      "chart-3",
      "chart-4",
      "chart-5",
    ] as const;
    return `${scheme.padEnd(5)} ${tokens.map((name) => swatch(colors[name])).join("")}`;
  });
  const font = (kind: "sans" | "mono", value: string | ThemeFamily) =>
    typeof value === "string"
      ? (THEME_FONTS[kind].find((candidate) => candidate.id === value)?.name ?? value)
      : value.family;
  return [
    ...rows,
    `type  ${font("sans", look.choice.sans)} + ${font("mono", look.choice.mono)}`,
    `shape ${String(look.choice.radius)}px corners, ${look.choice.surface} surfaces, ${look.choice.sidebar} navigation`,
    `shell ${SHELL_LABELS[look.shell]}`,
    `scheme ${SCHEME_LABELS[look.scheme]}`,
    ...(look.signIn === undefined ? [] : [`sign-in ${look.signIn.label}`]),
    ...(look.choice.source === undefined ? [] : [`source ${look.choice.source}`]),
  ].join("\n");
}

export function contrastLines(issues: readonly ContrastIssue[]): string[] {
  return issues.map(
    (issue) =>
      `Contrast ${issue.scheme}: ${issue.foreground} on ${issue.background} is ${String(issue.ratio)}:1, needs ${String(issue.minimum)}:1. Set ${issue.variable} to ${issue.suggestion}.`,
  );
}

async function pickAccent(prompt: Prompter, current: string): Promise<string> {
  const options = [
    { value: KEEP, label: `Keep ${current}` },
    ...ACCENTS.filter(([, value]) => value !== current).map(([label, value]) => ({
      value,
      label,
    })),
    { value: CUSTOM, label: "Custom color (oklch or hex)" },
  ];
  const picked = await prompt.select("Accent color", options, KEEP);
  if (picked === KEEP) return current;
  if (picked !== CUSTOM) return picked;
  return normalizeAccent(await prompt.text("Accent color (oklch or hex)", current));
}

async function pickFont(
  prompt: Prompter,
  message: string,
  kind: "sans" | "mono",
  current: string | ThemeFamily,
): Promise<string | ThemeFamily> {
  const bundled = THEME_FONTS[kind].map(({ id, name }) => ({ value: id, label: name }));
  if (typeof current === "string") return prompt.select(message, bundled, current);
  const picked = await prompt.select(
    message,
    [{ value: KEEP, label: `Keep ${current.family}` }, ...bundled],
    KEEP,
  );
  return picked === KEEP ? current : picked;
}

async function pickFonts(prompt: Prompter, choice: ThemeChoice): Promise<ThemeChoice> {
  if (!(await prompt.confirm("Change fonts or corner radius?"))) return choice;
  const sans = await pickFont(prompt, "Interface font", "sans", choice.sans);
  const mono = await pickFont(prompt, "Code and ID font", "mono", choice.mono);
  const radius = await prompt.select(
    "Corner radius",
    RADII.map((value) => ({ value: String(value), label: `${String(value)}px` })),
    String(choice.radius),
  );
  return { ...choice, sans, mono, radius: Number(radius) };
}

async function fixContrast(prompt: Prompter, choice: ThemeChoice): Promise<ThemeChoice> {
  const issues = checkThemeCss(updateThemeCss(undefined, choice));
  if (issues.length === 0) return choice;
  prompt.note(contrastLines(issues).join("\n"));
  const accent = issues.find((issue) => issue.variable === "--admigo-accent");
  if (accent === undefined) return choice;
  return (await prompt.confirm(`Use ${accent.suggestion} as the accent so text stays readable?`))
    ? { ...choice, accent: accent.suggestion }
    : choice;
}

export async function interviewLook(
  prompt: Prompter,
  current: {
    readonly choice?: ThemeChoice;
    readonly shell?: ShellKind;
    readonly scheme?: SchemeKind;
  } = {},
  options: {
    readonly askShell?: boolean;
    readonly layouts?: readonly SignInLayout[];
    readonly site?: MatchedSite;
  } = {},
): Promise<Look> {
  const site = options.site;
  const presetId = await prompt.select(
    "Pick a look",
    [
      ...(site === undefined
        ? []
        : [{ value: SITE, label: `Match this project's site — ${site.choice.source ?? ""}` }]),
      ...THEME_PRESETS.map(({ id, name, summary }) => ({
        value: id,
        label: `${name} — ${summary}`,
      })),
    ],
    site === undefined
      ? (THEME_PRESETS.find(
          ({ choice }) => JSON.stringify(choice) === JSON.stringify(current.choice),
        )?.id ?? (current.choice === undefined ? "harbor" : undefined))
      : SITE,
  );
  const matched = presetId === SITE ? site : undefined;
  const base = matched === undefined ? preset(presetId) : matched.choice;
  const accent = await pickAccent(prompt, base.accent);
  const shaped = await pickFonts(prompt, { ...base, accent });
  const choice = await fixContrast(prompt, shaped);
  const shell =
    options.askShell === false
      ? (current.shell ?? DEFAULT_LOOK.shell)
      : shellKind(
          await prompt.select(
            "Navigation layout",
            shells.map((value) => ({ value, label: SHELL_LABELS[value] })),
            current.shell ?? DEFAULT_LOOK.shell,
          ),
        );
  const scheme = schemeKind(
    await prompt.select(
      "Color scheme",
      schemes.map((value) => ({ value, label: SCHEME_LABELS[value] })),
      current.scheme ?? DEFAULT_LOOK.scheme,
    ),
  );
  const layouts = options.layouts ?? signInLayouts();
  const signIn =
    layouts.length === 0
      ? undefined
      : signInLayout(
          await prompt.select(
            "Sign-in screen",
            layouts.map(({ id, label, summary }) => ({
              value: id,
              label: `${label} — ${summary}`,
            })),
            layouts[0]?.id,
          ),
          layouts,
        );
  const look = {
    choice,
    shell,
    scheme,
    ...(signIn && { signIn }),
    ...(matched && { site: { brand: matched.brand, files: matched.files } }),
  };
  prompt.note(previewLook(look));
  return look;
}

export async function themeText(
  existing: string | undefined,
  choice: ThemeChoice,
  options: Options = {},
): Promise<{ readonly text: string; readonly issues: readonly ContrastIssue[] }> {
  const text = await format(updateThemeCss(existing, choice), {
    ...options,
    filepath: "theme.css",
  });
  return { text, issues: checkThemeCss(text) };
}

export function updatedTheme(look: Look, existing?: string): string {
  return updateThemeCss(existing, look.choice);
}

export function readChoice(css: string): ThemeChoice | undefined {
  return readThemeChoice(css);
}

export function checkTheme(css: string): readonly ContrastIssue[] {
  return checkThemeCss(css);
}

export function withSignIn(main: string, signIn: SignInLayout | undefined): string {
  if (signIn === undefined) return main;
  const module = `./${signIn.file.replace(/^src\/app\//, "").replace(/\.tsx?$/, "")}`;
  return main
    .replace(
      'import { Layout } from "./layout";',
      `import { Layout } from "./layout";\nimport { SignIn } from "${module}";`,
    )
    .replace("layout={Layout}", "layout={Layout}\n      signIn={SignIn}");
}

export function withColorScheme(html: string, scheme: SchemeKind): string {
  const meta = `<meta name="color-scheme" content="${SCHEME_CONTENT[scheme]}" />`;
  if (COLOR_SCHEME_META.test(html)) return html.replace(COLOR_SCHEME_META, meta);
  return html.replace(
    VIEWPORT_META,
    (_line, indent: string, viewport: string) => `${indent}${viewport}\n${indent}${meta}`,
  );
}

export async function layoutText(
  shell: ShellKind,
  scheme: SchemeKind = DEFAULT_LOOK.scheme,
): Promise<string> {
  const text = await readTemplate(`src/app/layouts/${shell}.tsx`);
  return scheme === "switch" ? text : text.replace("<Header />", "<Header themeSwitch={false} />");
}

export function lookOptions(): {
  readonly presets: readonly {
    readonly id: string;
    readonly name: string;
    readonly summary: string;
  }[];
  readonly shells: readonly { readonly id: ShellKind; readonly label: string }[];
  readonly schemes: readonly { readonly id: SchemeKind; readonly label: string }[];
} {
  return {
    presets: THEME_PRESETS.map(({ id, name, summary }) => ({ id, name, summary })),
    shells: shells.map((id) => ({ id, label: SHELL_LABELS[id] })),
    schemes: schemes.map((id) => ({ id, label: SCHEME_LABELS[id] })),
  };
}
