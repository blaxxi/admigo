# @admigo/mcp

Local stdio MCP tools for installing and maintaining an Admigo admin app over an
existing API. Requires Node 24+. All build operations reuse `@admigo/cli/operations`.
The server has no telemetry, HTTP listener or package installation side effects.
Its MCP Registry name is `io.github.blaxxi/admigo`.

## Install

Select your project's package manager:

| Manager | Install beta packages                              | Start the local server                                     |
| ------- | -------------------------------------------------- | ---------------------------------------------------------- |
| npm     | `npm install -D @admigo/cli@beta @admigo/mcp@beta` | `npm exec -- admigo-mcp --cwd .`                           |
| pnpm    | `pnpm add -D @admigo/cli@beta @admigo/mcp@beta`    | `pnpm exec admigo-mcp --cwd .`                             |
| Yarn    | `yarn add -D @admigo/cli@beta @admigo/mcp@beta`    | `yarn exec admigo-mcp --cwd .`                             |
| Bun     | `bun add -D @admigo/cli@beta @admigo/mcp@beta`     | `bun run --cwd . --no-install --silent admigo-mcp --cwd .` |

Run the installed `admigo mcp install --client <client> --dry-run`, review the diff,
then rerun without `--dry-run`. Supported clients are `claude-code`, `cursor`,
`vscode`, `codex` and `windsurf`. Client configs launch the local executable with
the detected manager; package downloads are disabled. Project configs locate the
project through `${workspaceFolder}` or a cwd-relative path and never contain
absolute paths. Clients without a project config that can locate the project get
their global config instead, with an absolute project path and a unique server key
per project. The CLI documentation lists the file each client uses.
Use `admigo skill install --client <client>` to install the skills bundled with the CLI dependency.
See the [CLI documentation](../cli/README.md) for paths and custom config options.

## Tools

Every tool has Zod input and output schemas. Results contain `ok` and either
`result` or a safe `error` with a code and actionable message. Tool failures set
`isError`. Failing validation also returns `result.messages` with its diagnostics. Protocol schema errors are handled by the SDK. Stdout carries protocol
messages only.

| Tool                 | Input and result                                                                                                                                                                                                                                                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `detect_project`     | No arguments; returns layout, package manager, backend and suggested directory.                                                                                                                                                                                                                                                                                 |
| `list_sources`       | No arguments; returns supported sources, local proposal, interview defaults and warnings.                                                                                                                                                                                                                                                                       |
| `list_looks`         | No arguments; returns theme presets and navigation shells for `plan`.                                                                                                                                                                                                                                                                                           |
| `list_components`    | No arguments; returns the building blocks of `@admigo/ui` with import and usage, and the built-in field kinds with their display config.                                                                                                                                                                                                                        |
| `plan`               | Local source options, `dir`, structured `answers`, optional `preset`, `accent`, `shell`, `format`, `workspace`, `refresh` and `registerWorkspace`; returns a file plan without writes, with a schema change `summary` on refresh and `optionalSteps` for the browser check setup.                                                                               |
| `read_plan_file`     | `planId`, `path` (absolute, or relative to the project or the app), optional character `offset`; returns at most 8192 UTF-16 code units; an unknown path lists the planned files.                                                                                                                                                                               |
| `describe_resources` | Optional `planId` (else the installed app), `dir` and `resource`; lists resources, or one resource's fields, relations and operations with params.                                                                                                                                                                                                              |
| `apply`              | `planId`; applies exactly the reviewed file contents once.                                                                                                                                                                                                                                                                                                      |
| `probe`              | `url`, explicit `allowRead`, optional `environment` and `allowProduction`; returns shape metadata from one GET.                                                                                                                                                                                                                                                 |
| `validate`           | `dir`, optional `skipSteiger`; validates config and installed FSD checks offline.                                                                                                                                                                                                                                                                               |
| `doctor`             | `dir`; returns offline diagnostics, including theme contrast, the number and date format and customization checks.                                                                                                                                                                                                                                              |
| `check_ui`           | Optional `url` (loopback only; the configured admin URL by default), `dir`, `routes`, `rules`, `skip`, `viewports`, `schemes`, `storageState`, `signIn` (credentials from `ADMIGO_CHECK_USERNAME`/`ADMIGO_CHECK_PASSWORD` or `ADMIGO_CHECK_API_KEY` in the server environment) and `strict`; returns violations with fixes and whether errors failed the check. |
| `conform`            | `url`, `dir`, local `fixture` and explicit read permission; runs read-only adapter contract probes.                                                                                                                                                                                                                                                             |

Take answer fields from `list_sources.defaults`: audience, auth, tenancy,
sensitiveFields, dangerousActions, environment, liveRead and defaults. Update them
with the user's decisions. First-time planning requires answers. Source options
are `source`, local `input`, `baseUrl` and optional built-in `recipe`.

Show the returned file diffs to the user before applying. Plans live in the current
server process, expire after ten minutes, and are consumed by an apply attempt.
A busy apply does not consume another plan. At most four plans may be pending,
with a shared 32 MiB content budget. Each file has its path, byte count and SHA-256.
Generated files and large diffs are summarized; small diffs share an 8 KiB budget.
Use `read_plan_file` to inspect omitted contents before approving. Resource previews
include at most 100 names of 80 characters, alongside `resourceCount` and
`resourcesTruncated`. `installationPath` identifies the planned config containing
the complete installation answers. Changed targets, nonempty new app directories,
symlinks and paths outside the configured root are refused; a new app directory may
already hold the schema file named as the plan's `input`. While another installer
changes the same app, `apply` is refused with `install_in_progress`. Restarting the server
invalidates all plans. A failed write restores files already changed by that apply.

After apply, run each `nextSteps` entry in the directory it names (`in <directory>: <command>`); a workspace member installs from the workspace root.
Those commands install dependencies, generate OpenAPI types/mocks where applicable,
and build the app. Validate, diagnose and verify sign-in and resources before calling
the installation complete. Writes through this server only affect local build files;
it is not a data MCP server.

Live access is limited to explicit read-only probes of the user's backend, including
contract probes. Production and unclassified non-loopback backends, including
private-network and link-local addresses, require a separate `allowProduction: true`.
Only loopback and the exact origin recorded as non-production by the user during
the interactive CLI interview are exempt; an explicit production classification
still requires production permission. A caller-supplied environment label never
grants an exception, and MCP answers cannot record a non-production origin.
Clients supporting form elicitation ask the user for read and separate production
permission on each call. Other clients must obtain consent before passing the flags.
Redirects and credentials in URLs are refused. Stored answers never grant read
permission. `plan` (including `refresh: true`) uses local snapshots. GraphQL
POST contracts are refused by the current read-only transport.

Run the server only in a trusted local project: loading app config and conformance
fixture modules executes project TypeScript, as the CLI does. The server is not a
sandbox for arbitrary code. Built-in code source recipes read files statically;
custom executable recipe modules are not exposed through MCP. Diagnostics omit
exception stacks and raw source or response values.

## Library entry

`createServer({ root }): Promise<McpServer>` constructs an unconnected server.
Connect it to an SDK v2 transport. The `admigo-mcp` executable uses the stdio
transport from `@modelcontextprotocol/server/stdio`; HTTP adapters are not needed.
Tests use the SDK in-memory transport against Lumen, Teamflow and Fleetwatch fixtures.
The packaged CLI suite starts the installed server through generated client configs
under npm, pnpm, Yarn Classic, Yarn PnP and Bun.
