import { fileURLToPath } from "node:url";
import { defaults, init } from "@admigo/cli/operations";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const DIRECTORY = "examples/teamflow/admin";
const API_PATH = "/rest";
const ADMIN_URL = "http://localhost:5174";

const preset = defaults(DIRECTORY, API_PATH);

await init(
  {
    cwd: ROOT,
    dir: DIRECTORY,
    refresh: true,
    yes: true,
    install: false,
    source: "postgrest",
    input: "packages/core/test/fixtures/teamflow.postgrest.json",
    baseUrl: API_PATH,
    recipe: "./examples/teamflow/admin/scripts/recipe.ts",
    answers: {
      audience: "Teamflow members managing projects, tasks and invitations",
      auth: "bearer",
      tenancy: "Each organization sees only its own rows, scoped by organization_id",
      defaults: { ...preset.defaults, url: ADMIN_URL },
    },
  },
  { log: (line) => process.stderr.write(`${line}\n`) },
);
