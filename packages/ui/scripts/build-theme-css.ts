import { mkdir, writeFile } from "node:fs/promises";
import { runnerImport } from "vite";
import type * as ThemeCss from "./theme-css.ts";

const RENDERER = new URL("theme-css.ts", import.meta.url);
const THEME_CSS = new URL("../src/shared/config/theme.css", import.meta.url);
const FONTS_CSS = new URL("../src/shared/config/fonts.css", import.meta.url);

const { module: css } = await runnerImport<typeof ThemeCss>(RENDERER.pathname, {
  configFile: false,
  logLevel: "silent",
});

const FONT_DIR = new URL("../src/app/styles/fonts/", import.meta.url);

const outputs = [
  [THEME_CSS, css.renderThemeCss()],
  [FONTS_CSS, css.renderFontsCss()],
  ...[...css.renderFontFiles()].map(([name, source]) => [new URL(name, FONT_DIR), source] as const),
] as const;

await mkdir(FONT_DIR, { recursive: true });

await Promise.all(
  outputs.map(async ([file, source]) => writeFile(file, await css.formatCss(source, file))),
);
