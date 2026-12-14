import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import pkg from "../../package.json" with { type: "json" };

it("should_omit_graphql_installation_when_consumers_only_use_rest", () => {
  expect(Object.hasOwn(pkg.dependencies, "graphql")).toBe(false);
  expect(pkg.peerDependencies).toMatchObject({ graphql: "^16.15.0" });
  expect(pkg.peerDependenciesMeta).toMatchObject({ graphql: { optional: true } });
});

it("should_load_other_entries_when_graphql_is_unavailable", () => {
  const entries = Object.keys(pkg.exports)
    .filter((entry) => entry !== "./graphql")
    .map((entry) => entry.replace(/^\./, pkg.name));
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `
        import assert from "node:assert/strict";
        import { registerHooks } from "node:module";
        registerHooks({ resolve(specifier, context, next) {
          if (specifier === "graphql" || specifier.startsWith("graphql/"))
            throw new Error("GraphQL unavailable");
          return next(specifier, context);
        }});
        for (const entry of ${JSON.stringify(entries)}) await import(entry);
        await assert.rejects(import("@admigo/core/graphql"), /GraphQL unavailable/);
      `,
    ],
    {
      cwd: fileURLToPath(new URL("../../", import.meta.url)),
      encoding: "utf8",
      timeout: 10_000,
    },
  );
  expect(result.status, result.stderr).toBe(0);
});

it("should_fail_when_configured_fleetwatch_is_unreachable", () => {
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL("../../../../node_modules/vitest/vitest.mjs", import.meta.url)),
      "run",
      "packages/core/test/graphql/fleetwatch.integration.test.ts",
      "--maxWorkers=1",
    ],
    {
      cwd: fileURLToPath(new URL("../../../../", import.meta.url)),
      env: { ...process.env, FLEETWATCH_URL: "http://127.0.0.1:1" },
      encoding: "utf8",
      timeout: 20_000,
    },
  );
  expect(result.status).not.toBe(0);
  expect(result.stdout + result.stderr).toContain("Configured Fleetwatch endpoint is unreachable");
}, 25_000);
