import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type DeferWrite = (path: string, text: string) => void;

const LAUNCHER = "node_modules/.bin/admigo.cmd";
const WAIT_MS = 200;

const AFTER_EXIT = `
const [pid, path, text] = process.argv.slice(1);
const alive = () => { try { process.kill(Number(pid), 0); return true; } catch { return false; } };
const write = () => require("node:fs").writeFileSync(path, Buffer.from(text, "base64"));
const wait = () => (alive() ? setTimeout(wait, ${String(WAIT_MS)}) : write());
wait();
`;

export function writeAfterExitOf(pid: number): DeferWrite {
  return (path, text) => {
    spawn(
      process.execPath,
      ["-e", AFTER_EXIT, String(pid), path, Buffer.from(text).toString("base64")],
      { detached: true, stdio: "ignore", windowsHide: true },
    ).unref();
  };
}

export const writeAfterExit: DeferWrite = (path, text) =>
  writeAfterExitOf(process.ppid)(path, text);

export async function holdLaunchers(
  directories: readonly string[],
  platform: NodeJS.Platform,
  defer: DeferWrite,
): Promise<(installed: boolean) => Promise<void>> {
  if (platform !== "win32") return async () => {};
  const paths = [...new Set(directories.map((directory) => join(directory, LAUNCHER)))];
  const held = (
    await Promise.all(
      paths.map(async (path) => {
        const text = await readFile(path, "utf8").catch(() => undefined);
        return text === undefined ? [] : [{ path, text }];
      }),
    )
  ).flat();
  return async (installed) => {
    for (const { path, text } of held) {
      const next = await readFile(path, "utf8").catch(() => undefined);
      if (next === text) continue;
      await writeFile(path, text);
      if (installed && next !== undefined) defer(path, next);
    }
  };
}
