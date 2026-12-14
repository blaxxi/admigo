import { isPlainObject } from "es-toolkit/predicate";
import { AdminError } from "../errors.js";
import { toIsoString } from "../internal/iso-date.js";
import type { OperationDef, OperationParam, ParamStyle } from "../model/index.js";
import { arrayParamPairs } from "./array-params.js";
import type { ArrayParams } from "./array-params.js";

type DelimitedStyle = Exclude<ParamStyle, "deepObject">;

const DEFAULT_STYLE: ParamStyle = "form";
const DELIMITERS: Record<DelimitedStyle, string> = {
  form: ",",
  spaceDelimited: "%20",
  pipeDelimited: "|",
};

function isScalar(value: unknown): value is string | number | boolean | bigint {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  );
}

export function isAbsentQueryValue(value: unknown): boolean {
  return value === undefined || value === null || (Array.isArray(value) && value.length === 0);
}

function objectError(name: string): AdminError {
  return new AdminError("server", `Query parameter ${name} must not be an object`);
}

function scalarText(name: string, value: unknown): string {
  if (value instanceof Date) return toIsoString(value, `Query parameter ${name}`);
  if (!isScalar(value)) throw objectError(name);
  return String(value);
}

function itemText(name: string, item: unknown): string {
  return encodeURIComponent(itemValue(name, item));
}

function pair(name: string, encodedValue: string): string {
  return `${encodeURIComponent(name)}=${encodedValue}`;
}

function scalarPair(name: string, value: unknown): string {
  return pair(name, encodeURIComponent(scalarText(name, value)));
}

function arrayPairs(
  name: string,
  items: unknown[],
  style: DelimitedStyle,
  explode: boolean,
): string[] {
  const texts = items.map((item) => itemText(name, item));
  if (style === "form" && explode) return texts.map((text) => pair(name, text));
  return [pair(name, texts.join(DELIMITERS[style]))];
}

function deepObjectPairs(name: string, value: Record<string, unknown>): string[] {
  return Object.entries(value)
    .filter(([, entry]) => entry !== undefined && entry !== null)
    .map(([key, entry]) => pair(`${name}[${key}]`, encodeURIComponent(scalarText(name, entry))));
}

function itemValue(name: string, item: unknown): string {
  if (item === null || item === undefined) {
    throw new AdminError("server", `Query parameter ${name} must not contain null or undefined`);
  }
  return scalarText(name, item);
}

function mappedPairs(name: string, items: unknown[], arrays: ArrayParams): string[] {
  const texts = items.map((item) => itemValue(name, item));
  return arrayParamPairs(name, texts, arrays).map(([key, text]) =>
    pair(key, encodeURIComponent(text)),
  );
}

function declaresStyle(param: OperationParam | undefined): boolean {
  return param?.style !== undefined || param?.explode !== undefined;
}

function pairsFor(
  name: string,
  value: unknown,
  param: OperationParam | undefined,
  arrays: ArrayParams | undefined,
): string[] {
  if (Array.isArray(value) && arrays?.arrayParams !== undefined && !declaresStyle(param))
    return mappedPairs(name, value, arrays);
  const style = param?.style ?? DEFAULT_STYLE;
  if (style === "deepObject") {
    return isPlainObject(value) ? deepObjectPairs(name, value) : [scalarPair(name, value)];
  }
  if (Array.isArray(value)) return arrayPairs(name, value, style, param?.explode ?? true);
  return [scalarPair(name, value)];
}

function queryParam(op: OperationDef, name: string): OperationParam | undefined {
  return op.params.find((p) => p.in === "query" && p.name === name);
}

export function serializeQuery(
  op: OperationDef,
  values: Record<string, unknown>,
  arrays?: ArrayParams,
): string {
  return Object.entries(values)
    .filter(([, value]) => !isAbsentQueryValue(value))
    .flatMap(([name, value]) => pairsFor(name, value, queryParam(op, name), arrays))
    .join("&");
}
