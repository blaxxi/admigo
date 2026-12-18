import { fileURLToPath } from "node:url";
import { defaults, init } from "@admigo/cli/operations";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const DIRECTORY = "examples/fleetwatch/admin";
const API_PATH = "/graphql";
const ADMIN_URL = "http://localhost:5176";

const preset = defaults(DIRECTORY, API_PATH);

await init(
  {
    cwd: ROOT,
    dir: DIRECTORY,
    refresh: true,
    yes: true,
    install: false,
    source: "graphql",
    input: "packages/core/test/fixtures/fleetwatch.graphql",
    baseUrl: API_PATH,
    recipe: "./examples/fleetwatch/admin/scripts/recipe.ts",
    answers: {
      audience: "Fleet operations staff dispatching trips and tracking vehicles",
      auth: "oidc",
      defaults: { ...preset.defaults, url: ADMIN_URL, currency: "EUR" },
    },
  },
  { log: (line) => process.stderr.write(`${line}\n`) },
);
