import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { init } from "../src/commands/init.js";
import { conform } from "../src/commands/conform.js";
import { metadataText } from "../src/generation/render.js";

async function runConform(routeKey: "id" | "slug") {
  const directory = await mkdtemp(join(tmpdir(), "admigo-contract-"));
  const records = [
    { id: 1, slug: "first", name: "First" },
    { id: 2, slug: "second", name: "Second" },
  ];
  const methods: string[] = [];
  const server = createServer((request, response) => {
    methods.push(request.method ?? "");
    const url = new URL(request.url ?? "/", "http://localhost");
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/items") {
      const perPage = Number(url.searchParams.get("per_page") ?? 25);
      const start = (Number(url.searchParams.get("page") ?? 1) - 1) * perPage;
      response.end(
        JSON.stringify({ data: records.slice(start, start + perPage), total: records.length }),
      );
    } else {
      const record = records.find(
        (record) => String(record[routeKey]) === url.pathname.split("/").at(-1),
      );
      response.statusCode = record ? 200 : 404;
      response.end(JSON.stringify(record ? { data: record } : { message: "Not found" }));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing address");
    const url = `http://127.0.0.1:${address.port}`;
    const app = await init(
      { cwd: directory, yes: true, install: false, baseUrl: url },
      { log: () => {} },
    );
    await writeFile(
      join(app.directory, "src/admin.generated.ts"),
      await metadataText({
        version: 1,
        dataSource: { kind: "rest", baseUrl: url },
        operations: [],
        resources: [
          {
            name: "items",
            label: "Items",
            path: "/items",
            idField: "id",
            source: "manual",
            origin: "manual",
            search: false,
            fields: [
              {
                name: "id",
                type: "integer",
                label: "ID",
                required: true,
                readOnly: true,
                nullable: false,
                sortable: false,
                filterOps: [],
              },
              {
                name: "slug",
                type: "string",
                label: "Slug",
                required: true,
                readOnly: true,
                nullable: false,
                sortable: false,
                filterOps: [],
              },
              {
                name: "name",
                type: "string",
                label: "Name",
                required: true,
                readOnly: true,
                nullable: false,
                sortable: false,
                filterOps: [],
              },
            ],
            operations: { list: true, get: true, create: false, update: false, delete: false },
          },
        ],
      }),
    );
    const path = join(app.directory, "src/admin.config.ts");
    const config = await readFile(path, "utf8");
    await writeFile(
      path,
      config.replace(
        'mapping: "generic"',
        'mapping: { filter: { param: "{field}", ops: {}, opStyle: "suffix", arraySeparator: "," }, sort: { param: "sort", descPrefix: "-", separator: "," }, page: { kind: "offset", pageParam: "page", perPageParam: "per_page" }, response: { itemsPath: "data", totalPath: "total", itemEnvelope: { key: "data", siblings: [] } } }',
      ),
    );
    const fixture = join(directory, "contract.ts");
    await writeFile(
      fixture,
      `export const fixtures = [{ resource: "items", records: ${JSON.stringify(records)}, missingId: 999, mode: "fixture", writes: { create: { name: "Must not be sent" } } }];`,
    );
    const log: string[] = [];
    const outcome = await conform(
      url,
      { cwd: app.directory, fixture },
      { log: (message) => log.push(message) },
    ).then(
      () => undefined,
      (error: unknown) => error,
    );
    return { log, methods, outcome };
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await rm(directory, { recursive: true, force: true });
  }
}

it("should_run_read_only_contracts_when_live_fixtures_are_supplied", async () => {
  const { log, methods, outcome } = await runConform("id");

  expect(outcome).toBeUndefined();
  expect(log).toEqual([
    "items: list ids open on the item route",
    "items: read-only adapter contract passed",
  ]);
  expect(methods.length).toBeGreaterThan(4);
  expect(new Set(methods)).toEqual(new Set(["GET"]));
});

it("should_report_list_ids_that_the_item_route_does_not_open", async () => {
  const { log, outcome } = await runConform("slug");

  expect(outcome).toMatchObject({ code: "contract_failed" });
  expect(log[0]).toBe(
    'items: GET /items/1 answers 404 for an id from the list; the item route is keyed by "slug". Set idField: "slug" in the override for items.',
  );
});
