export const MAX_FILES_PER_PART = 100;

export const BROWSER_PARTS: Readonly<Record<string, readonly string[]>> = {
  ui: ["test/*.test.tsx", "test/{app,entities,gates,theme}/**/*.test.tsx"],
  "ui-screens": ["test/features/*.test.tsx", "test/{pages,shared}/**/*.test.tsx"],
  "ui-forms": ["test/features/*/**/*.test.tsx"],
  "ui-widgets": ["test/widgets/[a-m]*.test.tsx"],
  "ui-widgets-2": ["test/widgets/[!a-m]*.test.tsx"],
};
