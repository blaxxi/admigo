import { required } from "./fixture.js";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "tsdown";
import { expect, it } from "vitest";
import { ENDPOINT, REGION_RECORDS, SDL, graphqlFixture } from "./fixture.js";

it("should_run_bundle_when_node_globals_are_unavailable", async () => {
  const directory = await mkdtemp(join(tmpdir(), "admigo-graphql-browser-"));
  try {
    await build({
      config: false,
      entry: { browser: fileURLToPath(new URL("../../src/graphql/index.ts", import.meta.url)) },
      outDir: directory,
      platform: "browser",
      format: "iife",
      globalName: "AdmigoGraphql",
      noExternal: [/./],
      dts: false,
      logLevel: "silent",
      outExtensions: () => ({ js: ".js" }),
    });
    const files = (await readdir(directory)).filter((file) => /\.c?js$/.test(file));
    expect(files).toHaveLength(1);
    const code = await readFile(join(directory, required(files[0])), "utf8");
    const context = {
      AdmigoGraphql: undefined,
      URL,
      URLSearchParams,
      FormData,
      Headers,
      Request,
      Response,
      TextEncoder,
      TextDecoder,
      AbortSignal,
      AbortController,
      btoa,
    };
    const api: typeof import("../../src/graphql/index.js") = runInNewContext(
      `${code}; AdmigoGraphql`,
      context,
    );
    const generated = api.introspectGraphql(SDL, { endpoint: ENDPOINT });
    const adapter = api.createGraphqlAdapter(generated.config, {
      metadata: JSON.parse(JSON.stringify(generated.metadata)),
      fetch: graphqlFixture().fetch,
    });
    expect(
      await adapter.get(
        required(generated.config.resources.find((r) => r.name === "regions")),
        "r1",
      ),
    ).toEqual(REGION_RECORDS[0]);
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}, 30_000);
