import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseModule } from "magicast";
import { glob } from "tinyglobby";
import { isNode, keyOf, stringOf, walk } from "../internal/ast.js";
import { optionalText } from "../internal/files.js";

const SOURCES = ["src/**/*.{ts,tsx,mts,js,jsx,mjs,css}"];
const IGNORED = [
  "src/admin.generated.ts",
  "src/shared/api/**",
  "src/**/*.{test,spec}.*",
  "**/node_modules/**",
];
const THEME_FILE = "src/app/theme.css";
const WIRING = new Set(["installation", "restOptions"]);
const PAGE_FILE = "index.html";
const COLOR_SCHEME_META = /<meta\s[^>]*name=["']?color-scheme["']?[^>]*>/i;
const HEAD_END = /<\/head>/i;
const NATIVE_INPUTS: Readonly<Record<string, string>> = {
  date: "a date field so Admigo renders its date picker",
  "datetime-local": "a datetime field so Admigo renders its date and time picker",
  time: "a datetime field so Admigo renders its date and time picker",
  month: "a date field so Admigo renders its date picker",
  week: "a date field so Admigo renders its date picker",
  color: "a field with the color format so Admigo renders its swatch picker",
  details: "Disclosure from @admigo/ui for a section people show and hide",
};
const SPELLINGS: readonly (readonly [RegExp, string])[] = [
  [/^colour/, "color"],
  [/^behaviour/, "behavior"],
  [/^favourite/, "favorite"],
  [/^honour/, "honor"],
  [/^organis(?=e|ation|ing)/, "organiz"],
  [/^recognis(?=e|ing)/, "recogniz"],
  [/^analys(?=e$|ed$|es$|ing$)/, "analyz"],
  [/^centre(?=s?$|d$)/, "center"],
  [/^catalogue(?=s?$|d$)/, "catalog"],
  [/^licence(?=s?$)/, "license"],
  [/^programme(?=s?$)/, "program"],
  [/^grey(?=s?$|ed$|ish$)/, "gray"],
  [/^(cancel|label|model|travel)l(?=ed$|ing$)/, "$1"],
];
const HEX = /(?<![\w&#-])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi;
const DECLARATION = /(?<![\w-])(-{0,2}[a-z][\w-]*)\s*:\s*([^;{}]*)(?=[;}])/gi;

interface Source {
  readonly file: string;
  readonly text: string;
}

interface Finding {
  readonly file: string;
  readonly line: number;
  readonly message: string;
}

interface Located {
  readonly line: number;
  readonly value: string;
}

interface Scan {
  readonly copy: Located[];
  readonly literals: Located[];
  readonly inputs: (Located & { readonly kind: string })[];
  readonly icons: (readonly {
    readonly key: string;
    readonly icon: string;
    readonly line: number;
  }[])[];
}

function lineOf(node: Readonly<Record<string, unknown>>): number {
  const location = node.loc;
  if (typeof location !== "object" || location === null || !("start" in location)) return 1;
  const start = location.start;
  return typeof start === "object" &&
    start !== null &&
    "line" in start &&
    typeof start.line === "number"
    ? start.line
    : 1;
}

function attributeText(node: unknown): string | undefined {
  return isNode(node) && node.type === "JSXExpressionContainer"
    ? attributeText(node.expression)
    : stringOf(node);
}

function elementOf(node: unknown, text: string): string | undefined {
  if (!isNode(node) || node.type !== "JSXElement") return undefined;
  const { start, end } = node;
  if (typeof start !== "number" || typeof end !== "number") return undefined;
  return text.slice(start, end).replaceAll(/\s+/g, " ");
}

function isCopy(text: string): boolean {
  return /\s/.test(text.trim()) || /^[A-Z]/.test(text);
}

function scanModule(text: string): Scan {
  const scan: Scan = { copy: [], literals: [], inputs: [], icons: [] };
  const paths = new Set<unknown>();
  const keys = new Set<unknown>();
  const classNames = new Set<unknown>();
  const wiring = new Set<unknown>();
  walk(parseModule(text).$ast, (node) => {
    if (
      node.type === "VariableDeclarator" &&
      isNode(node.id) &&
      typeof node.id.name === "string" &&
      WIRING.has(node.id.name)
    )
      walk(node.init, (inner) => wiring.add(inner));
    if (
      (node.type === "ImportDeclaration" ||
        node.type === "ExportAllDeclaration" ||
        node.type === "ExportNamedDeclaration") &&
      isNode(node.source)
    )
      paths.add(node.source);
    if (node.type === "ObjectProperty") {
      keys.add(node.key);
      if (
        keyOf(node.key) === "icons" &&
        isNode(node.value) &&
        node.value.type === "ObjectExpression"
      )
        scan.icons.push(
          (Array.isArray(node.value.properties) ? node.value.properties : []).flatMap(
            (property: unknown) => {
              if (!isNode(property) || property.type !== "ObjectProperty") return [];
              const key = keyOf(property.key);
              const icon = attributeText(property.value) ?? elementOf(property.value, text);
              return key === undefined || icon === undefined
                ? []
                : [{ key, icon, line: lineOf(property) }];
            },
          ),
        );
    }
    if (node.type === "JSXOpeningElement" && isNode(node.name) && node.name.name === "details")
      scan.inputs.push({ line: lineOf(node), value: "<details>", kind: "details" });
    if (node.type === "JSXOpeningElement" && isNode(node.name) && node.name.name === "input")
      for (const attribute of Array.isArray(node.attributes) ? node.attributes : []) {
        if (!isNode(attribute) || attribute.type !== "JSXAttribute") continue;
        if (!isNode(attribute.name) || attribute.name.name !== "type") continue;
        const kind = attributeText(attribute.value);
        if (kind !== undefined && kind in NATIVE_INPUTS)
          scan.inputs.push({ line: lineOf(node), value: `<input type="${kind}">`, kind });
      }
    if (node.type === "JSXAttribute" && isNode(node.name) && node.name.name === "className")
      classNames.add(node.value);
    if (node.type === "StringLiteral" && typeof node.value === "string" && !paths.has(node)) {
      scan.literals.push({ line: lineOf(node), value: node.value });
      if (!keys.has(node) && !classNames.has(node) && !wiring.has(node) && isCopy(node.value))
        scan.copy.push({ line: lineOf(node), value: node.value });
    }
    if (
      node.type === "TemplateElement" &&
      isNode(node.value) &&
      typeof node.value.cooked === "string"
    ) {
      scan.literals.push({ line: lineOf(node), value: node.value.cooked });
      if (isCopy(node.value.cooked))
        scan.copy.push({ line: lineOf(node), value: node.value.cooked });
    }
    if (node.type === "JSXText" && typeof node.value === "string")
      scan.copy.push({ line: lineOf(node), value: node.value });
  });
  return scan;
}

function american(word: string): string | undefined {
  const lower = word.toLowerCase();
  for (const [pattern, replacement] of SPELLINGS) {
    if (!pattern.test(lower)) continue;
    const fixed = lower.replace(pattern, replacement);
    return /^[A-Z]/.test(word) ? `${fixed.charAt(0).toUpperCase()}${fixed.slice(1)}` : fixed;
  }
  return undefined;
}

function spellingFindings(file: string, copy: readonly Located[]): Finding[] {
  return copy.flatMap(({ line, value }) =>
    (value.match(/[A-Za-z]+/g) ?? []).flatMap((word) => {
      const fixed = american(word);
      return fixed === undefined
        ? []
        : [
            {
              file,
              line,
              message: `"${word}" is British English; use American English "${fixed}"`,
            },
          ];
    }),
  );
}

function hexesIn(text: string, strict: boolean): string[] {
  return [...text.matchAll(HEX)]
    .filter((match) => {
      const digits = match[0].slice(1);
      if (digits.length > 4 || /[a-f]/i.test(digits)) return true;
      return !strict || text.charAt((match.index ?? 1) - 1) === "[";
    })
    .map((match) => match[0]);
}

function hexMessage(hex: string): string {
  return `raw color ${hex}; use a theme token such as var(--admigo-accent) or define a custom property in ${THEME_FILE}`;
}

function cssFindings(file: string, text: string): Finding[] {
  return [...text.matchAll(DECLARATION)].flatMap((match) => {
    const [, property = "", value = ""] = match;
    if (property.startsWith("--")) return [];
    const line = text.slice(0, match.index).split("\n").length;
    return hexesIn(value, false).map((hex) => ({ file, line, message: hexMessage(hex) }));
  });
}

function iconFindings(file: string, groups: Scan["icons"]): Finding[] {
  return groups.flatMap((entries) => {
    const byIcon = Map.groupBy(entries, (entry) => entry.icon);
    return [...byIcon]
      .filter(([, items]) => items.length > 1)
      .map(([icon, items]) => ({
        file,
        line: items[0]?.line ?? 1,
        message: `icon "${icon}" is set for ${items.map((item) => item.key).join(", ")}; give every navigation item a distinct icon`,
      }));
  });
}

async function sources(directory: string): Promise<Source[]> {
  const files = await glob(SOURCES, { cwd: directory, ignore: IGNORED });
  return Promise.all(
    files
      .sort()
      .map(async (file) => ({ file, text: await readFile(join(directory, file), "utf8") })),
  );
}

function section(title: string, clean: string, findings: readonly Finding[]): string[] {
  return findings.length === 0
    ? [`${title}: ${clean}`]
    : findings.map((finding) => `${title}: ${finding.file}:${finding.line}: ${finding.message}`);
}

function pageFindings(page: string): Finding[] {
  if (COLOR_SCHEME_META.test(page)) return [];
  const end = HEAD_END.exec(page)?.index ?? page.length;
  return [
    {
      file: PAGE_FILE,
      line: page.slice(0, end).split("\n").length,
      message:
        'no <meta name="color-scheme">; add it with the admin\'s scheme ("light dark", "light" or "dark") so a dark system does not flash a white page before the app loads',
    },
  ];
}

async function pageReport(directory: string): Promise<string[]> {
  const page = await optionalText(join(directory, PAGE_FILE));
  if (page === undefined) return [];
  return section("Page", `${PAGE_FILE} names its color scheme`, pageFindings(page));
}

export async function customizationReport(directory: string): Promise<string[]> {
  const spelling: Finding[] = [];
  const inputs: Finding[] = [];
  const colors: Finding[] = [];
  const icons: Finding[] = [];
  const unreadable: string[] = [];
  for (const { file, text } of await sources(directory)) {
    if (file.endsWith(".css")) {
      if (file !== THEME_FILE) colors.push(...cssFindings(file, text));
      continue;
    }
    let scan: Scan;
    try {
      scan = scanModule(text);
    } catch {
      unreadable.push(`Customization: ${file} could not be parsed and was not checked`);
      continue;
    }
    spelling.push(...spellingFindings(file, scan.copy));
    inputs.push(
      ...scan.inputs.map(({ line, value, kind }) => ({
        file,
        line,
        message: `native ${value} ignores the theme; use ${NATIVE_INPUTS[kind] ?? "an Admigo field"}`,
      })),
    );
    colors.push(
      ...scan.literals.flatMap(({ line, value }) =>
        hexesIn(value, true).map((hex) => ({ file, line, message: hexMessage(hex) })),
      ),
    );
    icons.push(...iconFindings(file, scan.icons));
  }
  return [
    ...section("Spelling", "no British spellings in labels and copy", spelling),
    ...section("Inputs", "no native date, color or disclosure elements in custom code", inputs),
    ...section("Colors", "no raw hex colors outside theme tokens", colors),
    ...section("Navigation icons", "icon overrides are distinct", icons),
    ...(await pageReport(directory)),
    ...unreadable,
  ];
}
