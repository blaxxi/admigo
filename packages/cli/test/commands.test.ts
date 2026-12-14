import { init } from "../src/commands/init.js";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { createApp, input, project, quiet } from "./helpers.js";
import { doctor } from "../src/commands/doctor.js";
import { validate } from "../src/commands/validate.js";
import { probe } from "../src/commands/probe.js";

it("should_diagnose_offline_when_read_consent_is_absent", async () => {
  const cwd = await project();
  const { directory } = await createApp({ cwd });
  expect(await validate({ cwd: directory, skipSteiger: true }, quiet)).toEqual([]);
  const report = await doctor({ cwd: directory }, quiet);
  expect(report.lines.join("\n")).toContain("runtime");
  expect(report.lines.join("\n")).toContain("skipped");
});
it("should_refuse_probe_when_noninteractive_read_is_not_consented", async () => {
  await expect(probe("http://localhost:8080/products", { yes: true }, quiet)).rejects.toThrow(
    "consent",
  );
});

it("should_refuse_validation_when_steiger_is_not_installed", async () => {
  const cwd = await project();
  const { directory } = await createApp({ cwd });
  await expect(
    validate(
      { cwd: directory },
      {
        log: () => {},
        execute: async () => {
          throw new Error("must not execute");
        },
      },
    ),
  ).rejects.toThrow("not installed");
});

it("should_stay_offline_when_validation_runs_installed_binaries", async () => {
  const { createServer } = await import("node:http");
  const { mkdir, chmod, symlink } = await import("node:fs/promises");
  const { vi } = await import("vitest");
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url ?? "");
    response.setHeader("content-type", "application/json");
    response.end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No port");
    vi.stubEnv("npm_config_registry", `http://127.0.0.1:${address.port}`);
    const cwd = await project();
    const { directory } = await createApp({ cwd });
    const pkg = JSON.parse(await readFile(join(directory, "package.json"), "utf8")) as Record<
      string,
      unknown
    >;
    pkg.packageManager = "npm@11.13.0";
    await writeFile(join(directory, "package.json"), JSON.stringify(pkg));
    await mkdir(join(directory, "node_modules/steiger"), { recursive: true });
    await mkdir(join(directory, "node_modules/.bin"), { recursive: true });
    await writeFile(
      join(directory, "node_modules/steiger/package.json"),
      JSON.stringify({
        name: "steiger",
        version: "0.10.0",
        type: "module",
        exports: { ".": { import: "./index.js" } },
        bin: { steiger: "bin.js" },
      }),
    );
    await writeFile(join(directory, "node_modules/steiger/index.js"), "export {};\n");
    await writeFile(
      join(directory, "node_modules/steiger/bin.js"),
      "#!/usr/bin/env node\nprocess.exit(0);\n",
    );
    await chmod(join(directory, "node_modules/steiger/bin.js"), 0o755);
    await symlink("../steiger/bin.js", join(directory, "node_modules/.bin/steiger"));
    await validate({ cwd: directory }, quiet);
    expect(requests).toEqual([]);
  } finally {
    vi.unstubAllEnvs();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

it("should_infer_mapping_when_source_is_lumen", async () => {
  const cwd = await project();
  const { directory } = await init(
    { cwd, source: "openapi", input, yes: true, install: false },
    quiet,
  );
  expect(await validate({ cwd: directory, skipSteiger: true }, quiet)).toEqual([]);
});

it("should_reject_overrides_that_name_unknown_fields", async () => {
  const cwd = await project();
  const { directory } = await createApp({ cwd });
  const path = join(directory, "src/admin.config.ts");
  const source = await readFile(path, "utf8");
  await writeFile(
    path,
    source.replace(
      /export const overrides[^=]*=\s*\{/,
      (match) => `${match} resources: { products: { hiddenFields: ["ghost_field"] } },`,
    ),
  );

  await expect(validate({ cwd: directory, skipSteiger: true }, quiet)).rejects.toThrow(
    "Configuration has 1 issues",
  );
});

it("should_validate_a_fresh_install_of_a_scramble_spec_with_warnings_only", async () => {
  const cwd = await project();
  const spec = fileURLToPath(
    new URL("../../core/test/fixtures/scramble-namespaces.openapi.json", import.meta.url),
  );
  const planned: string[] = [];
  const { directory } = await init(
    { cwd, source: "openapi", input: spec, yes: true, install: false },
    { log: (line) => planned.push(line) },
  );
  const lines: string[] = [];

  const issues = await validate(
    { cwd: directory, skipSteiger: true },
    { log: (line) => lines.push(line) },
  );

  expect(issues.map((issue) => [issue.code, issue.severity])).toEqual([
    ["resource.noFields", "warning"],
  ]);
  expect(lines).toContain("Configuration valid");
  expect(lines.join("\n")).toContain("warning resource.noFields: resources.user-groups-users-ids");
  expect(planned).toContainEqual(expect.stringMatching(/^Report data, .*: daily-stats\.$/));
});
