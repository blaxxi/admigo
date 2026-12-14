import { existsSync, globSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import type { Rolldown } from "vite";
import manifest from "../package.json" with { type: "json" };
import { PUBLIC_API } from "./public-api";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const STYLES = "styles.css";
const SCOPED_STYLES = "styles-scoped.css";
const SCOPE = "@scope(.admigo,";
const GLOBAL_RESET = /(^|[{}])(html|body)\{|(^|[{}])\*,:after,:before/;
const ENTRY = "index.js";
const INLINED_FONT = "data:font";
const FONT_URL = /url\(\.\/([^)?#]+\.woff2)\)/g;
const BUILD_TIMEOUT = 60_000;
const BUILD_CACHE = join(PACKAGE_ROOT, "node_modules", ".cache");
const VIRTUAL_MODULE = "\0";
const STYLE_MODULE = /\.css(\?.*)?$/;
const SOURCE_DIR = join(PACKAGE_ROOT, "src");
const BUNDLED_DEPENDENCY = "colorjs.io";
const DECLARED = new Set(Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies }));
const DEVTOOLS = /devtools/;
const DEV_GUARD = 'process.env.NODE_ENV === "development"';
const SETTINGS_WARNING = "[admigo] ";
const CASCADER_WARNING = "Ignored a null or undefined entry";
const NODE_ENV = "process.env.NODE_ENV";
const PSEUDO_MODULE = join(SOURCE_DIR, "shared", "i18n", "pseudo.ts");
const README = join(PACKAGE_ROOT, "README.md");
const EXAMPLE_SOURCES = ["../cli/skills/**/*.md", "src/app/catalog.ts"];
const EXAMPLE_CLASSES = /className="([^"]+)"/g;
const UTILITY_TABLE = /^#### Utility classes\n[\s\S]*?\n\n(\|[\s\S]*?)\n\n/m;
const TABLE_HEAD_ROWS = 2;
const CODE = /`([^`]+)`/g;
const CLASS_RULE = /(?<=[{},])\.((?:\\.|[\w-])+)(?=[{,])/g;
const PACKAGE_NAME = /^(@[^/]+\/)?[^/]+/;
const APP_MODULE = "app/admigo-app.js";
const BARREL = "/index.js";
const DEFERRED_PACKAGES = [
  "@thesvg/react",
  "chrono-node",
  "country-flag-icons",
  "libphonenumber-js",
  "react-day-picker",
  "streamdown",
  "yet-another-react-lightbox",
];
const DEFERRED = [
  "app/providers/motion-features.js",
  "features/search-global/ui/command-palette.js",
  "pages/home/ui/home-page.js",
  "pages/record/ui/record-page.js",
  "pages/record-form/ui/record-form-page.js",
  "pages/sign-in/ui/sign-in-page.js",
  "pages/sign-in/ui/sign-in-callback-page.js",
  "pages/resource-list/ui/resource-board.js",
  ...["chart", "directory", "feed", "gallery", "lookup", "map", "schedule", "settings"].map(
    (view) => `widgets/resource-views/ui/${view}-view.js`,
  ),
];

let outDir = "";
let chunks: readonly Rolldown.OutputChunk[] = [];

beforeAll(async () => {
  await mkdir(BUILD_CACHE, { recursive: true });
  outDir = await mkdtemp(join(BUILD_CACHE, "admigo-ui-build-"));
  vi.stubEnv("NODE_ENV", "production");
  const output = await build({
    root: PACKAGE_ROOT,
    logLevel: "silent",
    build: { outDir, emptyOutDir: true },
  }).finally(() => vi.unstubAllEnvs());
  chunks = [output]
    .flat()
    .flatMap((result) => ("output" in result ? result.output : []))
    .filter((file): file is Rolldown.OutputChunk => file.type === "chunk");
}, BUILD_TIMEOUT);

function eagerFiles(
  roots: readonly string[] = chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName),
): Set<string> {
  const byFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const eager = new Set<string>();
  const visit = (file: string): void => {
    if (eager.has(file)) return;
    eager.add(file);
    byFile.get(file)?.imports.forEach(visit);
  };
  roots.forEach(visit);
  return eager;
}

afterAll(async () => {
  await rm(outDir, { recursive: true, force: true });
});

function codes(cell: string | undefined): string[] {
  return [...(cell ?? "").matchAll(CODE)].map(([, code]) => code ?? "");
}

async function documentedClasses(): Promise<string[]> {
  const table = UTILITY_TABLE.exec(await readFile(README, "utf8"))?.[1] ?? "";
  return table
    .split("\n")
    .slice(TABLE_HEAD_ROWS)
    .flatMap((row) => {
      const [, , prefixes, names, steps] = row.split("|");
      const stems = codes(names);
      const classes = codes(steps).flatMap((step) => stems.map((stem) => `${stem}-${step}`));
      const plain = classes.length > 0 ? classes : stems;
      return ["", ...codes(prefixes)].flatMap((prefix) => plain.map((name) => prefix + name));
    });
}

async function exampleClasses(): Promise<string[]> {
  const files = [README, ...globSync(EXAMPLE_SOURCES, { cwd: PACKAGE_ROOT })];
  const texts = await Promise.all(
    files.map((file) => readFile(resolve(PACKAGE_ROOT, file), "utf8")),
  );
  return texts.flatMap((text) =>
    [...text.matchAll(EXAMPLE_CLASSES)].flatMap(([, names]) => (names ?? "").split(" ")),
  );
}

async function missingFrom(file: string, classes: readonly string[]): Promise<string[]> {
  const css = await readFile(join(outDir, file), "utf8");
  const shipped = new Set(
    [...css.matchAll(CLASS_RULE)].map(([, name]) => (name ?? "").replaceAll("\\", "")),
  );
  return classes.filter((name) => !shipped.has(name));
}

describe("library build", () => {
  it.each([STYLES, SCOPED_STYLES])(
    "should_ship_every_documented_utility_class_when_building_%s",
    async (file) => {
      const classes = await documentedClasses();

      const missing = await missingFrom(file, classes);

      expect(classes).toContain("md:grid-cols-4");
      expect(missing).toEqual([]);
    },
  );

  it.each([STYLES, SCOPED_STYLES])(
    "should_ship_every_class_the_examples_use_when_building_%s",
    async (file) => {
      const classes = await exampleClasses();

      const missing = await missingFrom(file, classes);

      expect(classes).toContain("tabular-nums");
      expect(missing).toEqual([]);
    },
  );

  it("should_ship_fonts_as_files_when_building_styles", async () => {
    const css = await readFile(join(outDir, STYLES), "utf8");

    const fonts = [...css.matchAll(FONT_URL)].map(([, file]) => file ?? "");

    expect(css).not.toContain(INLINED_FONT);
    expect(fonts).not.toEqual([]);
    expect(fonts.filter((file) => !existsSync(join(outDir, file)))).toEqual([]);
  });

  it("should_scope_the_reset_to_the_admin_when_building_scoped_styles", async () => {
    const css = await readFile(join(outDir, SCOPED_STYLES), "utf8");

    const unscoped = css.slice(0, css.indexOf(SCOPE));

    expect(css).toContain(SCOPE);
    expect(unscoped).not.toMatch(GLOBAL_RESET);
    expect(css).not.toContain(INLINED_FONT);
  });

  it("should_bundle_only_own_sources_when_building_library", () => {
    const foreign = chunks
      .flatMap((chunk) => chunk.moduleIds)
      .filter((id) => !id.startsWith(VIRTUAL_MODULE) && !STYLE_MODULE.test(id))
      .filter((id) => !id.startsWith(SOURCE_DIR));

    expect(chunks).not.toEqual([]);
    expect(foreign).toEqual([]);
  });

  it("should_import_only_declared_packages_when_building_library", () => {
    const ownChunks = new Set(chunks.map((chunk) => chunk.fileName));
    const imported = new Set(
      chunks
        .flatMap((chunk) => chunk.imports)
        .filter((id) => !ownChunks.has(id))
        .map((id) => PACKAGE_NAME.exec(id)?.[0] ?? id),
    );

    expect(imported).toContain(BUNDLED_DEPENDENCY);
    expect([...imported].filter((name) => !DECLARED.has(name))).toEqual([]);
  });

  it("should_load_devtools_lazily_behind_development_guard_when_building_library", () => {
    const eager = eagerFiles();
    const devtools = chunks.filter((chunk) => chunk.imports.some((id) => DEVTOOLS.test(id)));
    const loaders = chunks.filter((chunk) =>
      devtools.some((lazy) => chunk.dynamicImports.includes(lazy.fileName)),
    );

    expect(devtools).not.toEqual([]);
    expect(devtools.filter((chunk) => eager.has(chunk.fileName))).toEqual([]);
    expect(loaders).not.toEqual([]);
    expect(loaders.filter((chunk) => !chunk.code.includes(DEV_GUARD))).toEqual([]);
  });

  it("should_leave_development_warnings_to_the_consumer_bundler", () => {
    const code = chunks.map((chunk) => chunk.code).join("\n");

    expect(code).toContain(SETTINGS_WARNING);
    expect(code).toContain(CASCADER_WARNING);
    expect(code).toContain(NODE_ENV);
    expect(code).not.toContain("import.meta.env");
  });

  it("should_load_pseudo_localization_lazily_when_building_library", () => {
    const eager = eagerFiles();

    const pseudo = chunks.filter((chunk) => chunk.moduleIds.includes(PSEUDO_MODULE));

    expect(pseudo).toHaveLength(1);
    expect(pseudo.filter((chunk) => eager.has(chunk.fileName))).toEqual([]);
  });

  it("should_keep_each_source_module_apart_when_building_library", () => {
    const merged = chunks.filter(
      (chunk) => chunk.moduleIds.filter((id) => id.startsWith(SOURCE_DIR)).length > 1,
    );

    expect(merged.map((chunk) => chunk.fileName)).toEqual([]);
  });

  it.each(DEFERRED)("should_load_%s_on_demand_when_starting_the_app", (file) => {
    const eager = eagerFiles([APP_MODULE]);

    expect(eager).toContain(APP_MODULE);
    expect(chunks.map((chunk) => chunk.fileName)).toContain(file);
    expect([...eager]).not.toContain(file);
  });

  it.each(DEFERRED_PACKAGES)("should_import_%s_on_demand_when_starting_the_app", (name) => {
    const eager = eagerFiles([APP_MODULE]);
    const named = (ids: readonly string[]) => ids.some((id) => PACKAGE_NAME.exec(id)?.[0] === name);

    const users = chunks.filter((chunk) => named([...chunk.imports, ...chunk.dynamicImports]));
    const eagerImporters = chunks.filter(
      (chunk) => eager.has(chunk.fileName) && named(chunk.imports),
    );

    expect(users).not.toEqual([]);
    expect(eagerImporters.map((chunk) => chunk.fileName)).toEqual([]);
  });

  it("should_import_only_the_functional_color_build_when_building_library", () => {
    const classBuild = chunks.filter((chunk) => chunk.imports.includes(BUNDLED_DEPENDENCY));

    expect(classBuild.map((chunk) => chunk.fileName)).toEqual([]);
  });

  it("should_load_lazy_modules_without_their_barrel_when_splitting", () => {
    const barrels = chunks
      .flatMap((chunk) => chunk.dynamicImports)
      .filter((file) => file.endsWith(BARREL));

    expect(barrels).toEqual([]);
  });

  it("should_expose_only_public_names_when_reading_built_entry", () => {
    const entry = chunks.find((chunk) => chunk.isEntry && chunk.fileName === ENTRY);

    expect(entry?.exports.toSorted()).toEqual([...PUBLIC_API.values]);
  });
});
