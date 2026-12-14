import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import type { Plugin } from "vite";
import manifest from "./package.json" with { type: "json" };

const THEME_CSS = new URL("src/shared/config/theme.css", import.meta.url);
const SOURCE_DIR = fileURLToPath(new URL("src", import.meta.url));
const FONT_URL = /(\.woff2?)(?=["')?#])/g;
const NO_INLINE = "$1?no-inline";
const FONT_DIR = fileURLToPath(new URL("src/app/styles/fonts", import.meta.url));
const SCOPE_ROOTS = ".admigo, [data-base-ui-portal], [data-admigo-portal]";
const SCOPED_IMPORT = /^@admigo-scope "([^"]+)" layer\(([\w.-]+)\);$/gm;
const DOCUMENT_ROOTS = /(^|[\s,}])(?:html|body|:host)(?=\s*[,{])/g;
const UNIVERSAL = /(^|[\s,}])\*(?=\s*[,{])/g;
const require = createRequire(import.meta.url);
const RUNTIME_PACKAGES = Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies });

function isRuntimePackage(id: string): boolean {
  return RUNTIME_PACKAGES.some((name) => id === name || id.startsWith(`${name}/`));
}

function emitThemeCss(): Plugin {
  return {
    name: "admigo:theme-css",
    apply: "build",
    async generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "theme.css",
        source: await readFile(THEME_CSS, "utf8"),
      });
      for (const file of readdirSync(FONT_DIR)) {
        this.emitFile({
          type: "asset",
          fileName: `fonts/${file}`,
          source: await readFile(`${FONT_DIR}/${file}`, "utf8"),
        });
      }
    },
  };
}

async function scopedSource(specifier: string, importer: string): Promise<string> {
  const path = specifier.startsWith(".")
    ? resolve(dirname(importer), specifier)
    : require.resolve(specifier);
  return (await readFile(path, "utf8"))
    .replace(DOCUMENT_ROOTS, "$1:scope")
    .replace(UNIVERSAL, "$1:scope, *");
}

function scopeDocumentStyles(): Plugin {
  return {
    name: "admigo:scoped-styles",
    enforce: "pre",
    transform: {
      filter: { id: /styles\.scoped\.css(\?.*)?$/ },
      async handler(code, id) {
        const file = id.split("?")[0] ?? id;
        const blocks = await Promise.all(
          [...code.matchAll(SCOPED_IMPORT)].map(async ([line, specifier = "", layer = ""]) => ({
            line,
            css: `@layer ${layer} {\n@scope (${SCOPE_ROOTS}) {\n${await scopedSource(specifier, file)}\n}\n}`,
          })),
        );
        return blocks.reduce((css, block) => css.replace(block.line, block.css), code);
      },
    },
  };
}

function keepFontsAsFiles(): Plugin {
  return {
    name: "admigo:font-files",
    apply: "build",
    enforce: "pre",
    transform: {
      filter: { id: /\.css$/ },
      handler(code) {
        return code.replace(FONT_URL, NO_INLINE);
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), scopeDocumentStyles(), tailwindcss(), keepFontsAsFiles(), emitThemeCss()],
  base: "./",
  resolve: { alias: { "@": SOURCE_DIR } },
  build: {
    assetsDir: "",
    cssCodeSplit: true,
    lib: {
      entry: {
        index: "src/index.ts",
        theme: "src/theme.ts",
        catalog: "src/catalog.ts",
        styles: "src/app/styles/styles.css",
        "styles-scoped": "src/app/styles/styles.scoped.css",
      },
      formats: ["es"],
    },
    rolldownOptions: {
      external: isRuntimePackage,
      output: { preserveModules: true, preserveModulesRoot: "src" },
    },
  },
});
