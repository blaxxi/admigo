import { URL, fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { beforeAll, describe, expect, it } from "vitest";
import repoConfig from "../../eslint.config.js";
import { fsdBoundaries } from "./fsd-boundaries.js";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const FIXTURE_ROOT = "packages/ui/test/fixtures/boundaries/src";
const UI_SOURCE = "packages/ui/src";
const BOUNDARIES = "boundaries/dependencies";
const RESTRICTED_IMPORTS = "no-restricted-imports";
const LOGICAL_PROPERTIES = "better-tailwindcss/enforce-logical-properties";
const LITERAL_TEXT = "i18next/no-literal-string";
const RESTRICTED_SYNTAX = "no-restricted-syntax";
const EXHAUSTIVE_DEPS = "react-hooks/exhaustive-deps";
const UI_GUARD_RULES = new Set([
  RESTRICTED_IMPORTS,
  LOGICAL_PROPERTIES,
  LITERAL_TEXT,
  RESTRICTED_SYNTAX,
  EXHAUSTIVE_DEPS,
]);
const ERROR = 2;
const MISSING_DEPENDENCY = [
  'import { useEffect } from "react";',
  "",
  "export function useLog(value: string): void {",
  "  useEffect(() => {",
  "    console.info(value);",
  "  }, []);",
  "}",
  "",
].join("\n");

const fixtureLinter = new ESLint({
  cwd: REPO_ROOT,
  overrideConfigFile: true,
  overrideConfig: [
    { files: ["**/*.ts"], languageOptions: { parser: tseslint.parser } },
    fsdBoundaries({ root: FIXTURE_ROOT, tsconfig: "packages/ui/tsconfig.test.json" }),
  ],
});
const repoLinter = new ESLint({
  cwd: REPO_ROOT,
  overrideConfigFile: true,
  overrideConfig: repoConfig,
  ruleFilter: ({ ruleId }) => UI_GUARD_RULES.has(ruleId),
});

beforeAll(async () => {
  await Promise.all([
    fixtureLinter.calculateConfigForFile(`${FIXTURE_ROOT}/features/a/model/cross.ts`),
    repoLinter.calculateConfigForFile(`${UI_SOURCE}/features/x/ui/x.tsx`),
  ]);
});

async function fixtureRuleIds(file) {
  const [result] = await fixtureLinter.lintFiles([`${FIXTURE_ROOT}/${file}`]);
  return result.messages.map((message) => message.ruleId);
}

async function fixtureTextRuleIds(file, code) {
  const [result] = await fixtureLinter.lintText(code, { filePath: `${FIXTURE_ROOT}/${file}` });
  return result.messages.map((message) => message.ruleId);
}

async function repoMessages(file, code) {
  const [result] = await repoLinter.lintText(code, { filePath: `${UI_SOURCE}/${file}` });
  return result.messages;
}

async function repoRuleIds(file, code) {
  const messages = await repoMessages(file, code);
  return messages.map((message) => message.ruleId);
}

describe("layer boundaries", () => {
  it("should_reject_import_when_feature_imports_another_feature", async () => {
    const file = "features/a/model/cross.ts";

    const ruleIds = await fixtureRuleIds(file);

    expect(ruleIds).toEqual([BOUNDARIES]);
  });

  it("should_allow_import_when_page_imports_feature_index", async () => {
    const file = "pages/x/index.ts";

    const ruleIds = await fixtureRuleIds(file);

    expect(ruleIds).toEqual([]);
  });

  it("should_reject_import_when_page_bypasses_feature_index", async () => {
    const file = "pages/x/model/sidestep.ts";

    const ruleIds = await fixtureRuleIds(file);

    expect(ruleIds).toEqual([BOUNDARIES]);
  });

  it("should_allow_import_when_entity_reads_cross_import_api", async () => {
    const file = "entities/order/model/owner.ts";

    const ruleIds = await fixtureRuleIds(file);

    expect(ruleIds).toEqual([]);
  });

  it("should_reject_import_when_entity_reads_another_entity_index", async () => {
    const file = "entities/order/model/direct.ts";

    const ruleIds = await fixtureRuleIds(file);

    expect(ruleIds).toEqual([BOUNDARIES]);
  });

  it("should_reject_import_when_shared_imports_feature", async () => {
    const file = "shared/lib/upward.ts";

    const ruleIds = await fixtureRuleIds(file);

    expect(ruleIds).toEqual([BOUNDARIES]);
  });

  it("should_allow_import_when_entry_reexports_app", async () => {
    const file = "index.ts";

    const ruleIds = await fixtureRuleIds(file);

    expect(ruleIds).toEqual([]);
  });

  it("should_reject_import_when_entry_imports_shared", async () => {
    const code = 'export { shared } from "./shared/lib";\n';

    const ruleIds = await fixtureTextRuleIds("index.ts", code);

    expect(ruleIds).toEqual([BOUNDARIES]);
  });

  it("should_reject_file_when_it_sits_outside_the_layers", async () => {
    const file = "stray/stray.ts";

    const ruleIds = await fixtureRuleIds(file);

    expect(ruleIds).toEqual(["boundaries/no-unknown-files"]);
  });
});

describe("restricted imports", () => {
  it("should_reject_base_ui_when_entities_import_it", async () => {
    const code = 'import { Button } from "@base-ui/react/button";\n\nexport const x = Button;\n';

    const ruleIds = await repoRuleIds("entities/x/ui/x.tsx", code);

    expect(ruleIds).toContain(RESTRICTED_IMPORTS);
  });

  it("should_allow_base_ui_when_shared_ui_imports_it", async () => {
    const code = 'import { Button } from "@base-ui/react/button";\n\nexport const x = Button;\n';

    const ruleIds = await repoRuleIds("shared/ui/x.tsx", code);

    expect(ruleIds).not.toContain(RESTRICTED_IMPORTS);
  });

  it.each([
    "lucide-react",
    "framer-motion",
    "recharts",
    "sonner",
    "@radix-ui/react-dialog",
    "vaul",
    "nuqs",
  ])("should_reject_import_when_shared_ui_imports_banned_library (%s)", async (library) => {
    const code = `import x from "${library}";\n\nexport const y = x;\n`;

    const ruleIds = await repoRuleIds("shared/ui/x.tsx", code);

    expect(ruleIds).toContain(RESTRICTED_IMPORTS);
  });
});

describe("logical properties", () => {
  it.each([
    "ml-2",
    "mr-2",
    "pl-2",
    "pr-2",
    "left-0",
    "right-0",
    "text-left",
    "text-right",
    "border-l",
    "border-r",
    "rounded-l-md",
    "rounded-r-md",
    "rounded-tl-md",
    "rounded-br-lg",
  ])("should_report_ml_when_class_uses_physical_margin (%s)", async (className) => {
    const code = `export function Example() {\n  return <div className="${className}" />;\n}\n`;

    const ruleIds = await repoRuleIds("features/x/ui/x.tsx", code);

    expect(ruleIds).toContain(LOGICAL_PROPERTIES);
  });

  it("should_report_physical_class_when_cn_receives_it", async () => {
    const code = 'import { cn } from "@/shared/lib";\n\nexport const c = cn("pl-2");\n';

    const ruleIds = await repoRuleIds("features/x/ui/x.tsx", code);

    expect(ruleIds).toContain(LOGICAL_PROPERTIES);
  });

  it("should_allow_ms_when_class_uses_logical_margin", async () => {
    const code =
      'export function Example() {\n  return <div className="ms-2 me-2 ps-2 pe-2 mt-2 h-8 w-8 top-0" />;\n}\n';

    const ruleIds = await repoRuleIds("features/x/ui/x.tsx", code);

    expect(ruleIds).not.toContain(LOGICAL_PROPERTIES);
  });
});

describe("literal ui text", () => {
  it("should_report_literal_when_jsx_text_is_english", async () => {
    const code = "export function Example() {\n  return <p>Save changes</p>;\n}\n";

    const ruleIds = await repoRuleIds("features/x/ui/x.tsx", code);

    expect(ruleIds).toContain(LITERAL_TEXT);
  });

  it.each(["aria-label", "title", "placeholder", "alt"])(
    "should_report_literal_when_attribute_is_english (%s)",
    async (attribute) => {
      const code = `export function Example() {\n  return <img ${attribute}="Product photo" />;\n}\n`;

      const ruleIds = await repoRuleIds("features/x/ui/x.tsx", code);

      expect(ruleIds).toContain(LITERAL_TEXT);
    },
  );

  it("should_allow_literal_when_attribute_is_not_text", async () => {
    const code =
      'export function Example() {\n  return <input type="search" data-slot="field" />;\n}\n';

    const ruleIds = await repoRuleIds("features/x/ui/x.tsx", code);

    expect(ruleIds).not.toContain(LITERAL_TEXT);
  });

  it.each(["shadcn", "reui", "bklit", "ding"])(
    "should_allow_literal_when_file_is_vendored_kit (%s)",
    async (kit) => {
      const code = "export function Example() {\n  return <span>Close</span>;\n}\n";

      const ruleIds = await repoRuleIds(`shared/ui/${kit}/x.tsx`, code);

      expect(ruleIds).not.toContain(LITERAL_TEXT);
    },
  );

  it("should_report_literal_when_shared_ui_wrapper_has_english_text", async () => {
    const code = "export function Example() {\n  return <span>Close</span>;\n}\n";

    const ruleIds = await repoRuleIds("shared/ui/status-badge/status-badge.tsx", code);

    expect(ruleIds).toContain(LITERAL_TEXT);
  });
});

describe("react hooks", () => {
  it("should_report_error_when_own_hook_misses_a_dependency", async () => {
    const code = MISSING_DEPENDENCY;

    const messages = await repoMessages("shared/lib/use-log.ts", code);

    expect(messages).toContainEqual(
      expect.objectContaining({ ruleId: EXHAUSTIVE_DEPS, severity: ERROR }),
    );
  });

  it.each(["reui", "bklit", "ding"])(
    "should_report_error_when_vendored_kit_misses_a_dependency (%s)",
    async (kit) => {
      const code = MISSING_DEPENDENCY;

      const messages = await repoMessages(`shared/ui/${kit}/use-log.ts`, code);

      expect(messages).toContainEqual(
        expect.objectContaining({ ruleId: EXHAUSTIVE_DEPS, severity: ERROR }),
      );
    },
  );
});

describe("directives", () => {
  it.each(["use client", "use no memo"])(
    "should_report_directive_when_file_declares_it (%s)",
    async (directive) => {
      const code = `"${directive}";\n\nexport const x = 1;\n`;

      const ruleIds = await repoRuleIds("shared/ui/reui/x.tsx", code);

      expect(ruleIds).toContain(RESTRICTED_SYNTAX);
    },
  );

  it("should_report_directive_when_function_declares_it", async () => {
    const code = 'export function x(): number {\n  "use no memo";\n  return 1;\n}\n';

    const ruleIds = await repoRuleIds("features/x/ui/x.tsx", code);

    expect(ruleIds).toContain(RESTRICTED_SYNTAX);
  });
});
