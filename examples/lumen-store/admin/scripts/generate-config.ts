import { fileURLToPath } from "node:url";
import { defaults, init } from "@admigo/cli/operations";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const DIRECTORY = "examples/lumen-store/admin";
const API_URL = "http://localhost:8080/api";
const ADMIN_URL = "http://localhost:5173";

const preset = defaults(DIRECTORY, API_URL);

await init(
    {
        cwd: ROOT,
        dir: DIRECTORY,
        refresh: true,
        yes: true,
        install: false,
        source: "openapi",
        input: "packages/core/test/fixtures/lumen-store.openapi.json",
        baseUrl: API_URL,
        answers: {
            audience: "Lumen Store staff managing orders, products and customers",
            auth: "cookie",
            defaults: { ...preset.defaults, url: ADMIN_URL },
        },
    },
    { log: (line) => process.stderr.write(`${line}\n`) },
);
