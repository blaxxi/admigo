import { isPlainObject } from "es-toolkit/predicate";
import { getProperty } from "dot-prop";
import { lowerCase, upperFirst } from "es-toolkit/string";
import type { FieldDef } from "../model/index.js";
import { readField } from "../internal/field-path.js";

export type TemplateStyle =
  | "label"
  | "date"
  | "time"
  | "relative"
  | "number"
  | "money"
  | "percent"
  | "duration"
  | "language"
  | "country";

export interface TemplateValue {
  readonly path: string;
  readonly value: unknown;
  readonly style: TemplateStyle | undefined;
  readonly field: FieldDef | undefined;
  readonly values: Readonly<Record<string, unknown>>;
  readonly seconds?: boolean;
}

export interface TemplateOptions {
  readonly fields?: readonly FieldDef[];
  readonly format?: (value: TemplateValue) => string | undefined;
  readonly partial?: boolean;
  readonly blank?: boolean;
  readonly encode?: (text: string) => string;
}

interface Choice {
  readonly paths: readonly string[];
  readonly filters: readonly string[];
}

type TemplateNode =
  | { readonly text: string }
  | { readonly choices: readonly Choice[] }
  | { readonly group: readonly TemplateNode[] };

type Values = Readonly<Record<string, unknown>>;

const OPEN = "{";
const CLOSE = "}";
const GROUP = "?";
const FALLBACK = "??";
const FILTER = "|";
const NONZERO = "nonzero";
const KEYS = "keys";
const SECONDS = "seconds";
const RANGE = "..";
const COUNT = "#";
const EACH = "[]";
const RANGE_DASH = "–";
const LIST_SEPARATOR = ", ";
const ENTRY_SEPARATOR = " · ";
const STYLES: readonly TemplateStyle[] = [
  "label",
  "date",
  "time",
  "relative",
  "number",
  "money",
  "percent",
  "duration",
  "language",
  "country",
];
const FALLBACK_LOCALE = "en";
const DISPLAY_TYPES = { language: "language", country: "region" } as const;
const QUOTED = /^"(.*)"$/s;
const CLOCK = /^((\d{1,2}:\d{2})(?::\d{2})?)(?:\.\d+)?$/;

function displayName(code: string, style: keyof typeof DISPLAY_TYPES): string {
  try {
    return (
      new Intl.DisplayNames([FALLBACK_LOCALE], { type: DISPLAY_TYPES[style], fallback: "none" }).of(
        code,
      ) ?? code
    );
  } catch {
    return code;
  }
}

function isStyle(filter: string): filter is TemplateStyle {
  return STYLES.some((style) => style === filter);
}

const TEXT_FILTERS: Readonly<Record<string, (text: string) => string>> = {
  humanize: (text) => upperFirst(lowerCase(text)),
  upper: (text) => text.toLocaleUpperCase(),
  lower: (text) => text.toLocaleLowerCase(),
  code: (text) => text,
  raw: (text) => text,
  [NONZERO]: (text) => text,
  [KEYS]: (text) => text,
  [SECONDS]: (text) => text,
};

function closing(template: string, open: number): number {
  let depth = 0;
  for (let index = open; index < template.length; index++) {
    if (template[index] === OPEN) depth++;
    if (template[index] === CLOSE && --depth === 0) return index;
  }
  return -1;
}

function choice(text: string): Choice {
  const [expression = "", ...filters] = text.split(FILTER).map((part) => part.trim());
  return { paths: expression.split(RANGE).map((path) => path.trim()), filters };
}

function parse(template: string): readonly TemplateNode[] {
  const nodes: TemplateNode[] = [];
  let rest = template;
  while (rest !== "") {
    const open = rest.indexOf(OPEN);
    const close = open < 0 ? -1 : closing(rest, open);
    if (close < 0) {
      nodes.push({ text: rest });
      break;
    }
    if (open > 0) nodes.push({ text: rest.slice(0, open) });
    const body = rest.slice(open + 1, close);
    nodes.push(
      body.startsWith(GROUP) && !body.startsWith(FALLBACK)
        ? { group: parse(body.slice(GROUP.length)) }
        : { choices: body.split(FALLBACK).map(choice) },
    );
    rest = rest.slice(close + 1);
  }
  return nodes;
}

const parsed = new Map<string, readonly TemplateNode[]>();

function nodesOf(template: string): readonly TemplateNode[] {
  const known = parsed.get(template);
  if (known !== undefined) return known;
  const nodes = parse(template);
  parsed.set(template, nodes);
  return nodes;
}

function fieldAt(fields: readonly FieldDef[] | undefined, path: string): FieldDef | undefined {
  let found: FieldDef | undefined;
  let scope = fields;
  for (const segment of path.split(".")) {
    const name = segment.endsWith(EACH) ? segment.slice(0, -EACH.length) : segment;
    found = scope?.find((field) => field.name === name);
    if (found === undefined) return undefined;
    scope = found.fields ?? found.items?.fields;
  }
  return found;
}

function read(values: Values, path: string): unknown {
  const quoted = QUOTED.exec(path);
  if (quoted !== null) return quoted[1];
  if (path.startsWith(COUNT)) {
    const items = read(values, path.slice(COUNT.length));
    return Array.isArray(items) ? items.length : undefined;
  }
  if (Object.hasOwn(values, path)) return values[path];
  if (path.includes(EACH)) return readField({ ...values }, path).values;
  return getProperty(values, path);
}

function filled(value: unknown): value is string | number | boolean {
  return (
    (typeof value === "string" && value !== "") ||
    (typeof value === "number" && !Number.isNaN(value)) ||
    typeof value === "boolean"
  );
}

function kept(value: unknown, filters: readonly string[]): value is string | number | boolean {
  return (
    filled(value) &&
    !(filters.includes(NONZERO) && typeof value !== "boolean" && Number(value) === 0)
  );
}

function fallbackText(
  value: string | number | boolean,
  style: TemplateStyle | undefined,
  field: FieldDef | undefined,
  seconds: boolean,
): string {
  if (style === "language" || style === "country") return displayName(String(value), style);
  if (style === "time") return CLOCK.exec(String(value))?.[seconds ? 1 : 2] ?? String(value);
  if (style !== "label") return String(value);
  const declared = field?.enumLabels?.[String(value)];
  if (declared !== undefined) return declared;
  return typeof value === "string" ? upperFirst(lowerCase(value)) : String(value);
}

interface Source {
  readonly path: string;
  readonly field: FieldDef | undefined;
}

interface Context {
  readonly values: Values;
  readonly options: TemplateOptions;
}

function scalarText(
  value: string | number | boolean,
  source: Source,
  filters: readonly string[],
  context: Context,
): string | undefined {
  const seconds = filters.includes(SECONDS);
  const styled = (style: TemplateStyle | undefined): string =>
    context.options.format?.({
      ...source,
      value,
      style,
      values: context.values,
      ...(seconds ? { seconds } : {}),
    }) ?? fallbackText(value, style, source.field, seconds);
  if (filters.length === 0) return styled(undefined);
  let text: string | undefined;
  for (const filter of filters) {
    if (isStyle(filter)) text = styled(filter);
    else text = TEXT_FILTERS[filter]?.(text ?? String(value)) ?? text;
  }
  return text ?? String(value);
}

function entriesText(
  value: Readonly<Record<string, unknown>>,
  source: Source,
  filters: readonly string[],
  context: Context,
): string | undefined {
  const label = filters.includes("label")
    ? context.options.format?.({ ...source, value, style: "label", values: context.values })
    : undefined;
  if (label !== undefined) return label;
  const texts = Object.entries(value).flatMap(([key, item]) => {
    if (!kept(item, filters)) return [];
    const text = scalarText(item, source, filters, context);
    return text === undefined || text === "" ? [] : [`${key} ${text}`];
  });
  return texts.length === 0 ? undefined : texts.join(ENTRY_SEPARATOR);
}

function valueText(path: string, filters: readonly string[], context: Context): string | undefined {
  const value = read(context.values, path);
  const field =
    path.startsWith(COUNT) || QUOTED.test(path) ? undefined : fieldAt(context.options.fields, path);
  if (isPlainObject(value) && filters.includes(KEYS)) {
    const names = Object.keys(value);
    return names.length === 0 ? undefined : names.join(LIST_SEPARATOR);
  }
  if (isPlainObject(value)) return entriesText(value, { path, field }, filters, context);
  const source = { path, field: field?.items ?? field };
  const items = Array.isArray(value) ? value : [value];
  const texts = items.flatMap((item: unknown) => {
    if (!kept(item, filters)) return [];
    const text = scalarText(item, source, filters, context);
    return text === undefined || text === "" ? [] : [text];
  });
  return texts.length === 0 ? undefined : texts.join(LIST_SEPARATOR);
}

function choiceText({ paths, filters }: Choice, context: Context): string | undefined {
  const [low, high] = paths.map((path) => valueText(path, filters, context));
  if (paths.length < 2) return low;
  if (low === undefined || high === undefined || low === high) return low ?? high;
  return `${low}${RANGE_DASH}${high}`;
}

export interface TemplatePart {
  readonly text: string;
  readonly filters?: readonly string[];
  readonly value?: unknown;
}

type Parts = readonly TemplatePart[];

function textOf(parts: Parts): string {
  return parts.map((part) => part.text).join("");
}

function nodeParts(node: TemplateNode, context: Context): Parts | undefined {
  if ("text" in node) return [{ text: node.text }];
  if ("group" in node) return strict(node.group, context) ?? [];
  for (const option of node.choices) {
    const filled = choiceText(option, context);
    const encode = context.options.encode;
    const text = filled === undefined || encode === undefined ? filled : encode(filled);
    if (text === undefined) continue;
    if (option.filters.length === 0) return [{ text }];
    const [path] = option.paths;
    return [
      option.paths.length === 1 && path !== undefined
        ? { text, filters: option.filters, value: read(context.values, path) }
        : { text, filters: option.filters },
    ];
  }
  return undefined;
}

function strict(
  nodes: readonly TemplateNode[],
  context: Context,
  blank = false,
): Parts | undefined {
  const parts: TemplatePart[] = [];
  for (const node of nodes) {
    const part = nodeParts(node, context);
    if (part !== undefined) parts.push(...part);
    else if (!blank) return undefined;
  }
  return parts;
}

function partial(nodes: readonly TemplateNode[], context: Context): Parts | undefined {
  const literals: string[] = [""];
  const units: (Parts | undefined)[] = [];
  for (const node of nodes) {
    if ("text" in node) literals[literals.length - 1] += node.text;
    else {
      const parts = nodeParts(node, context);
      units.push(parts === undefined || textOf(parts) === "" ? undefined : parts);
      literals.push("");
    }
  }
  const present = units.flatMap((parts, index) => (parts === undefined ? [] : [{ index, parts }]));
  const first = present[0];
  const last = present.at(-1);
  if (first === undefined || last === undefined)
    return units.length === 0 ? [{ text: literals[0] ?? "" }] : undefined;
  const literal = (text: string | undefined): Parts =>
    text === undefined || text === "" ? [] : [{ text }];
  return [
    ...literal(first.index === 0 ? literals[0] : undefined),
    ...present.flatMap((unit, at) => [
      ...unit.parts,
      ...literal(at === present.length - 1 ? undefined : literals[unit.index + 1]),
    ]),
    ...literal(last.index === units.length - 1 ? literals[units.length] : undefined),
  ];
}

export function fillTemplateParts(
  template: string,
  values: Values,
  options: TemplateOptions = {},
): readonly TemplatePart[] | undefined {
  const context = { values, options };
  const nodes = nodesOf(template);
  return options.partial === true ? partial(nodes, context) : strict(nodes, context, options.blank);
}

export function fillTemplate(
  template: string,
  values: Values,
  options: TemplateOptions = {},
): string | undefined {
  const parts = fillTemplateParts(template, values, options);
  return parts === undefined ? undefined : textOf(parts);
}

function nodePaths(node: TemplateNode): readonly string[] {
  if ("text" in node) return [];
  if ("group" in node) return node.group.flatMap(nodePaths);
  return node.choices.flatMap((option) =>
    option.paths.flatMap((path) =>
      QUOTED.test(path) ? [] : [path.startsWith(COUNT) ? path.slice(COUNT.length) : path],
    ),
  );
}

export function templatePaths(template: string): readonly string[] {
  return nodesOf(template).flatMap(nodePaths);
}

function nodeFilters(node: TemplateNode): readonly string[] {
  if ("text" in node) return [];
  if ("group" in node) return node.group.flatMap(nodeFilters);
  return node.choices.flatMap((option) => option.filters);
}

export function unknownFilters(template: string): readonly string[] {
  return nodesOf(template)
    .flatMap(nodeFilters)
    .filter((filter) => !isStyle(filter) && !Object.hasOwn(TEXT_FILTERS, filter));
}
