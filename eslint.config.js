import js from "@eslint/js";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";
import betterTailwind from "eslint-plugin-better-tailwindcss";
import i18next from "eslint-plugin-i18next";
import reactHooks from "eslint-plugin-react-hooks";
import noComments from "./tooling/eslint/no-comments.js";
import { fsdBoundaries } from "./tooling/eslint/fsd-boundaries.js";

const UI_ROOTS = [
  {
    root: "packages/ui/src",
    tsconfig: "packages/ui/tsconfig.json",
    css: "src/app/styles/styles.css",
  },
];
const UI_SOURCES = UI_ROOTS.map(({ root }) => `${root}/**/*.{ts,tsx}`);
const SHARED_UI = UI_ROOTS.map(({ root }) => `${root}/shared/ui/**`);
const KITS = UI_ROOTS.map(({ root }) => `${root}/shared/ui/{shadcn,reui,bklit,ding}/**`);
const VENDORED_KITS = UI_ROOTS.map(({ root }) => `${root}/shared/ui/{reui,bklit,ding}/**`);
const FORMAT_ENGINE = UI_ROOTS.flatMap(({ root }) => [
  `${root}/shared/lib/format/**`,
  `${root}/shared/i18n/**`,
  `${root}/shared/ui/shadcn/calendar.tsx`,
]);
const INERT_DIRECTIVES = {
  selector: "ExpressionStatement[directive]",
  message: "Directives are inert here (no RSC, no React Compiler).",
};
const FORMAT_MESSAGE =
  "Format through useFormat() or shared/lib/format, which follow the configured format.";
const RAW_FORMATS = [
  { selector: "NewExpression[callee.object.name='Intl']", message: FORMAT_MESSAGE },
  { selector: "CallExpression[callee.object.name='Intl']", message: FORMAT_MESSAGE },
  { selector: "MemberExpression[object.object.name='Intl']", message: FORMAT_MESSAGE },
  {
    selector: "CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]",
    message: FORMAT_MESSAGE,
  },
];

const BANNED_IMPORTS = [
  { name: "lucide-react", message: "Icons are Hugeicons (@hugeicons/react)." },
  { name: "framer-motion", message: 'Import motion from "motion/react".' },
  { name: "recharts", message: "Charts are bklit (@bklit)." },
  { name: "sonner", message: "Toasts are Ding." },
  { name: "vaul", message: "Drawers are Base UI through shared/ui." },
  { name: "nuqs", message: "URL state goes through core serializeQuery and the router." },
];
const BANNED_PATTERNS = [
  { group: ["@radix-ui/*"], message: "shadcn here is base-nova on Base UI, not Radix." },
  {
    group: ["lucide-react/*", "framer-motion/*", "recharts/*", "sonner/*", "vaul/*", "nuqs/*"],
    message: "Forbidden library.",
  },
];
const BASE_UI_PATTERN = { group: ["@base-ui/*"], message: "Use the shared/ui wrappers." };

const PHYSICAL_BLOCK_AND_SIZE = String.raw`(^|:)!?-?(mt|mb|pt|pb|top|bottom|h|w|size|min-h|min-w|max-h|max-w|border-t|border-b|rounded-t|rounded-b|scroll-mt|scroll-mb|scroll-pt|scroll-pb)(-|$)`;
const TEXT_ATTRIBUTES = ["aria-label", "title", "placeholder", "alt"];

const CLASSIC_HOOK_RULES = new Set(["react-hooks/rules-of-hooks", "react-hooks/exhaustive-deps"]);
const hookRulesAsErrors = Object.fromEntries(
  Object.keys(reactHooks.configs.flat["recommended-latest"].rules).map((rule) => [rule, "error"]),
);

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/coverage/**",
      "packages/core/api/**",
      "packages/ui/api/**",
      "packages/cli/test/fixtures/sites/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
  { linterOptions: { noInlineConfig: true } },
  {
    plugins: { admigo: { rules: { "no-comments": noComments } } },
    rules: { "admigo/no-comments": "error" },
  },
  ...UI_ROOTS.map(({ root, tsconfig }) => fsdBoundaries({ root, tsconfig })),
  ...UI_ROOTS.map(({ root, css }) => ({
    files: [`${root}/**/*.{ts,tsx}`],
    plugins: { "better-tailwindcss": betterTailwind },
    settings: { "better-tailwindcss": { cwd: root.replace(/\/src$/, ""), entryPoint: css } },
    rules: {
      "better-tailwindcss/enforce-logical-properties": [
        "error",
        { ignore: [PHYSICAL_BLOCK_AND_SIZE] },
      ],
    },
  })),
  {
    files: UI_SOURCES,
    rules: { "no-restricted-syntax": ["error", INERT_DIRECTIVES, ...RAW_FORMATS] },
  },
  {
    files: ["packages/ui/test/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: String.raw`Literal[value=/\{Meta>\}/]`,
          message: "Press {ControlOrMeta>}: Mod shortcuts are Control on Linux and Windows.",
        },
      ],
    },
  },
  {
    files: [...VENDORED_KITS, ...FORMAT_ENGINE],
    rules: { "no-restricted-syntax": ["error", INERT_DIRECTIVES] },
  },
  {
    files: UI_SOURCES,
    plugins: { "react-hooks": reactHooks },
    rules: hookRulesAsErrors,
  },
  {
    files: UI_SOURCES,
    ignores: SHARED_UI,
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: BANNED_IMPORTS, patterns: [...BANNED_PATTERNS, BASE_UI_PATTERN] },
      ],
    },
  },
  {
    files: SHARED_UI,
    rules: {
      "no-restricted-imports": ["error", { paths: BANNED_IMPORTS, patterns: BANNED_PATTERNS }],
    },
  },
  {
    files: UI_SOURCES,
    ignores: KITS,
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": [
        "error",
        { mode: "jsx-only", "jsx-attributes": { include: TEXT_ATTRIBUTES } },
      ],
    },
  },
  {
    files: VENDORED_KITS,
    rules: Object.fromEntries(
      Object.keys(reactHooks.configs.flat["recommended-latest"].rules).map((rule) => [
        rule,
        CLASSIC_HOOK_RULES.has(rule) ? "error" : "off",
      ]),
    ),
  },
  {
    files: ["packages/*/src/**/*.{ts,tsx}"],
    ignores: KITS,
    rules: {
      "max-lines-per-function": ["error", { max: 150, skipBlankLines: true, skipComments: true }],
    },
  },
);
