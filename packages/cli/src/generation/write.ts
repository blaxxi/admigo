import { InstallerError } from "../errors.js";
import { mkdir, readdir, readFile, rename, writeFile, rm, stat } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { createTwoFilesPatch } from "diff";
import type { FileWriter } from "./changes.js";
import { exists } from "../project/detect.js";

export async function assertEmpty(directory: string, keep: readonly string[] = []) {
  const kept = new Set(keep.map((path) => relative(directory, path)));
  const entries = (await exists(directory)) ? await readdir(directory) : [];
  if (entries.some((entry) => !kept.has(entry)))
    throw new InstallerError(
      "directory_not_empty",
      "The directory is not empty. Choose --dir or use --refresh on an existing Admigo app.",
      {
        message: `${directory} is not empty. Choose --dir or use --refresh on an existing Admigo app.`,
      },
    );
}

export async function writeApp(
  directory: string,
  files: Record<string, string>,
  writer?: FileWriter,
  keep: readonly string[] = [],
) {
  await assertEmpty(directory, keep);
  for (const [file, text] of Object.entries(files)) {
    const path = join(directory, file);
    if (keep.includes(path)) continue;
    if (writer) {
      await writer(path, text);
      continue;
    }
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text, { flag: "wx" });
  }
}

export async function replaceGenerated(
  directory: string,
  file: string,
  text: string,
  writer?: FileWriter,
): Promise<string> {
  const path = join(directory, file);
  const before = (await exists(path)) ? await readFile(path, "utf8") : "";
  if (writer) {
    await writer(path, text);
    return before === text ? "" : createTwoFilesPatch(file, file, before, text);
  }
  if (before === text) return "";
  const patch = createTwoFilesPatch(file, file, before, text);
  const temporary = `${path}.${process.pid}.tmp`;
  try {
    const mode = await stat(path)
      .then((value) => value.mode & 0o777)
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return undefined;
      });
    await writeFile(temporary, text, { flag: "wx", mode });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
  return patch;
}
