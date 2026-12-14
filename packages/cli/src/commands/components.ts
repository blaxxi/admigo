import { BUILDING_BLOCKS, FIELD_KINDS } from "@admigo/ui/catalog";
import type { BuildingBlock, FieldKindEntry } from "@admigo/ui/catalog";

const GROUPS: Readonly<Record<BuildingBlock["group"], string>> = {
  frame: "Frame",
  navigation: "Navigation",
  header: "Header",
  account: "Account",
  insights: "Insights",
  views: "Views",
  pages: "Custom pages",
  forms: "Forms",
  "sign-in": "Sign-in",
};
const INDENT = "    ";

const KIND_USAGE = [
  'import { defineKind } from "@admigo/ui";',
  "",
  "const rating = defineKind<number>({",
  '  name: "rating",',
  '  match: (field) => field.format === "rating",',
  '  parse: (value) => (typeof value === "number" ? value : undefined),',
  "  text: (value) => `${value} of 5 stars`,",
  "  cell: Stars,",
  "  input: StarsInput,",
  '  filter: { operators: ["gte", "eq"] },',
  "});",
  "",
  "<AdmigoApp kinds={[rating]} />",
];

export interface ComponentsCatalog {
  readonly components: readonly BuildingBlock[];
  readonly kinds: readonly FieldKindEntry[];
}

export function componentsList(): readonly BuildingBlock[] {
  return BUILDING_BLOCKS;
}

export function kindsList(): readonly FieldKindEntry[] {
  return FIELD_KINDS;
}

function kindsText(): string {
  const builtIn = FIELD_KINDS.map((kind) =>
    [`  ${kind.name} — ${kind.summary}`, `${INDENT}${kind.usage}`].join("\n"),
  );
  return [
    "Field kinds",
    "  Register a kind once and it renders in tables, cards, facts, forms, filters, search and export. Detect it with match or name it per field with display.fields.<resource>.<field>.kind; an unknown name shows the plain value.",
    KIND_USAGE.map((line) => `${INDENT}${line}`).join("\n"),
    "  Built-in kinds:",
    ...builtIn,
  ].join("\n\n");
}

export function componentsText(): string {
  const sections = Object.entries(GROUPS).map(([group, title]) => {
    const blocks = BUILDING_BLOCKS.filter((block) => block.group === group);
    const items = blocks.map((block) =>
      [
        `  ${block.name} — ${block.summary}`,
        `${INDENT}import { ${block.name} } from "@admigo/ui";`,
        ...block.usage.split("\n").map((line) => `${INDENT}${line}`),
      ].join("\n"),
    );
    return [title, ...items].join("\n\n");
  });
  return [
    "Building blocks from @admigo/ui. Compose the shell inside <Shell> in src/app/layout.tsx and pass it as <AdmigoApp layout={Layout} />; place views and insight widgets in your home page or your own pages.",
    ...sections,
    kindsText(),
  ].join("\n\n");
}

export function components(
  options: { readonly json?: boolean } = {},
  io: { readonly log?: (message: string) => void } = {},
): readonly BuildingBlock[] {
  const log = io.log ?? console.log;
  const catalog: ComponentsCatalog = { components: BUILDING_BLOCKS, kinds: FIELD_KINDS };
  log(options.json ? JSON.stringify(catalog, null, 2) : componentsText());
  return BUILDING_BLOCKS;
}
