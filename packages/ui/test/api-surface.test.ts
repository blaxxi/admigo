import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { PUBLIC_API } from "./public-api";

interface EntryNames {
  readonly values: string[];
  readonly types: string[];
}

const ENTRY_SOURCE = "src/index.ts";
const ENTRY_URL = new URL(`../${ENTRY_SOURCE}`, import.meta.url);
const EXPECTED: EntryNames = { values: [...PUBLIC_API.values], types: [...PUBLIC_API.types] };
const EXPECTED_EXPORTS = {
  ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
  "./theme": { types: "./dist/theme.d.ts", default: "./dist/theme.js" },
  "./catalog": { types: "./dist/catalog.d.ts", default: "./dist/catalog.js" },
  "./styles.css": "./dist/styles.css",
  "./styles.scoped.css": "./dist/styles-scoped.css",
  "./theme.css": "./dist/theme.css",
  "./fonts/*.css": "./dist/fonts/*.css",
};

function entryStatements(): readonly ts.Statement[] {
  const source = ts.createSourceFile(
    ENTRY_URL.pathname,
    readFileSync(ENTRY_URL, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  return source.statements;
}

function isNamedReexport(
  statement: ts.Statement,
): statement is ts.ExportDeclaration & { readonly exportClause: ts.NamedExports } {
  return (
    ts.isExportDeclaration(statement) &&
    statement.moduleSpecifier !== undefined &&
    statement.exportClause !== undefined &&
    ts.isNamedExports(statement.exportClause)
  );
}

function entryNames(): EntryNames {
  const values: string[] = [];
  const types: string[] = [];
  for (const statement of entryStatements().filter(isNamedReexport)) {
    for (const element of statement.exportClause.elements) {
      const names = statement.isTypeOnly || element.isTypeOnly ? types : values;
      names.push(element.name.text);
    }
  }
  return { values: values.toSorted(), types: types.toSorted() };
}

describe("public API surface", () => {
  it("should_export_only_public_names_when_reading_entry", () => {
    const expected = EXPECTED;

    const names = entryNames();

    expect(names).toEqual(expected);
  });

  it("should_contain_only_reexports_when_reading_entry", () => {
    const statements = entryStatements();

    const offending = statements
      .filter((statement) => !isNamedReexport(statement))
      .map((statement) => statement.getText());

    expect(offending).toEqual([]);
  });

  it("should_offer_no_theme_props_beyond_the_color_scheme_when_reading_app_props", () => {
    const source = readFileSync(new URL("../src/app/admigo-app.tsx", import.meta.url), "utf8");

    const props = /export interface AdmigoAppProps \{([\s\S]*?)\n\}/.exec(source)?.[1] ?? "";

    expect(props).not.toMatch(/\b(theme|accent|font|radius|surface)\??:/);
    expect(props).toContain("colorScheme?:");
  });

  it("should_match_package_exports_when_comparing_entry_points", () => {
    const expected = EXPECTED_EXPORTS;

    const packageExports = pkg.exports;

    expect(packageExports).toEqual(expected);
  });
});
