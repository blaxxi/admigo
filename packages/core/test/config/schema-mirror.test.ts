import { fileURLToPath } from "node:url";
import type ts from "typescript";
import { describe, expect, it } from "vitest";
import { compile, flaggedTexts } from "./snippets.js";

const SNIPPET_DIR = fileURLToPath(new URL(".", import.meta.url));
const COMPILE_TIMEOUT_MS = 60_000;
const HEADER = [
  'import { z } from "zod";',
  'import type { ShapeOf } from "../../src/internal/mirror.js";',
  "interface Pair { readonly name: string; readonly note?: string }",
  "",
].join("\n");

const CASES: readonly (readonly [string, string, readonly string[]])[] = [
  ["same", "name: z.string(), note: z.string().optional()", []],
  ["extra_key", "name: z.string(), note: z.string().optional(), extra: z.string()", ["extra"]],
  ["missing_key", "name: z.string()", ["satisfies"]],
  ["wrong_value", "name: z.number(), note: z.string().optional()", ["name"]],
  ["optional_for_required", "name: z.string().optional(), note: z.string()", ["name"]],
];

function snippetPath(name: string): string {
  return `${SNIPPET_DIR}mirror-${name}.ts`;
}

describe("schema mirror", () => {
  const snippets = new Map(
    CASES.map(
      ([name, shape]) =>
        [
          snippetPath(name),
          `${HEADER}export const schema = z.strictObject({ ${shape} } satisfies ShapeOf<Pair>);\n`,
        ] as const,
    ),
  );
  let program: ts.Program | undefined;

  function programOf(): ts.Program {
    program ??= compile(snippets);
    return program;
  }

  it.each(CASES)(
    "should_flag_exactly_the_mismatch_when_the_schema_shape_is_%s",
    (name, _shape, flagged) => {
      expect(flaggedTexts(programOf(), snippetPath(name))).toEqual(flagged);
    },
    COMPILE_TIMEOUT_MS,
  );
});
