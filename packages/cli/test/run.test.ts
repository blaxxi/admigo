import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const exec = promisify(execFile);
const bin = fileURLToPath(new URL("../dist/bin.mjs", import.meta.url));
it("should_print_named_usage_when_subcommand_help_is_requested", async () => {
  const { stdout, stderr } = await exec(process.execPath, [bin, "init", "--help"]);
  expect(stdout + stderr).toContain("admigo init");
  expect(stdout + stderr).not.toContain(bin);
});
it("should_print_message_without_stack_when_init_fails", async () => {
  const result = await exec(process.execPath, [bin, "init", "--yes", "--source", "wrong"]).catch(
    (error: { stdout: string; stderr: string; code: number }) => error,
  );
  expect(result.stderr).not.toMatch(/at .*\\.(?:m?js|ts):/);
  expect(result.stderr).not.toContain("ZodError");
  expect(result.stderr).toContain("source");
});
it("should_explain_noninteractive_consent_when_probe_help_is_requested", async () => {
  const { stdout, stderr } = await exec(process.execPath, [bin, "probe", "--help"]);
  expect(stdout + stderr).toMatch(/never prompt/i);
});
it("should_accept_client_when_skill_help_is_requested", async () => {
  const { stdout, stderr } = await exec(process.execPath, [bin, "skill", "install", "--help"]);
  expect(stdout + stderr).toContain("--client");
});
it("should_print_violations_with_fixes_and_fail_when_check_ui_finds_problems", async () => {
  const server = createServer((_request, response) => {
    response.setHeader("content-type", "text/html");
    response.end(
      '<!doctype html><html lang="en" data-app-ready="true"><head><title>Orders</title></head><body><main><button style="height:44px">Save</button></main></body></html>',
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("Missing address");
  const { port } = address;
  try {
    const result = await exec(process.execPath, [
      bin,
      "check",
      "ui",
      `http://127.0.0.1:${port}`,
      "--routes",
      "/",
      "--viewports",
      "1280x800",
      "--schemes",
      "light",
      "--rules",
      "scale.control",
      "--strict",
    ]).catch((error: { stdout: string; stderr: string; code: number }) => error);
    expect("code" in result ? result.code : 0).toBe(1);
    expect(result.stdout).toMatch(/scale\.control \(\d+\)/);
    expect(result.stdout).toContain("Fix: Keep controls 28–32px high");
  } finally {
    server.close();
  }
});
