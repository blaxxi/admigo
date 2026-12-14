import { mkdtemp, realpath, readFile, readdir, rm, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, dirname, join, delimiter } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { z } from "zod";
import { chromium } from "playwright";
import type { Browser, Page } from "playwright";
import { parse as parseToml } from "smol-toml";
import { stringify } from "yaml";
import { x } from "tinyexec";
import { commandFor } from "../src/project/manager.js";
import { defaults } from "../src/interview/state.js";
import type { Manager } from "../src/project/manager.js";

const root = fileURLToPath(new URL("../../..", import.meta.url));
let directory: string;
const packages: Record<string, string> = {};
const managerBins: Partial<Record<Manager, string>> = {};
const selected = process.env.ADMIGO_E2E_MANAGER;
const matrix = (["pnpm", "npm", "yarn", "yarn@berry", "bun"] as const).filter(
  (manager) => !selected || selected.split(",").includes(manager),
);
function environment(manager: Manager) {
  return {
    ...process.env,
    CI: "true",
    YARN_ENABLE_IMMUTABLE_INSTALLS: "false",
    PATH: [managerBins[manager], process.env.PATH].filter(Boolean).join(delimiter),
  };
}

async function execute(
  manager: Manager,
  cwd: string,
  action: Parameters<typeof commandFor>[1],
  args: string[],
) {
  const command = commandFor(manager, action, args);
  console.log(`${manager}: ${action} ${args[0] ?? ""}`);
  const result = await x(command.command, command.args, {
    nodeOptions: { cwd, env: environment(manager) },
    timeout: 600000,
  });
  if (result.exitCode !== 0)
    throw new Error(
      `${command.command} ${command.args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`,
    );
  return result;
}

beforeAll(async () => {
  directory = await realpath(await mkdtemp(join(tmpdir(), "admigo-install-")));
  for (const name of ["core", "ui", "cli", "create-admigo", "mcp"]) {
    await execute("pnpm", join(root, "packages", name), "agent", [
      "pack",
      "--pack-destination",
      directory,
    ]);
    const manifest = JSON.parse(
      await readFile(join(root, "packages", name, "package.json"), "utf8"),
    ) as { name: string; version: string };
    const filename = (await readdir(directory)).find(
      (file) =>
        file === `${manifest.name.replace("@", "").replace("/", "-")}-${manifest.version}.tgz`,
    );
    if (!filename) throw new Error(`Missing tarball for ${name}`);
    packages[name === "create-admigo" ? name : `@admigo/${name}`] =
      `file:${join(directory, filename).replaceAll("\\", "/")}`;
  }
  for (const manager of matrix.filter((name) => name.startsWith("yarn"))) {
    const path = join(directory, `runner-${manager}`);
    await mkdir(path);
    await execute("npm", path, "install", [
      "--prefix",
      path,
      "--no-audit",
      "--no-fund",
      manager === "yarn" ? "yarn@1.22.22" : "@yarnpkg/cli-dist@4.18.1",
    ]);
    managerBins[manager] = join(path, "node_modules/.bin");
  }
});
afterAll(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

const COLD_DEV_SERVER_MS = 120000;

async function openOnColdDevServer(page: Page, url: string) {
  await page.goto(url, { waitUntil: "commit", timeout: COLD_DEV_SERVER_MS });
  await page
    .getByRole("heading", { level: 1, name: /^Sign in/ })
    .waitFor({ timeout: COLD_DEV_SERVER_MS });
}

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test port");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

async function stopServer(server: ReturnType<typeof x>) {
  if (process.platform === "win32" && server.pid) {
    await x(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `$ErrorActionPreference = 'Stop'
$tree = @(${server.pid})
$running = Get-CimInstance Win32_Process
for ($i = 0; $i -lt $tree.Count; $i++) {
  $tree += @($running | Where-Object { $_.ParentProcessId -eq $tree[$i] } | Select-Object -ExpandProperty ProcessId)
}
$processes = @($tree | ForEach-Object {
  $process = Get-Process -Id $_ -ErrorAction SilentlyContinue
  if ($process) {
    $null = $process.Handle
    $process
  }
})
if ($processes.Count) {
  taskkill /pid ${server.pid} /T /F
  if ($LASTEXITCODE -ne 0) { throw 'Could not stop the dev server process tree' }
  foreach ($process in $processes) {
    if (-not $process.WaitForExit(10000)) { throw 'Dev server process did not exit' }
    $process.Dispose()
  }
}`,
      ],
      { throwOnError: true },
    );
  } else if (server.pid) {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      server.kill("SIGTERM");
    }
  }
}

async function expectServerStarts(
  manager: Manager,
  project: string,
  config: { command: string; args: string[]; env: Record<string, string> },
) {
  const transport = new StdioClientTransport({
    ...config,
    cwd: directory,
    env: {
      ...Object.fromEntries(
        Object.entries(environment(manager)).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      ),
      ...config.env,
    },
    stderr: "pipe",
  });
  const messages: string[] = [];
  transport.stderr?.on("data", (chunk: Buffer) => messages.push(chunk.toString()));
  const client = new Client({ name: "packaged-install", version: "1" });
  try {
    await client.connect(transport);
    expect((await client.listTools()).tools.map((tool) => tool.name)).toContain("plan");
    expect(await client.callTool({ name: "detect_project", arguments: {} })).toHaveProperty(
      "structuredContent.result.root",
      await realpath(project),
    );
  } catch (error) {
    throw new Error(`MCP startup failed: ${messages.join("")}`, { cause: error });
  } finally {
    await client.close();
    await transport.close();
  }
}

it.skipIf(selected !== undefined && !selected.split(",").includes("pnpm"))(
  "should_start_packed_tools_when_only_declared_dependencies_are_installed",
  async () => {
    const project = join(directory, "standalone");
    await mkdir(project);
    await writeFile(
      join(project, "package.json"),
      JSON.stringify({
        private: true,
        packageManager: "pnpm@12.18.0",
        dependencies: {
          "@admigo/cli": packages["@admigo/cli"],
          "@admigo/mcp": packages["@admigo/mcp"],
          "create-admigo": packages["create-admigo"],
        },
      }),
    );
    await writeFile(
      join(project, "pnpm-workspace.yaml"),
      stringify({
        overrides: {
          "@admigo/core": packages["@admigo/core"],
          "@admigo/cli": packages["@admigo/cli"],
        },
        allowBuilds: { esbuild: false },
      }),
    );
    await execute("pnpm", project, "install", []);
    expect(
      (await readdir(join(project, "node_modules/.pnpm"))).filter((entry) =>
        entry.startsWith("@admigo+ui"),
      ),
    ).toEqual([]);
    for (const tool of ["admigo", "create-admigo"]) {
      const result = await execute("pnpm", project, "execute-local", [tool, "--help"]);
      expect(result.stdout).toContain("USAGE");
    }
    const listing = await execute("pnpm", project, "execute-local", [
      "admigo",
      "components",
      "--json",
    ]);
    expect(JSON.parse(listing.stdout)).toHaveProperty("components.0.name");
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [join(project, "node_modules/@admigo/mcp/dist/bin.mjs"), "--cwd", project],
      cwd: project,
      stderr: "pipe",
    });
    const messages: string[] = [];
    transport.stderr?.on("data", (chunk: Buffer) => messages.push(chunk.toString()));
    const client = new Client({ name: "packaged-standalone", version: "1" });
    try {
      await client.connect(transport);
      expect((await client.listTools()).tools.map((tool) => tool.name)).toContain(
        "list_components",
      );
      expect(await client.callTool({ name: "list_components", arguments: {} })).toHaveProperty(
        "structuredContent.ok",
        true,
      );
    } catch (error) {
      throw new Error(`MCP startup failed: ${messages.join("")}`, { cause: error });
    } finally {
      await client.close();
      await transport.close();
    }
    await rm(project, { recursive: true, force: true });
  },
);

function npxArgs(name: string, bin: string, args: string[]) {
  return ["--yes", "--package", packages[name]!.slice("file:".length), bin, ...args];
}

it("should_run_packed_cli_through_npx_when_only_its_tarball_is_given", async () => {
  const project = join(directory, "npx-bootstrap");
  await mkdir(project);
  const version = await execute(
    "npm",
    project,
    "execute",
    npxArgs("@admigo/cli", "admigo", ["--version"]),
  );
  expect(version.stdout.trim().split("\n").at(-1)).toMatch(/^\d+\.\d+\.\d+/);
  await rm(project, { recursive: true, force: true });
});

it("should_create_an_app_through_npx_when_only_the_create_admigo_tarball_is_given", async () => {
  const project = join(directory, "npx-create");
  await mkdir(project);
  await execute(
    "npm",
    project,
    "execute",
    npxArgs("create-admigo", "create-admigo", [
      "--dir",
      "admin",
      "--source",
      "manual",
      "--base-url",
      "http://localhost:8080/api",
      "--no-install",
      "--yes",
    ]),
  );
  expect(await readFile(join(project, "admin/src/app/layout.tsx"), "utf8")).toContain("<Header");
  await rm(project, { recursive: true, force: true });
});

it("should_plan_an_app_through_npx_when_only_the_mcp_tarball_is_given", async () => {
  const project = join(directory, "npx-mcp");
  await mkdir(join(project, ".git"), { recursive: true });
  const command = commandFor(
    "npm",
    "execute",
    npxArgs("@admigo/mcp", "admigo-mcp", ["--cwd", project]),
  );
  const transport = new StdioClientTransport({
    ...command,
    cwd: project,
    env: Object.fromEntries(
      Object.entries(environment("npm")).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    ),
    stderr: "pipe",
  });
  const messages: string[] = [];
  transport.stderr?.on("data", (chunk: Buffer) => messages.push(chunk.toString()));
  const client = new Client({ name: "packaged-npx", version: "1" });
  try {
    await client.connect(transport);
    const plan = await client.callTool({
      name: "plan",
      arguments: { source: "manual", answers: defaults("admin", "http://localhost:8080/api") },
    });
    const { planId } = z
      .object({ result: z.object({ planId: z.string() }) })
      .parse(plan.structuredContent).result;
    expect((await client.callTool({ name: "apply", arguments: { planId } })).isError).toBeFalsy();
  } catch (error) {
    throw new Error(`MCP through npx failed: ${messages.join("")}`, { cause: error });
  } finally {
    await client.close();
    await transport.close();
  }
  expect(await readFile(join(project, "admin/src/app/layout.tsx"), "utf8")).toContain("<Header");
  await rm(project, { recursive: true, force: true });
});

async function installedFile(app: string, file: string) {
  for (let path = app; ; path = dirname(path)) {
    const candidate = join(path, "node_modules/@admigo/core", file);
    if (existsSync(candidate)) return readFile(candidate, "utf8");
    if (path === directory || dirname(path) === path) return undefined;
  }
}

async function expectLocalUpgrade(manager: Manager, project: string, app: string) {
  const next = join(project, "next");
  const unpacked = join(project, "unpacked");
  await mkdir(next);
  await mkdir(unpacked);
  for (const spec of Object.values(packages)) {
    const tarball = spec.slice("file:".length);
    await writeFile(join(next, basename(tarball)), await readFile(tarball));
  }
  const core = join(next, basename(packages["@admigo/core"]!));
  await x("tar", ["-xzf", core, "-C", unpacked], { throwOnError: true });
  const marker = `local build ${String(Date.now())}`;
  await writeFile(join(unpacked, "package/README.md"), `# @admigo/core\n\n${marker}\n`);
  await execute("npm", join(unpacked, "package"), "agent", [
    "pack",
    "--ignore-scripts",
    "--pack-destination",
    next,
  ]);
  const result = await execute(manager, app, "execute-local", [
    "admigo",
    "upgrade",
    "--from",
    next,
    "--yes",
  ]);
  expect(result.stdout).toMatch(/restart your dev server/i);
  const manifest = JSON.parse(await readFile(join(app, "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
  };
  expect(manifest.dependencies["@admigo/core"]).toBe(`file:../next/${basename(core)}`);
  expect(manifest.dependencies["@admigo/ui"]).toMatch(/^file:\.\.\/next\//);
  if (manager !== "yarn@berry") expect(await installedFile(app, "README.md")).toContain(marker);
}

it.each(matrix)("should_install_build_and_boot_msw_when_manager_is_%s", async (manager) => {
  const project = join(directory, manager);
  await mkdir(project);
  const overrides = {
    "@admigo/core": packages["@admigo/core"],
    "@admigo/cli": packages["@admigo/cli"],
    "@admigo/ui": packages["@admigo/ui"],
    "@admigo/mcp": packages["@admigo/mcp"],
  };
  await writeFile(
    join(project, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      workspaces: ["admin*"],
      packageManager:
        manager === "pnpm"
          ? "pnpm@12.18.0"
          : manager === "yarn@berry"
            ? "yarn@4.18.1"
            : manager === "yarn"
              ? "yarn@1.22.22"
              : manager === "bun"
                ? "bun@1.3.12"
                : "npm@11.0.0",
      dependencies: {
        "create-admigo": packages["create-admigo"],
        "@admigo/cli": packages["@admigo/cli"],
        "@admigo/mcp": packages["@admigo/mcp"],
        ...(manager === "npm" && { "@admigo/ui": packages["@admigo/ui"] }),
      },
      ...(manager === "npm" || manager === "bun"
        ? { overrides }
        : manager.startsWith("yarn")
          ? { resolutions: overrides }
          : {}),
    }),
  );
  if (manager === "pnpm")
    await writeFile(
      join(project, "pnpm-workspace.yaml"),
      stringify({ packages: ["admin"], overrides, allowBuilds: { esbuild: false } }),
    );
  if (manager === "yarn@berry") await writeFile(join(project, ".yarnrc.yml"), "nodeLinker: pnp\n");
  await execute(manager, project, "install", []);
  await execute(manager, project, "execute-local", [
    "admigo",
    "mcp",
    "install",
    "--client",
    "vscode",
  ]);
  await execute(manager, project, "execute-local", ["admigo", "skill", "install"]);
  expect(await readFile(join(project, ".github/skills/admigo/SKILL.md"), "utf8")).toContain(
    "name: admigo",
  );
  expect(
    await readFile(join(project, ".github/skills/admigo-customize/SKILL.md"), "utf8"),
  ).toContain("name: admigo-customize");
  const homeConfig = join(directory, `${manager}-home.toml`);
  await execute(manager, project, "execute-local", [
    "admigo",
    "mcp",
    "install",
    "--client",
    "cursor",
  ]);
  await execute(manager, project, "execute-local", [
    "admigo",
    "mcp",
    "install",
    "--client",
    "codex",
    "--config",
    homeConfig,
  ]);
  const serverSchema = z.object({
    command: z.string(),
    args: z.array(z.string()),
    env: z.record(z.string(), z.string()),
  });
  const configs = [
    JSON.parse(await readFile(join(project, ".vscode/mcp.json"), "utf8")).servers,
    JSON.parse(await readFile(join(project, ".cursor/mcp.json"), "utf8")).mcpServers,
    parseToml(await readFile(homeConfig, "utf8")).mcp_servers,
  ];
  for (const servers of configs) {
    const [entry, ...others] = Object.entries(z.record(z.string(), serverSchema).parse(servers));
    expect(others).toEqual([]);
    const [, config] = entry!;
    await expectServerStarts(manager, project, {
      ...config,
      args: config.args.map((arg) => arg.replaceAll("${workspaceFolder}", project)),
    });
  }
  await execute(manager, project, "execute-local", [
    "create-admigo",
    "--dir",
    "admin",
    "--source",
    "openapi",
    "--input",
    join(root, "packages/core/test/fixtures/lumen-store.openapi.json"),
    "--base-url",
    "http://localhost:8080/api",
    "--yes",
  ]);
  const app = join(project, "admin");
  const mocksPath = join(app, "src/app/mocks.ts");
  await writeFile(
    mocksPath,
    (await readFile(mocksPath, "utf8"))
      .replace(
        "import { setupWorker }",
        'import { http, HttpResponse } from "msw";\nimport { setupWorker }',
      )
      .replace(
        "  const worker = setupWorker(...handlers);",
        `  let signedIn = false;
  const worker = setupWorker(
    http.get("http://localhost:8080/api/me", () => signedIn
      ? HttpResponse.json({ id: 1, name: "Operator" })
      : HttpResponse.json({}, { status: 401 })),
    http.post("http://localhost:8080/api/login", () => {
      signedIn = true;
      return new HttpResponse(null, { status: 204 });
    }),
    ...handlers,
  );`,
      ),
  );
  await execute(manager, app, "execute-local", [
    "admigo",
    "theme",
    "--from",
    join(root, "packages/cli/test/fixtures/sites/plain"),
  ]);
  expect(await readFile(join(app, "src/app/theme.css"), "utf8")).toContain("--admigo-theme-source");
  expect(await readFile(join(app, "public/brand/mark.svg"), "utf8")).toContain("<svg");
  await execute(manager, app, "run", ["build"]);
  await execute(manager, app, "run", ["lint"]);
  await execute(manager, app, "run", ["validate"]);
  const port = await freePort();
  const command = commandFor(manager, "run", [
    "dev:mock",
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
  ]);
  const server = x(command.command, command.args, {
    nodeOptions: { cwd: app, env: environment(manager), detached: process.platform !== "win32" },
  });
  const output = Promise.resolve(server);
  let browser: Browser | undefined;
  let page: Page | undefined;
  try {
    browser = await chromium.launch();
    page = await browser.newPage();
    page.setDefaultTimeout(20000);
    const errors: string[] = [];
    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.error(error.message);
    });
    page.on("console", (message) => console.log(`browser ${message.type()}: ${message.text()}`));
    page.on("requestfailed", (request) =>
      console.error(`request failed: ${request.url()} ${request.failure()?.errorText}`),
    );
    page.on("response", (response) => {
      if (response.status() >= 400) console.error(`HTTP ${response.status()}: ${response.url()}`);
    });
    const url = `http://127.0.0.1:${port}`;
    let lastFailure = "";
    await expect
      .poll(
        async () => {
          try {
            const response = await fetch(url);
            if (response.status !== 200) {
              const failure = await response.text();
              if (failure !== lastFailure) console.error(failure);
              lastFailure = failure;
            }
            return response.status;
          } catch {
            return 0;
          }
        },
        { timeout: 30000 },
      )
      .toBe(200);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === url ? route.continue() : route.abort(),
    );
    await openOnColdDevServer(page, `${url}/products`);
    await page.getByRole("textbox", { name: "Email" }).fill("operator@example.test");
    await page.getByLabel("Password", { exact: true }).fill("runtime-password");
    const [response] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().startsWith("http://localhost:8080/api/products") &&
          response.request().method() === "GET",
      ),
      page.getByRole("button", { name: "Sign in", exact: true }).click(),
    ]);
    expect(response.fromServiceWorker()).toBe(true);
    expect(response.status()).toBe(200);
    const body: unknown = await response.json();
    expect(body).toHaveProperty("data");
    await page
      .getByRole("link", { name: /products/i })
      .first()
      .waitFor();
    const root = page.locator("#root");
    await expect.poll(() => root.innerText()).toMatch(/products/i);
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    expect(errors).toEqual([]);
    expect(await readFile(join(app, "src/shared/api/schemas.ts"), "utf8")).toContain("zod");
    expect(await readFile(join(app, "src/admin.generated.ts"), "utf8")).toContain(
      'source: "openapi"',
    );
  } catch (error) {
    if (page && !page.isClosed()) console.error(await page.content());
    throw error;
  } finally {
    try {
      await browser?.close();
    } finally {
      await stopServer(server);
      const result = await output;
      console.log(result.stdout, result.stderr);
    }
  }
  await expectLocalUpgrade(manager, project, app);
  await rm(project, { recursive: true, force: true });
});

it.skipIf(selected !== undefined && selected !== "pnpm").each([
  ["postgrest", "teamflow.postgrest.json"],
  ["graphql", "fleetwatch.graphql"],
] as const)("should_install_and_build_when_source_is_%s", async (source, fixture) => {
  const project = join(directory, source);
  await mkdir(project);
  await writeFile(
    join(project, "package.json"),
    JSON.stringify({
      private: true,
      packageManager: "pnpm@12.18.0",
      dependencies: { "create-admigo": packages["create-admigo"] },
    }),
  );
  await writeFile(
    join(project, "pnpm-workspace.yaml"),
    stringify({
      packages: ["admin"],
      overrides: Object.fromEntries(
        Object.entries(packages).filter(([name]) => name !== "create-admigo"),
      ),
      allowBuilds: { esbuild: false },
    }),
  );
  await execute("pnpm", project, "install", []);
  await execute("pnpm", project, "execute-local", [
    "create-admigo",
    "--dir",
    "admin",
    "--source",
    source,
    "--input",
    join(root, "packages/core/test/fixtures", fixture),
    "--yes",
  ]);
  const app = join(project, "admin");
  for (const script of ["build", "lint", "format:check"])
    await execute("pnpm", app, "run", [script]);
  if (source === "graphql")
    await expect(execute("pnpm", app, "run", ["validate"])).rejects.toThrow(
      "adapter.configuration: RegionFilter.kind: Enum values cannot be mapped to filter wire values",
    );
  else await execute("pnpm", app, "run", ["validate"]);
});
