import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { expect, it } from "vitest";
import { introspectGraphql } from "../../src/graphql/introspect.js";
import { ENDPOINT } from "./fixture.js";

it("should_narrow_values_when_graphql_crosses_type_boundaries", () => {
  const violations: string[] = [];
  for (const root of [
    new URL("../../src/graphql/", import.meta.url),
    new URL("./", import.meta.url),
  ]) {
    for (const file of readdirSync(root).filter((f) => f.endsWith(".ts"))) {
      const source = ts.createSourceFile(
        file,
        readFileSync(new URL(file, root), "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      function visit(node: ts.Node) {
        if (
          ts.isNonNullExpression(node) ||
          ts.isTypeAssertionExpression(node) ||
          (ts.isAsExpression(node) && node.type.getText(source) !== "const")
        )
          violations.push(
            `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
          );
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
  expect(violations).toEqual([]);
});

it.each([null, {}, { __schema: { types: [{}] } }])(
  "should_reject_invalid_introspection_when_shape_is_%j",
  (source) => {
    expect(() => introspectGraphql(source, { endpoint: ENDPOINT })).toThrow(
      "Invalid GraphQL schema",
    );
  },
);

it("should_use_behavior_names_when_defining_graphql_tests", () => {
  const root = new URL("./", import.meta.url);
  const violations: string[] = [];
  for (const file of readdirSync(root).filter((f) => f.endsWith(".test.ts"))) {
    const source = ts.createSourceFile(
      file,
      readFileSync(new URL(file, root), "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    function visit(node: ts.Node) {
      if (
        ts.isCallExpression(node) &&
        /^it(?:\(|\.)?$/.test(node.expression.getText(source).split("each")[0] ?? "") &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0]) &&
        (!/^should_.+_when_.+/.test(node.arguments[0].text) ||
          /^should_(?:never_)?(?:reads|keeps|batches|uses|round_trips|rejects|reports|honors|preserves|treats|chunks|passes|discovers|produces|maps|accepts|introspects|marks|refreshes|does|runs|dispatches)_/.test(
            node.arguments[0].text,
          ))
      )
        violations.push(node.arguments[0].text);
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  expect(violations).toEqual([]);
});

it("should_group_regressions_by_behavior_when_naming_test_files", () => {
  const files = readdirSync(new URL("./", import.meta.url));
  expect(files.filter((file) => /(?:review|regression)\.test\.ts$/.test(file))).toEqual([]);
});
