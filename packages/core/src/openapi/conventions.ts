import type { ErrorFormat, FormEncoding } from "./mapping-types.js";

export const DEFAULT_ENVELOPE_KEY = "data";

export const AGGREGATE_PROFILE = {
  segment: "aggregate",
  metricParam: "metric",
  groupByParam: "groupBy",
  separator: ":",
} as const;

export const DEFAULT_FORM_ENCODING: FormEncoding = {
  trueValue: "true",
  falseValue: "false",
  nullValue: "null",
  nestedKey: "{parent}.{key}",
};

export const DEFAULT_ERROR_FORMAT: ErrorFormat = {
  errorsKey: "errors",
  messageKeys: ["message", "title"],
  codePaths: [["code"], ["error", "code"], ["error"]],
  validationMessageKeys: ["message"],
  formMessageKeys: ["detail", "title"],
  formErrorKeys: [],
  entryFieldKeys: ["field"],
  entryPointerPaths: [["pointer"]],
  entryMessageKeys: ["detail", "message", "title"],
  entryFormMessageKeys: ["detail", "title"],
  pointerPrefixes: [],
  statusKinds: {},
};
