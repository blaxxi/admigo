import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { versions } from "../src/version.js";

const exec = promisify(execFile);
const bin = fileURLToPath(new URL("../dist/bin.mjs", import.meta.url));
it("should_print_version_when_version_flag_is_passed", async () => {
  const { stdout } = await exec(process.execPath, [bin, "--version"]);
  expect(stdout.trim()).toBe(versions.cli);
});
it("should_name_the_cli_when_root_help_is_requested", async () => {
  const { stdout, stderr } = await exec(process.execPath, [bin, "--help"]);
  expect(stdout + stderr).toContain("USAGE admigo");
  expect(stdout + stderr).not.toContain(bin);
});
