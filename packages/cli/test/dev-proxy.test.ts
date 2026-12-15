import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, createServer as createViteServer } from "vite";
import type { ViteDevServer } from "vite";
import { afterEach, expect, it } from "vitest";

import { loopbackHost, signsProxyRequest } from "../templates/vite.config.js";

const TEMPLATE = fileURLToPath(new URL("../templates/vite.config.ts", import.meta.url));
const DEV_REQUEST = fileURLToPath(new URL("../templates/src/app/dev-request.ts", import.meta.url));
const MARKER = "x-admigo-dev";
const OWN = "localhost:5512";
const HERE = fileURLToPath(new URL(".", import.meta.url));
const PREFIX = "/api";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function backend(): Promise<{
  url: string;
  seen: IncomingHttpHeaders[];
  paths: string[];
}> {
  const seen: IncomingHttpHeaders[] = [];
  const paths: string[] = [];
  const server: Server = createServer((request, response) => {
    seen.push(request.headers);
    paths.push(request.url ?? "");
    response.writeHead(200, { "content-type": "application/json" });
    response.end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("No port");
  return { url: `http://127.0.0.1:${String(address.port)}`, seen, paths };
}

async function app(target: string, devProxy?: string, routes?: string): Promise<string> {
  const root = await mkdtemp(join(HERE, ".dev-proxy-"));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "vite.config.ts"), await readFile(TEMPLATE, "utf8"));
  await mkdir(join(root, "src/app"), { recursive: true });
  await writeFile(join(root, "src/app/dev-request.ts"), await readFile(DEV_REQUEST, "utf8"));
  process.env["VITE_API_URL"] = PREFIX;
  process.env["API_PROXY_TARGET"] = target;
  if (routes !== undefined) process.env["API_PROXY_ROUTES"] = routes;
  cleanups.push(async () => {
    delete process.env["VITE_API_URL"];
    delete process.env["API_PROXY_TARGET"];
    delete process.env["API_PROXY_ROUTES"];
  });
  await writeFile(join(root, "index.html"), "<!doctype html><title>app</title>");
  if (devProxy !== undefined) {
    await writeFile(join(root, "src/app/dev-proxy.ts"), devProxy);
  }
  return root;
}

async function serve(root: string): Promise<string> {
  const server: ViteDevServer = await createViteServer({
    root,
    configFile: join(root, "vite.config.ts"),
    logLevel: "silent",
    server: { port: 0, strictPort: true },
  });
  await server.listen();
  cleanups.push(() => server.close());
  const address = server.httpServer?.address();
  if (address === null || address === undefined || typeof address === "string") {
    throw new Error("No port");
  }
  return `http://localhost:${String(address.port)}`;
}

it("should_add_the_headers_of_the_dev_proxy_module_to_proxied_requests", async () => {
  const api = await backend();
  const root = await app(
    api.url,
    'export async function headers(): Promise<Record<string, string>> {\n  return { "X-Gateway-Assertion": "signed" };\n}\n',
  );
  const base = await serve(root);

  await fetch(`${base}${PREFIX}/members`, { headers: { [MARKER]: "1" } });
  await fetch(`${base}${PREFIX}/members`);

  expect(api.seen[0]?.["x-gateway-assertion"]).toBe("signed");
  expect(api.seen[0]?.[MARKER]).toBeUndefined();
  expect(api.seen[1]?.["x-gateway-assertion"]).toBeUndefined();
});

it("should_proxy_unchanged_when_the_app_has_no_dev_proxy_module", async () => {
  const api = await backend();
  const base = await serve(await app(api.url));

  const response = await fetch(`${base}${PREFIX}/members`);

  expect(response.status).toBe(200);
  expect(api.seen).toHaveLength(1);
  expect(api.seen[0]?.["x-gateway-assertion"]).toBeUndefined();
});

it("should_forward_the_backend_root_routes_to_the_api_origin", async () => {
  const api = await backend();
  const base = await serve(await app(`${api.url}${PREFIX}`, undefined, "/login,/sanctum"));

  await fetch(`${base}/sanctum/csrf-cookie`);
  await fetch(`${base}/login`, { method: "POST" });
  await fetch(`${base}${PREFIX}/me`);

  expect(api.paths).toEqual(["/sanctum/csrf-cookie", "/login", "/api/me"]);
});

function request(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  return { host: OWN, [MARKER]: "1", ...headers };
}

it("should_mark_the_requests_with_the_header_the_dev_server_checks", async () => {
  const config = await readFile(TEMPLATE, "utf8");
  const client = await readFile(DEV_REQUEST, "utf8");
  expect(config).toContain(`DEV_REQUEST_HEADER = "${MARKER}"`);
  expect(client).toContain(`DEV_REQUEST_HEADER = "${MARKER}"`);
});

it("should_sign_a_same_origin_request_of_the_app_client", () => {
  expect(signsProxyRequest(request({}))).toBe(true);
  expect(
    signsProxyRequest(request({ "sec-fetch-site": "same-origin", origin: `http://${OWN}` })),
  ).toBe(true);
});

it.each([
  ["a cross-site fetch", { "sec-fetch-site": "cross-site" }],
  ["a same-site fetch from another port", { "sec-fetch-site": "same-site" }],
  ["another origin", { origin: "http://localhost:3000" }],
  ["a rebound host name", { host: "attacker.test:5512", origin: "http://attacker.test:5512" }],
  ["no marker", { [MARKER]: undefined }],
  ["a wrong marker", { [MARKER]: "yes" }],
  ["no host", { host: undefined }],
])("should_not_sign_%s", (_, headers) => {
  expect(signsProxyRequest(request(headers))).toBe(false);
});

it.each([
  [undefined, true],
  ["localhost", true],
  ["127.0.0.1", true],
  ["::1", true],
  [true, false],
  ["0.0.0.0", false],
  ["192.168.1.20", false],
])("should_treat_server_host_%s_as_loopback_%s", (host, loopback) => {
  expect(loopbackHost(host)).toBe(loopback);
});

it("should_leave_the_marker_out_of_a_production_build", async () => {
  const root = await mkdtemp(join(HERE, ".dev-request-"));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "src/app"), { recursive: true });
  await writeFile(join(root, "src/app/dev-request.ts"), await readFile(DEV_REQUEST, "utf8"));
  await writeFile(
    join(root, "src/main.ts"),
    'import { devFetch, devRequestHeaders } from "./app/dev-request";\nconsole.log(devRequestHeaders(), devFetch);\n',
  );
  await writeFile(join(root, "index.html"), '<script type="module" src="/src/main.ts"></script>');
  const environment = process.env["NODE_ENV"];
  process.env["VITE_API_URL"] = PREFIX;
  process.env["NODE_ENV"] = "production";
  cleanups.push(async () => {
    delete process.env["VITE_API_URL"];
    process.env["NODE_ENV"] = environment;
  });
  await build({ root, configFile: false, logLevel: "silent", mode: "production" });
  const assets = await readdir(join(root, "dist/assets"));
  const code = (
    await Promise.all(assets.map((file) => readFile(join(root, "dist/assets", file), "utf8")))
  ).join("");
  expect(code).not.toContain(MARKER);
  expect(code.length).toBeGreaterThan(0);
});
