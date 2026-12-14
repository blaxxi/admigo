import { fileURLToPath } from "node:url";
import { build } from "vite";

const ENTRY = fileURLToPath(new URL("in-page/index.ts", import.meta.url));

let bundle: Promise<string> | undefined;

async function buildBundle(): Promise<string> {
  const output = await build({
    configFile: false,
    logLevel: "silent",
    publicDir: false,
    root: fileURLToPath(new URL(".", import.meta.url)),
    build: {
      write: false,
      minify: false,
      lib: {
        entry: ENTRY,
        formats: ["iife"],
        name: "AdmigoVisualLint",
        fileName: () => "visual-lint.js",
      },
    },
  });
  const [first] = Array.isArray(output) ? output : [output];
  if (first === undefined || !("output" in first))
    throw new Error("The visual lint bundle did not build.");
  const [chunk] = first.output;
  if (chunk === undefined || chunk.type !== "chunk")
    throw new Error("The visual lint bundle has no script chunk.");
  return chunk.code;
}

export function checkerScript(): Promise<string> {
  bundle ??= buildBundle();
  return bundle;
}
