import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "tsdown";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import tsdownConfig from "../tsdown.config.js";
import { ENTRY_POINTS, ENTRY_SOURCES } from "./entry-points.js";
import type { EntryPoint } from "./entry-points.js";

const PACKAGE_DIR = fileURLToPath(new URL("..", import.meta.url));
const BUILD_CACHE = join(PACKAGE_DIR, "node_modules", ".cache");
const BUILD_TIMEOUT_MS = 60_000;
const ESM_PACKAGE = JSON.stringify({ type: "module" });

let outDir = "";

beforeAll(async () => {
  await mkdir(BUILD_CACHE, { recursive: true });
  outDir = await mkdtemp(join(BUILD_CACHE, "admigo-core-surface-"));
  await build({
    ...tsdownConfig,
    config: false,
    cwd: PACKAGE_DIR,
    outDir,
    dts: false,
    clean: false,
    logLevel: "silent",
  });
  await writeFile(join(outDir, "package.json"), ESM_PACKAGE);
}, BUILD_TIMEOUT_MS);

afterAll(async () => {
  await rm(outDir, { recursive: true, force: true });
});

interface EntryNames {
  readonly values: string[];
  readonly types: string[];
}

const EXPECTED: Record<EntryPoint, EntryNames> = {
  "./postgrest": {
    values: ["createPostgrestAdapter", "introspectPostgrest"],
    types: ["PostgrestAdapterOptions", "PostgrestIntrospectionOptions"],
  },
  "./graphql": {
    values: ["createGraphqlAdapter", "introspectGraphql", "introspectGraphqlEndpoint", "relay"],
    types: [
      "GraphqlAdapterOptions",
      "GraphqlConventions",
      "GraphqlIntrospectOptions",
      "GraphqlIntrospection",
    ],
  },
  "./primitives": {
    values: [
      "compareExact",
      "compositeKeyParts",
      "exactOf",
      "imageWord",
      "isCodeWord",
      "isEmptyValue",
      "isEventDateName",
      "isId",
      "isRecord",
      "labelFromName",
      "nameWords",
      "withAcronym",
    ],
    types: [],
  },
  "./testing": { values: ["assertAdapterContract"], types: ["AdapterContractHarness"] },
  ".": {
    values: [
      "AdminError",
      "VERSION",
      "compareRows",
      "createAdmin",
      "createQuery",
      "defineConfig",
      "deriveValue",
      "evaluateRule",
      "fetchFromAxios",
      "fillTemplate",
      "fillTemplateParts",
      "relativeDate",
      "resolveConfig",
      "resourceStructure",
      "translationKey",
      "validateConfig",
    ],
    types: [
      "ActionDef",
      "Admin",
      "AdminForm",
      "AdminResource",
      "AggregateBucket",
      "AggregateRequest",
      "BulkResult",
      "BulkSelection",
      "ConfigIssue",
      "ConfigOverrides",
      "FieldDef",
      "FieldType",
      "GeneratedConfig",
      "GlobalSearchResult",
      "Id",
      "ListResult",
      "OperationDef",
      "Query",
      "ResolvedConfig",
      "ResourceDef",
      "ResourcePermissions",
      "ResourceStructure",
      "SavedView",
      "TemplateOptions",
      "TemplatePart",
    ],
  },
  "./adapter": {
    values: [],
    types: [
      "AdapterCapabilities",
      "AdapterRequestOptions",
      "DataAdapter",
      "GetManyResult",
      "InvokeInput",
      "PermissionGrant",
      "RelatedListRequest",
    ],
  },
  "./openapi": {
    values: ["createRestAdapter", "introspectOpenApi", "presets"],
    types: ["RestAdapterOptions", "RestQueryMapping", "RestValidateOnly"],
  },
};

function sourceUrl(entry: EntryPoint): URL {
  return new URL(`../${ENTRY_SOURCES[entry]}`, import.meta.url);
}

function entryStatements(entry: EntryPoint): readonly ts.Statement[] {
  const url = sourceUrl(entry);
  const source = ts.createSourceFile(
    url.pathname,
    readFileSync(url, "utf8"),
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

function entryNames(entry: EntryPoint): EntryNames {
  const values: string[] = [];
  const types: string[] = [];
  const seen = new Set<string>();
  for (const statement of entryStatements(entry)) {
    if (!isNamedReexport(statement)) {
      throw new Error(
        `${ENTRY_SOURCES[entry]} holds a statement that is not a named re-export: ${statement.getText()}`,
      );
    }
    for (const element of statement.exportClause.elements) {
      const name = element.name.text;
      if (seen.has(name)) {
        throw new Error(`${ENTRY_SOURCES[entry]} exports ${name} twice`);
      }
      seen.add(name);
      if (statement.isTypeOnly || element.isTypeOnly) {
        types.push(name);
      } else {
        values.push(name);
      }
    }
  }
  return { values: values.toSorted(), types: types.toSorted() };
}

function buildEntryName(entry: EntryPoint): string {
  return ENTRY_SOURCES[entry].replace(/^src\//, "").replace(/\.ts$/, "");
}

function builtUrl(entry: EntryPoint): URL {
  return pathToFileURL(join(outDir, `${buildEntryName(entry)}.js`));
}

describe("public API surface", () => {
  it.each(ENTRY_POINTS)(
    "should_export_exactly_the_listed_names_when_reading_each_entry (%s)",
    (entry) => {
      const expected = EXPECTED[entry];

      const names = entryNames(entry);

      expect(names).toEqual(expected);
    },
  );

  it.each(ENTRY_POINTS)(
    "should_expose_only_listed_values_at_runtime_when_importing_each_entry (%s)",
    async (entry) => {
      const expected = EXPECTED[entry].values;

      const module: Record<string, unknown> = await import(builtUrl(entry).href);

      expect(Object.keys(module).toSorted()).toEqual(expected);
    },
  );

  it("should_match_package_exports_when_comparing_entry_points", () => {
    const expectedExports = Object.fromEntries(
      ENTRY_POINTS.map((entry) => [
        entry,
        {
          types: `./dist/${buildEntryName(entry)}.d.ts`,
          default: `./dist/${buildEntryName(entry)}.js`,
        },
      ]),
    );
    const expectedBuildEntries = Object.fromEntries(
      ENTRY_POINTS.map((entry) => [buildEntryName(entry), ENTRY_SOURCES[entry]]),
    );

    const packageExports = pkg.exports;
    const buildEntries = tsdownConfig.entry;

    expect(packageExports).toEqual(expectedExports);
    expect(buildEntries).toEqual(expectedBuildEntries);
  });

  it.each(ENTRY_POINTS)("should_contain_only_reexports_when_reading_entry_files (%s)", (entry) => {
    const statements = entryStatements(entry);

    const offending = statements
      .filter((statement) => !isNamedReexport(statement))
      .map((statement) => statement.getText());

    expect(offending).toEqual([]);
  });
});
