import { matchesAny, patternsOf, shownAll, visibleText } from "./dom.ts";
import type { Lint, Rule } from "./dom.ts";
import { bodyRows, CELLS, headerCells, topTables } from "./layout.ts";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u;
const SENTENCE = /[.!?:;,]/u;
const NAME_WORD = /^[\p{Lu}\d][\p{L}\d&'’-]*$/u;
const LETTER = /\p{L}/u;
const FILTER_PARAM = /^f\.([^.]+)\./u;
const PICTURE_TITLE = /\b(?:images?|photos?|pictures?|gallery|screenshots?|thumbnails?)\b/iu;
const SECTION_TITLE = ":scope > h2, :scope > h3, :scope > header h2, :scope > header h3";
const PICTURE_FILE = /\.(?:png|jpe?g|gif|webp|avif|svg|bmp)$/iu;
const WEB_ADDRESS = /^https?:\/\/\S+$/iu;
const MIN_GALLERY_CARDS = 2;

interface Grid {
  readonly table: Element;
  readonly heads: readonly string[];
  readonly rows: readonly (readonly Element[])[];
  readonly content: readonly number[];
}

function gridOf(table: Element): Grid {
  const heads = headerCells(table);
  const rows = bodyRows(table)
    .map((row) => [...row.children].filter((cell) => cell.matches(CELLS)))
    .filter((cells) => cells.length === heads.length);
  const labels = heads.map((head) => visibleText(head));
  return {
    table,
    heads: labels,
    rows,
    content: labels.flatMap((label, index) => (label === "" ? [] : [index])),
  };
}

function inRelated(lint: Lint, table: Element): boolean {
  return table.closest(lint.context.selectors.relatedList) !== null;
}

function grids(lint: Lint, where: "list" | "related" | "any"): Grid[] {
  return topTables(lint)
    .filter((table) => (where === "any" ? true : (where === "related") === inRelated(lint, table)))
    .map(gridOf)
    .filter((grid) => grid.rows.length > 0 && grid.content.length > 0);
}

const EMPTY_CELL = "[data-slot=cell-empty]";
const TREE_TOGGLE = "[data-slot=tree-toggle]";

function textAt(cells: readonly Element[], index: number): string {
  const cell = cells[index];
  if (cell === undefined || cell.querySelector(EMPTY_CELL) !== null) return "";
  return visibleText(cell).replaceAll(/\s+/gu, " ").trim();
}

function ownDot(lint: Lint, cell: Element | undefined): boolean {
  if (cell === undefined) return false;
  const { dot, mark } = lint.context.selectors;
  if (cell.querySelector(mark) !== null) return false;
  return [...cell.querySelectorAll(dot)].some(
    (found) => found.closest("[data-slot=tag], [data-slot=chip]") === null,
  );
}

function isProperName(text: string, maxWords: number): boolean {
  const words = text.split(" ");
  return (
    text !== "" &&
    !text.startsWith("#") &&
    !SENTENCE.test(text) &&
    !EMAIL.test(text) &&
    LETTER.test(text) &&
    words.length <= maxWords &&
    words.every((word) => NAME_WORD.test(word))
  );
}

function personDot(lint: Lint): void {
  for (const grid of grids(lint, "any")) {
    const title = grid.content[0];
    if (title === undefined) continue;
    const row = grid.rows.find(
      (cells) => ownDot(lint, cells[title]) && EMAIL.test(textAt(cells, title)),
    );
    if (row !== undefined)
      lint.report(
        "identity.person-dot",
        row[title] ?? grid.table,
        `"${textAt(row, title).slice(0, 40)}" is a person shown with a colored dot; people get an initials avatar`,
      );
  }
}

function dotOnly(lint: Lint): void {
  const { shortList, nameWords } = lint.context.thresholds;
  for (const grid of grids(lint, "list")) {
    const title = grid.content[0];
    if (title === undefined || grid.rows.length < 2 || grid.rows.length > shortList) continue;
    const titles = grid.rows.map((cells) => textAt(cells, title));
    const tree = grid.rows.some(
      (cells) => (cells[title]?.querySelector(TREE_TOGGLE) ?? null) !== null,
    );
    if (tree || new Set(titles).size < titles.length) continue;
    const named = grid.rows.every(
      (cells) => ownDot(lint, cells[title]) && isProperName(textAt(cells, title), nameWords),
    );
    if (named)
      lint.report(
        "identity.dot-only",
        grid.table,
        `${String(grid.rows.length)} named records (${grid.rows
          .slice(0, 3)
          .map((cells) => textAt(cells, title))
          .join(", ")}) carry only a colored dot; give them a monogram or logo`,
      );
  }
}

function keyValueTable(lint: Lint): void {
  const keys = patternsOf(lint.context.patterns.keyHeader);
  const values = patternsOf(lint.context.patterns.valueHeader);
  for (const grid of grids(lint, "list")) {
    if (grid.content.length !== 2 || grid.rows.length > lint.context.thresholds.shortList) continue;
    const [key, value] = grid.content.map((index) => grid.heads[index] ?? "");
    if (matchesAny(key ?? "", keys) !== undefined && matchesAny(value ?? "", values) !== undefined)
      lint.report(
        "data.key-value-table",
        grid.table,
        `A "${key ?? ""} | ${value ?? ""}" table of ${String(grid.rows.length)} rows lists statistics; show them as metrics`,
      );
  }
}

function distinct(grid: Grid, index: number): Set<string> {
  return new Set(grid.rows.map((cells) => textAt(cells, index).toLowerCase()));
}

function threadAsTable(lint: Lint): void {
  const { threadText, threadRows } = lint.context.thresholds;
  const headers = patternsOf(lint.context.patterns.speakerHeader);
  const speakers = patternsOf(lint.context.patterns.speakerValue);
  for (const grid of grids(lint, "related")) {
    if (grid.rows.length < threadRows) continue;
    const speaker = grid.content.find((index) => {
      const values = distinct(grid, index);
      return (
        values.size <= 5 &&
        (matchesAny(grid.heads[index] ?? "", headers) !== undefined ||
          [...values].every((value) => matchesAny(value, speakers) !== undefined))
      );
    });
    const body = grid.content.find((index) => {
      const long = grid.rows.filter((cells) => textAt(cells, index).length > threadText);
      return index !== speaker && long.length * 3 >= grid.rows.length;
    });
    if (speaker !== undefined && body !== undefined)
      lint.report(
        "data.thread-as-table",
        grid.table,
        `"${grid.heads[speaker] ?? ""}" and "${grid.heads[body] ?? ""}" rows are a conversation shown as a table; render a thread`,
      );
  }
}

function filtered(): boolean {
  return [...new URLSearchParams(location.search).keys()].some((key) => FILTER_PARAM.test(key));
}

function constantColumn(lint: Lint): void {
  if (filtered()) return;
  for (const grid of grids(lint, "list")) {
    if (grid.rows.length < lint.context.thresholds.constantRows) continue;
    for (const index of grid.content.slice(1)) {
      const values = distinct(grid, index);
      const [only] = values;
      if (values.size === 1 && only !== undefined && only !== "")
        lint.report(
          "data.constant-column",
          grid.table,
          `"${grid.heads[index] ?? ""}" reads "${textAt(grid.rows[0] ?? [], index).slice(0, 30)}" in all ${String(grid.rows.length)} rows`,
        );
    }
  }
}

function isTime(cells: readonly Element[], index: number): boolean {
  return (cells[index]?.querySelector("time") ?? null) !== null;
}

function duplicateColumn(lint: Lint): void {
  const { duplicateShare, duplicateRows } = lint.context.thresholds;
  for (const grid of grids(lint, "any")) {
    if (grid.rows.length < duplicateRows) continue;
    for (const [position, left] of grid.content.entries())
      for (const right of grid.content.slice(position + 1)) {
        const same = grid.rows.filter((cells) => {
          const text = textAt(cells, left);
          return (
            LETTER.test(text) &&
            text === textAt(cells, right) &&
            !(isTime(cells, left) && isTime(cells, right))
          );
        }).length;
        if (same >= duplicateShare * grid.rows.length)
          lint.report(
            "data.duplicate-column",
            grid.table,
            `"${grid.heads[left] ?? ""}" and "${grid.heads[right] ?? ""}" show the same text in ${String(same)} of ${String(grid.rows.length)} rows`,
          );
      }
  }
}

function mediaWithoutPicture(lint: Lint): void {
  for (const section of shownAll(lint.root, "section", lint.context.selectors.ignore)) {
    const heading = section.querySelector(SECTION_TITLE);
    const items = section.querySelectorAll("li");
    if (heading === null || items.length === 0) continue;
    const title = visibleText(heading).trim();
    if (!PICTURE_TITLE.test(title)) continue;
    if (section.querySelector("img") !== null) continue;
    lint.report(
      "data.media-without-picture",
      section,
      `"${title.slice(0, 40)}" lists ${String(items.length)} items without a picture`,
    );
  }
}

function galleryWithoutPictures(lint: Lint): void {
  const ignore = lint.context.selectors.ignore;
  const cards = shownAll(lint.root, '[data-slot="gallery-card"]', ignore);
  if (cards.length < MIN_GALLERY_CARDS) return;
  if (cards.some((card) => card.querySelector("img") !== null)) return;
  lint.report(
    "data.gallery-without-pictures",
    cards[0] ?? lint.root,
    `A gallery shows ${String(cards.length)} cards and none has a picture`,
  );
}

function isPictureAddress(text: string): boolean {
  if (!WEB_ADDRESS.test(text) || !URL.canParse(text)) return false;
  return PICTURE_FILE.test(new URL(text).pathname);
}

function pictureAsLink(lint: Lint): void {
  const ignore = lint.context.selectors.ignore;
  for (const link of shownAll(lint.root, "a[href]", ignore)) {
    const href = link.getAttribute("href") ?? "";
    if (!isPictureAddress(href) || link.querySelector("img") !== null) continue;
    lint.report("data.picture-as-link", link, `Links to the picture ${href.slice(0, 60)}`);
  }
  for (const cell of shownAll(lint.root, "td, dd, li", ignore)) {
    const text = visibleText(cell);
    if (cell.querySelector("a, img") !== null || !isPictureAddress(text)) continue;
    lint.report("data.picture-as-link", cell, `Writes out the picture ${text.slice(0, 60)}`);
  }
}

function brokenPicture(lint: Lint): void {
  const ignore = lint.context.selectors.ignore;
  for (const image of shownAll(lint.root, "img[src]", ignore)) {
    if (!(image instanceof HTMLImageElement) || !image.complete || image.naturalWidth > 0) continue;
    lint.report("data.broken-picture", image, `${image.src.slice(0, 60)} does not load`);
  }
  for (const fallback of shownAll(lint.root, '[data-slot="image-fallback"]', ignore))
    lint.report("data.broken-picture", fallback, "A picture did not load");
}

export const DATA_RULES: Readonly<Record<string, Rule>> = {
  "identity.person-dot": personDot,
  "identity.dot-only": dotOnly,
  "data.key-value-table": keyValueTable,
  "data.thread-as-table": threadAsTable,
  "data.constant-column": constantColumn,
  "data.duplicate-column": duplicateColumn,
  "data.media-without-picture": mediaWithoutPicture,
  "data.gallery-without-pictures": galleryWithoutPictures,
  "data.picture-as-link": pictureAsLink,
  "data.broken-picture": brokenPicture,
};
