import { relative } from "node:path";
import process from "node:process";

const IGNORE = "--ignore-path .gitignore --ignore-path .prettierignore";

function paths(files) {
  return files.map((file) => JSON.stringify(relative(process.cwd(), file))).join(" ");
}

function prettier(files) {
  return `prettier ${IGNORE} --ignore-unknown --write ${paths(files)}`;
}

export default {
  "*.{ts,tsx,js,mjs}": (files) => [
    `eslint --max-warnings 0 --no-warn-ignored --fix ${paths(files)}`,
    prettier(files),
  ],
  "*.{json,css,md,yaml,yml,html}": (files) => prettier(files),
};
