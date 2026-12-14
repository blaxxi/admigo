import { afterAll, describe, it } from "vitest";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import rule from "./no-comments.js";

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester();
const jsxTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

tester.run("no-comments", rule, {
  valid: [
    { code: "const a = 1" },
    { code: "#!/usr/bin/env node\nconst a = 1" },
    { code: '"use no memo";\nconst a = 1' },
    { code: 'function f() {\n  "use no memo";\n  return 1;\n}' },
  ],
  invalid: [
    {
      name: "should_remove_comment_when_fixing",
      code: "// x\nconst a = 1",
      output: "const a = 1",
      errors: [{ messageId: "forbidden" }],
    },
    {
      name: "should_remove_leading_block_comment_when_fixing",
      code: "/* x */ const a = 1",
      output: "const a = 1",
      errors: [{ messageId: "forbidden" }],
    },
    {
      name: "should_remove_doc_comment_when_fixing",
      code: "/** doc */ function f() {}",
      output: "function f() {}",
      errors: [{ messageId: "forbidden" }],
    },
    {
      name: "should_keep_code_when_fixing_trailing_comment",
      code: "const a = 1; // trailing\nconst b = 2",
      output: "const a = 1;\nconst b = 2",
      errors: [{ messageId: "forbidden" }],
    },
    {
      name: "should_remove_comment_lines_when_fixing_multiline_comment",
      code: "function f() {\n  /**\n   * doc\n   */\n  return 1;\n}",
      output: "function f() {\n  return 1;\n}",
      errors: [{ messageId: "forbidden" }],
    },
    {
      name: "should_remove_inline_comment_when_fixing",
      code: "const a = [1, /* two */ 2]",
      output: "const a = [1, 2]",
      errors: [{ messageId: "forbidden" }],
    },
    {
      name: "should_keep_tokens_apart_when_fixing_comment_between_tokens",
      code: "function f(value) {\n  return/* x */value;\n}",
      output: "function f(value) {\n  return value;\n}",
      errors: [{ messageId: "forbidden" }],
    },
  ],
});

jsxTester.run("no-comments in jsx", rule, {
  valid: [{ code: "const a = <div>{value}</div>" }],
  invalid: [
    {
      name: "should_remove_expression_container_when_fixing_jsx_comment",
      code: "const a = (\n  <div>\n    {/* note */}\n    <span />\n  </div>\n)",
      output: "const a = (\n  <div>\n    <span />\n  </div>\n)",
      errors: [{ messageId: "forbidden" }],
    },
  ],
});
