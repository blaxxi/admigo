import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import { defaults } from "../src/interview/state.js";
import type { Installation } from "../src/interview/state.js";
import type { Metadata } from "../src/sources/load.js";
import { rangeOf, versions } from "../src/version.js";

const cleanups: (() => Promise<void>)[] = [];
export const quiet = { log: () => {} };

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

export async function createApp(
  options: {
    baseUrl?: string;
    auth?: Installation["auth"];
    source?: Installation["source"];
    resources?: Metadata["resources"];
  } = {},
) {
  const directory = await mkdtemp(join(tmpdir(), "admigo-doctor-"));
  cleanups.push(() => rm(directory, { recursive: true, force: true }));
  await mkdir(join(directory, "src"));
  await mkdir(join(directory, ".git"));
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify({
      name: "doctor-fixture",
      type: "module",
      dependencies: { "@admigo/core": rangeOf(versions.core), "@admigo/ui": rangeOf(versions.ui) },
    }),
  );
  const baseUrl = options.baseUrl ?? "http://localhost:8000";
  const installation = {
    ...defaults(".", baseUrl),
    ...(options.auth && { auth: options.auth }),
    ...(options.source && { source: options.source }),
  };
  await writeFile(
    join(directory, "src/admin.config.ts"),
    `export const installation = ${JSON.stringify(installation, null, 2)};\nexport const overrides = { exclude: ["internal"] };\nexport const restOptions = {};\n`,
  );
  await writeFile(join(directory, "src/admin.policy.ts"), "export const policy = {};\n");
  const generated: Metadata = {
    version: 1,
    dataSource: { kind: "rest", baseUrl },
    resources: options.resources ?? [],
    operations: [],
  };
  await writeFile(
    join(directory, "src/admin.generated.ts"),
    `export const generated = ${JSON.stringify(generated)};\n`,
  );
  return { directory, installation };
}

export async function installed(directory: string, name: string, version: string) {
  const path = join(directory, "node_modules", name);
  await mkdir(join(path, "dist"), { recursive: true });
  await writeFile(
    join(path, "package.json"),
    JSON.stringify({
      name,
      version,
      type: "module",
      exports: { ".": { import: "./dist/index.js" } },
    }),
  );
  await writeFile(
    join(path, "dist/index.js"),
    'throw new Error("Must not execute app packages");\n',
  );
}

export async function api(handler: (request: IncomingMessage, response: ServerResponse) => void) {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing address");
  return `http://127.0.0.1:${address.port}`;
}

export function resource(name: string, fields: string[]): Metadata["resources"][number] {
  return {
    name,
    label: name,
    path: `/${name}`,
    idField: "id",
    source: "openapi",
    origin: "openapi",
    fields: fields.map((name) => ({
      name,
      label: name,
      type: name === "id" ? "integer" : "string",
      required: true,
      readOnly: true,
      nullable: false,
      sortable: false,
      filterOps: [],
    })),
    operations: { list: true, get: true, create: false, update: false, delete: false },
  };
}

export const liveSpec = {
  openapi: "3.0.0",
  paths: Object.fromEntries(
    ["items", "audits"].flatMap((name) => [
      [`/${name}`, { get: { responses: {} } }],
      [
        `/${name}/{id}`,
        {
          get: {
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: { id: { type: "integer" }, name: { type: "string" } },
                    },
                  },
                },
              },
            },
          },
        },
      ],
    ]),
  ),
};
