import { readFile } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";
import { resolveConfig } from "prettier";
import type { Options } from "prettier";

export function isInside(root: string, path: string): boolean {
  const value = relative(root, path);
  return value !== ".." && !value.startsWith(`..${sep}`) && !isAbsolute(value);
}

export async function optionalText(path: string): Promise<string | undefined> {
  return readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return undefined;
    throw error;
  });
}

export async function formattingFor(path: string, fallback: Options = {}): Promise<Options> {
  const own = await resolveConfig(path);
  return {
    ...(own === null ? fallback : {}),
    ...(await resolveConfig(path, { editorconfig: true })),
  };
}
