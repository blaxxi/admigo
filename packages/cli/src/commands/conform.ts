import { InstallerError } from "../errors.js";
import { resolve, join } from "node:path";
import { createJiti } from "jiti";
import { assertAdapterContract } from "@admigo/core/testing";
import type { AdapterContractHarness } from "@admigo/core/testing";
import { adapterFor, appDirectory, loadApp, savedReadPermission } from "../config/load.js";
import { assertRead } from "../sources/network.js";
import type { ReadPermission } from "../sources/load.js";
import { AdminError, createQuery } from "@admigo/core";
import type { DataAdapter } from "@admigo/core/adapter";
import type { ResourceDef } from "@admigo/core";

const ROUTE_KEYS = ["id", "uuid", "key", "slug", "code"];
const PROBE_PAGE = { kind: "offset", page: 1, perPage: 1 } as const;

function missing(error: unknown): boolean {
  return error instanceof AdminError && error.kind === "notFound";
}

async function opens(adapter: DataAdapter, resource: ResourceDef, id: unknown) {
  if (typeof id !== "string" && typeof id !== "number") return false;
  return adapter.get(resource, id).then(
    () => true,
    (error: unknown) => {
      if (missing(error)) return false;
      throw error;
    },
  );
}

async function routeKeyProblem(
  adapter: DataAdapter,
  resource: ResourceDef,
): Promise<string | undefined> {
  const { items } = await adapter.list(resource, createQuery({ page: PROBE_PAGE }));
  const [row] = items;
  if (row === undefined) return undefined;
  const id = row[resource.idField];
  if (await opens(adapter, resource, id)) return undefined;
  for (const name of ROUTE_KEYS.filter((key) => key !== resource.idField && key in row))
    if (await opens(adapter, resource, row[name]))
      return `${resource.name}: GET ${resource.path}/${String(id)} answers 404 for an id from the list; the item route is keyed by "${name}". Set idField: "${name}" in the override for ${resource.name}.`;
  return `${resource.name}: GET ${resource.path}/${String(id)} answers 404 for an id from the list, and no other key of the row opens it. Check the item route's key and set idField in the override for ${resource.name}.`;
}

function probed(resource: ResourceDef): boolean {
  const { list, get } = resource.operations;
  return list && get && !resource.path.includes("{") && resource.key === undefined;
}

type ContractFixture = Omit<AdapterContractHarness, "adapter" | "resource" | "mode"> & {
  resource: string;
};

export async function conform(
  url: string,
  options: ReadPermission & { cwd?: string; dir?: string; fixture?: string },
  io: { log?: (message: string) => void } = {},
) {
  const cwd = options.cwd ?? process.cwd();
  const directory = await appDirectory(cwd, options.dir);
  const app = await loadApp(directory);
  const permission = {
    ...(await savedReadPermission(directory, options)),
    allowRead: true,
    origin: new URL(url).origin,
  };
  assertRead(url, permission);
  if (!options.fixture)
    throw new InstallerError(
      "fixture_required",
      "Conformance needs known records, missingId and expected queries. Pass --fixture ./contract.ts exporting fixtures; the core kit checks pagination and declared capabilities without writes.",
    );
  app.resolved = { ...app.resolved, dataSource: { ...app.resolved.dataSource, baseUrl: url } };
  const jiti = createJiti(join(directory, "package.json"), { moduleCache: false, fsCache: false });
  const { fixtures } = await jiti.import<{ fixtures: ContractFixture[] }>(
    resolve(cwd, options.fixture),
  );
  if (!Array.isArray(fixtures) || fixtures.length === 0)
    throw new InstallerError(
      "invalid_fixture",
      "Fixture module must export a nonempty fixtures array",
    );
  const adapter = await adapterFor(app, permission);
  const log = io.log ?? console.log;
  const problems: string[] = [];
  for (const resource of app.resolved.resources.filter(probed)) {
    const problem = await routeKeyProblem(adapter, resource);
    if (problem !== undefined) problems.push(problem);
    log(problem ?? `${resource.name}: list ids open on the item route`);
  }
  if (problems.length > 0)
    throw new InstallerError(
      "contract_failed",
      problems.length === 1
        ? "A resource cannot open its list rows; see the message above."
        : `${problems.length} resources cannot open their list rows; see the messages above.`,
      { diagnostics: problems },
    );
  for (const fixture of fixtures) {
    const resource = app.resolved.resources.find((resource) => resource.name === fixture.resource);
    if (!resource)
      throw new InstallerError(
        "invalid_fixture",
        "Fixture resource is not present in the app configuration.",
      );
    await assertAdapterContract({ ...fixture, adapter, resource, mode: "readOnly" });
    log(`${resource.name}: read-only adapter contract passed`);
  }
}
