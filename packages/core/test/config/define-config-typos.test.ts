import { fileURLToPath } from "node:url";
import type ts from "typescript";
import { describe, expect, it } from "vitest";
import { compile, flaggedTexts } from "./snippets.js";

const SNIPPET_DIR = fileURLToPath(new URL(".", import.meta.url));
const COMPILE_TIMEOUT_MS = 60_000;
const HEADER = 'import { defineConfig } from "../../src/index.js";\n';
const CRUD = "{ list: true, get: true, create: true, update: true, delete: true }";
const MANUAL = `{ label: "R", path: "/r", idField: "id", fields: [], operations: ${CRUD} }`;

const TYPOS: readonly (readonly [string, string, string])[] = [
  ["top_level", `{ exclude: ["orders"], exlude: ["users"] }`, "exlude"],
  ["data_source", `{ dataSource: { baseUrl: "https://api.test", mapin: "x" } }`, "mapin"],
  ["resource_override", `{ resources: { products: { label: "x", lable: "y" } } }`, "lable"],
  ["manual_resource", `{ resources: { reports: { ...${MANUAL}, lable: "y" } } }`, "lable"],
  ["operation_override", `{ operations: { "x.y": { hidden: true, hiden: true } } }`, "hiden"],
  [
    "field_override",
    `{ resources: { products: { fields: { price: { tpye: "money" } } } } }`,
    "tpye",
  ],
  ["validation", `{ resources: { products: { validation: { mod: "client" } } } }`, "mod"],
];

const VALID: readonly (readonly [string, string])[] = [
  ["empty", "{}"],
  [
    "full",
    `{ dataSource: { baseUrl: "https://api.test" }, resources: { reports: ${MANUAL}, products: { label: "C", fields: { email: { check: { operationId: "x", idParam: "except" } } } } }, exclude: ["orders"], operations: { me: { hidden: true } } }`,
  ],
];

function snippetPath(name: string): string {
  return `${SNIPPET_DIR}snippet-${name}.ts`;
}

describe("defineConfig key checks", () => {
  const snippets = new Map<string, string>([
    ...TYPOS.map(
      ([name, body]) => [snippetPath(name), `${HEADER}defineConfig(${body});\n`] as const,
    ),
    ...VALID.map(
      ([name, body]) => [snippetPath(name), `${HEADER}defineConfig(${body});\n`] as const,
    ),
  ]);
  let program: ts.Program | undefined;

  function programOf(): ts.Program {
    program ??= compile(snippets);
    return program;
  }

  it.each(TYPOS)(
    "should_flag_misspelled_key_when_defining_config_with_%s_typo",
    (name, _body, typo) => {
      expect(flaggedTexts(programOf(), snippetPath(name))).toEqual([typo]);
    },
    COMPILE_TIMEOUT_MS,
  );

  it.each(VALID)(
    "should_compile_when_defining_%s_config",
    (name) => {
      expect(flaggedTexts(programOf(), snippetPath(name))).toEqual([]);
    },
    COMPILE_TIMEOUT_MS,
  );
});
