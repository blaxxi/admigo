# @admigo/cli

The installer for an Admigo admin app. Node 24 or newer is required.

```sh
admigo init --source openapi --input ./openapi.json --base-url http://localhost:8000
admigo init --source code --recipe laravel --input ./backend
admigo init --source code --recipe fastapi --input ./backend
admigo init --source manual --yes
admigo init --refresh
admigo init --refresh --dry-run
admigo init --refresh --yes
admigo describe
admigo describe orders --json
admigo upgrade
admigo upgrade --dry-run
admigo upgrade --from ../tarballs --yes
admigo upgrade --navigation rewrite
admigo validate
admigo doctor
admigo doctor --allow-read --allow-production
admigo check ui
admigo check ui http://localhost:5173 --routes /orders --rules scale.control --out ui-report
ADMIGO_CHECK_USERNAME=ops ADMIGO_CHECK_PASSWORD=... admigo check ui --sign-in --strict
admigo probe http://localhost:8000/products --output products.probe.json
admigo init --source probe --input products.probe.json
admigo conform http://localhost:8000 --fixture ./contract.ts
admigo theme
admigo theme --from ../site
admigo theme --from https://example.com
admigo theme --preset field --accent "#1d6f5f" --shell top
admigo theme --favicons google
admigo components
admigo components --json
```

Run commands inside the admin app, or supply `--dir`. `create-admigo` delegates
to `admigo init`, including positional directory and all flags. Use `--no-install`
to generate files without installing packages. `--yes` accepts offline defaults;
it does not authorize API reads. `--no-star-hint` disables the one-time message.
Neither package has postinstall messages or telemetry.

Detection supports npm, pnpm, Yarn Classic, Yarn modern including PnP, and Bun.
Workspace manifests and Nx projects propose `apps/admin`; standalone Turbo and Nx stay standalone. Laravel proposes
`resources/admin`; split frontend/backend projects propose `frontend/admin`;
other monoliths and single apps propose `admin`. A proposal that already holds
something other than an Admigo app becomes `admigo-admin` beside it. `--dir`
overrides the proposal; a target directory that holds only the `--input` schema
is accepted. In a workspace repository `--workspace member` installs the admin as
a workspace package with a focused install (`pnpm install --filter`, `yarn
workspaces focus`, `npm install --workspace`) and `--workspace standalone` places
it outside the workspace globs with its own lockfile; Yarn Classic and Bun
default to standalone, and the choice is saved. A `--dir` that a workspace glob
covers can only be a member: `--workspace standalone` there is refused with a
folder outside the globs to use instead, and without the flag init says why the
app joins the workspace. The CLI never adds `@admigo/*`
to the root manifest: the app depends on `@admigo/cli` and `@admigo/mcp`, and
`admigo mcp install` runs the server from the app. Registry and scope lines of
the project's `.npmrc` and `.yarnrc.yml` are copied into the app without tokens.
A second `init`, refresh or MCP apply in the same app is refused while one runs.
Workspace registration shows a diff, skips covered globs, and preserves formatting.
Root manifest edits require an interactive confirmation or `--register-workspace`;
`--yes` alone leaves them unchanged. All package manager processes
use package-manager-detector's command resolver and tinyexec without a shell.

The interview has six questions plus one defaults confirmation. Declining the
defaults asks for each proposed value in turn (location, API base URL, discovered
resources, admin URL, languages, currency, timezone, deployment, data size),
prefilled with the proposal; Enter keeps a value. A new location gets the same
empty-directory check, a new base URL is used for the generated data source, and
dropped resources are written to `overrides.exclude`. Its answers and
star-hint state live in `src/admin.config.ts`. The same file holds user overrides;
refresh prints a per-resource summary of added, removed and likely renamed
resources and fields, a per-kind count of regenerated metadata that differs
although the schema did not (for example `fields.sortable added on 12 fields in
3 resources` after a newer generator), the overrides, views and code they affect and the resources
missing from `display.navigation` (read from group items, hubs and their nested
`resource` and `path` entries; a navigation built at runtime, such as one spread
from another array or returned by a function, is named as not checked). It writes metadata, the safety policy and the
schema snapshot only with `--yes` or a confirmed prompt, never with `--dry-run`,
installs only when asked (`--install` or a prompt), rewrites confirmed renames in
overrides, formats `admin.config.ts` with the project's Prettier config and fails
while overrides name fields the schema dropped.
Refresh does not ask the interview again. Live permission must be explicit for
each subsequent CLI invocation; stored consent is a record of the interview,
not authorization to contact an API indefinitely.

Remote OpenAPI and schema reads require `--allow-read`. Non-loopback URLs, including
private-network and link-local addresses and hostnames that resolve to them, are
treated as production unless their exact origin was recorded as non-production by
the user in the interactive CLI interview. Hostnames are never resolved to decide
this. `--environment staging` alone never grants an exception. Production also
requires `--allow-production`. Redirects are refused. External
OpenAPI references require an already bundled document; the CLI does not follow
hidden schema URLs. Probe performs one GET and stores shape metadata without
sample values. Conformance refuses writes at the fetch boundary.

OpenAPI metadata uses core introspection. Orval generates the independent types,
Zod schemas and MSW handlers from `openapi.json`. Existing Orval generators are
preserved when adding the reserved `admigoTypes` and `admigoZod` entries. The app
has `generate` and `dev:mock` scripts. Refresh preserves generated-app overrides,
auth hooks and source files. Metadata generation does not imply mock mode: normal
runtime still accesses the configured backend.

Mock data stays plausible: `scripts/mock-values.ts` (passed to Orval's
`override.mock`) keeps generated numbers between 0 and 500 with two decimals,
so totals, counts and amounts read like real ones, and fakes strings by field
name (`email`, `name`, `website`, `phone`, `city`, `created_at`, …) wherever
the API types that field as a plain string. Edit it to tune ranges or add
names; `admigo upgrade` adds it to older apps.

PostgREST uses the published core adapter and retains introspected primary keys,
foreign keys and diagnostics. GraphQL uses the core integration. `--source postgrest --input
<url>` reads the schema endpoint; when it lists no tables because the API hides them
from requests without credentials, init says so and asks for a schema exported with an
access token. `--source graphql --input <url-or-sdl-file>`
uses GET introspection for an endpoint, or reads local SDL. The installed core
must expose `introspectPostgrest` / `createPostgrestAdapter` or `introspectGraphql`
/ `createGraphqlAdapter` from the respective subpath. Introspection receives the
schema and `{ baseUrl, specUrl }`; creation receives resolved config and transport
options. `src/sources/adapters.ts` is the shared bridge used by every installer entry point.

Static recipes implement `Recipe` in
`src/sources/recipes/types.ts`. Laravel reads resource routes, model fillable/casts
and string or array validation rules, including shared rule helpers. FastAPI reads typed list routes and Pydantic fields
with common Field constraints. Custom recipes can be loaded with `--recipe ./my-recipe.ts`; their default
export must implement the same interface. Recipe modules execute as local code;
the built-in readers never execute backend code. Dynamic routes,
relations, nested routers and arbitrary validators require review or OpenAPI.
Django/DRF, NestJS/Express, Rails and Go are detected, with an actionable request
to export OpenAPI or use manual metadata until a recipe is added.

A recipe also carries its backend's conventions, so the installer never branches on
a backend name. Optional fields: `dependencies` and `graphqlDependencies` (package
names that identify a built-in backend and a GraphQL server), `mapping` (REST mapping for
generated apps), `codeMapping(dependencies)` (mapping for code-read apps),
`inferMapping(document)` (mapping recognized in an OpenAPI document; a selected module's
runs before the built-in ones), `collection`
(`"array"` for bare list responses), `adminDirectory`, `auth` (`sessionPreset`,
`disableGateway`, and `csrf` cookie, header and `expiredStatus`), `sourceHints(dependencies)`
(shown during detection, so built-in recipes only)
and `emptyHints(baseUrl)`. For a PostgREST or GraphQL source, `resourceHints(document)` returns
per-resource introspection hints (PostgREST `primaryKey` and `foreignKeys`; GraphQL
`filterValues`, `aggregates` and other bindings); such a recipe needs no `patterns` or
`extract`, and the saved answers keep its path so every refresh applies it again.
A new backend is one recipe module passed to `--recipe`.
The module must lie inside the project, and the installer's source checks run before
it is loaded.

For an OpenAPI import the mapping comes from evidence. A recipe that recognizes the
document supplies its own (the Laravel recipe for `filter[...]` parameters or a Laravel
paginator). Otherwise the generated config keeps `mapping: "generic"`, the neutral
defaults, and adds a setting only when the document shows it: `response.itemEnvelope`
when every single-record response wraps the record in `data` (its other properties
become the envelope's siblings), and bracket form encoding when a form request body
declares bracketed keys such as `tags[]` or `dimensions[width]`.

Auth reuses the backend. Cookie sessions include credentials. Other modes create
an explicit integration hook in `src/app/auth.ts`; connect the existing identity
flow there. Secrets are never written to config. Tenant policy is documented in
the answers and remains enforced by the backend. Sensitive fields are hidden
from generated views; this does not redact server responses. Soft deletion
remains disabled until mapped to a backend operation. Timezone and deployment
answers record intent; currency, language and appearance configure AdmigoApp.

After the interview, init asks for a look. When the project has a site or a style
source, the first option is "Match this project's site" and `--yes` takes it;
otherwise it is a preset (Harbor, Linen, Graphite,
Field or Plum), an accent, optionally fonts and corner radius, and the navigation
layout (sidebar with sections, icon rail with a section panel, or a top bar), and
the color scheme: light and dark with a switch, light only, dark only, or follow
the system without a switch. It previews swatches in the terminal, then writes
`src/app/theme.css` and `src/app/layout.tsx` and saves the scheme in
`src/admin.config.ts`, which `src/app/main.tsx` passes to `AdmigoApp` as
`colorScheme`; a pinned scheme leaves the header switch out. When
`@admigo/ui/catalog` publishes sign-in layouts, it also asks for the sign-in screen
and writes its file and the `signIn` prop in `src/app/main.tsx`. `--preset`,
`--accent`, `--shell`, `--scheme` (`switch`, `light`, `dark` or `system`),
`--nav-active` (`neutral` or `accent`, theme only) and `--sign-in` skip those questions; `--preset` also skips the site match.

`--from <path|url>` on `admigo init` and `admigo theme` matches the admin to a
site. A path is a project folder or a CSS file; Admigo reads Tailwind v4 `@theme`
blocks and CSS custom properties from its entry stylesheet and the stylesheets it
`@import`s (relative files, and packages resolved like Tailwind does, through
`node_modules` and package `exports` with the `style` condition, so a theme kept
in an installed workspace package counts), a Tailwind v3
`tailwind.config.*` (parsed, never executed), `@font-face` rules, Google Fonts
links and `next/font/google` imports, the web manifest, the favicon and an SVG
logo. A URL reads only the public page, its linked stylesheets, the manifest and
the icons, with no cookies or credentials; only http(s) is accepted, and a
private-network address needs `--allow-read`. The brand color becomes the accent
and its dark value the dark accent, the ink tints the neutrals, and the site's
font, radius and spacing step are taken when Admigo can load them. A site whose
active navigation link carries accent classes (`aria-current` or `active` with
`bg-accent-soft text-accent`, or an active nav rule painted with the accent
variable) gets an accent-tinted current navigation item. Lightness is
adjusted, keeping the hue, until text, focus ring and chart marks pass AA in light
and dark; a site with only a light scheme gets a derived dark one. The result is
the managed block of `src/app/theme.css` with an `--admigo-theme-source` line that
records the source and what was taken; a self-hosted font goes to
`src/app/fonts/`, the logo to `public/brand/` and the brand prop in
`src/app/main.tsx` (`admigo theme` keeps the admin's name). A site without brand
tokens keeps the preset and says why. `admigo doctor` reports the active theme
source.
The theme file keeps the CLI-managed values in the `admigo-theme` layer; `admigo
theme` rewrites only that layer and its font imports, so your own rules below it
stay. It replaces `layout.tsx` only while it still matches a generated layout and
otherwise prints the composition to paste. Both commands check text, focus ring,
icon and chart contrast in light and dark and print suggested values;
`admigo doctor` repeats the check on the current file. `admigo components` lists
the layout building blocks exported by `@admigo/ui` with an import and usage
snippet, then explains how to register a field kind with `defineKind` and lists
the built-in kinds; `--json` prints `{ components, kinds }` for agents.

`admigo doctor` also scans the app's own code under `src` (generated files
excluded) for changes that break the design: British spellings in labels and
copy, native `date`, `time` and `color` inputs and `<details>` disclosures, raw hex colors outside theme
tokens (custom property definitions and `src/app/theme.css` are allowed), and
navigation icon overrides that repeat an icon. Each finding names the file, line
and fix.

`admigo check ui [url]` opens the running admin in headless Chromium and runs the
layout, scale and accessibility checks on every page reachable from the
navigation: each list, its first record and, of its first four, the one with the
most rows in related lists and item tables across its tabs, and for each such record up to 8 more views, in this order: every record tab
(`?tab=`), a row of each of up to four related lists (two rows when there is only one) and up to three dialogs its action buttons
open (only buttons marked `aria-haspopup="dialog"` are pressed, so an action
that runs at once is never sent). A route given as `/orders/12@dialog:0` checks
the first such dialog on its own. Views run at 1440×900, 1280×800 and 390×844 in light and dark, with the sidebar
expanded and collapsed. The URL defaults to the admin URL in `src/admin.config.ts`.
`--routes`, `--rules`, `--skip`, `--viewports`, `--schemes` and `--concurrency`
shape a run; `--storage-state` loads a signed-in Playwright session and
`--sign-in` signs in through the admin's form with `ADMIGO_CHECK_USERNAME` and
`ADMIGO_CHECK_PASSWORD` or `ADMIGO_CHECK_API_KEY`; `--allowlist` takes entries
(`rule`, `selector` or `message` filters and a `reason`) for third-party widgets
the checks misread; `--out` writes `report.md`, `report.json` and screenshots. A run that finds no navigation links (the admin is still on its sign-in screen) fails with "Found no pages to check" rather than passing on nothing.
Every view also records the API requests that answer 4xx or 5xx, and the menu is
compared with the resource roles core infers from the app config: a child that is a
menu entry, a monitor or statistics resource opened as a table, a list no menu entry
or link reaches, and a menu over 9 entries (7 per group) all fail.
It prints each violation with its rule id and the config key that fixes it, grades
accessibility, developer text, config settings on screen, clicks that land on a
missing page or error state, failed requests, raw labels, wrong identity marks,
statistics or threads shown as tables, constant or repeated columns, related lists
that show one row on two records, meaningless
tiles, money digits, audit lists above the conversation, descriptive values in
state colors, separators with nothing on one side and the menu rules as errors and the rest as warnings, and
exits with code 1 on errors, or on warnings too with `--strict`. Playwright and `@axe-core/playwright`
are optional peer dependencies resolved from the admin app first; the command
prints their setup for the project's package manager and warns when the
accessibility rules did not run. The checks read intent from markup:
`data-chart` marks a bar that charts data, `data-scroll="sideways"` a strip that
scrolls sideways by design, and `data-slot` `chevron`, `sort-arrow` or
`tree-toggle` a 12px disclosure or direction icon. A two-line block such as a
name over an email may be 48px high, a full grid draws column dividers on every
row, and a table header underline may be one step stronger than its rows.

`admigo describe [resource]` lists resources, or one resource's fields,
relations and operations with their params (`--json` for agents); CRUD
operations the schema has but the config turned off are listed as `turned off`
(`off` in JSON). `admigo upgrade` moves every `@admigo` package in the app and the
repository's manifests, including npm `overrides`, Yarn `resolutions` and pnpm
overrides, to one version (`--to`, `--dry-run`, `--yes`), applies config migrations,
updates installed skills you did not edit, clears Vite's dependency cache and
prints the changelog since the installed version, migration notes first (or
says the notes are not available for a build from unreleased sources). It
ends with a reminder to restart the dev server and, when this app's dev server
still answers, names its port: a server started before the upgrade keeps serving
the old packages. It looks on `server.port` from `vite.config` (or the `PORT` that
reads) and the next nine ports, and never stops a server.
Upgrade and `init --refresh` also check a hand-written `display.navigation`
against the resource roles (a child, monitor or statistics resource as a menu
row, more than 9 top-level entries or 7 in a group) and print a diff per fix:
`--navigation rewrite` keeps your groups and takes out what roles place
elsewhere, `--navigation drop` lets the menu follow roles, `--navigation keep`
leaves it. Without the flag a prompt asks; with `--yes` nothing changes and the
command to run is printed.
On Windows the running `node_modules\.bin\admigo.cmd` is not rewritten while cmd.exe
still reads it: the upgrade puts the old launcher back after the install and writes
the new one once the command exits.
Local builds stay local: `--from <folder>` (packed `admigo-<name>-<version>.tgz`
files) or `--from a.tgz,b.tgz` points every matching entry at the new tarball
as a relative `file:` spec, and a `file:` spec of a package the folder lacks
stays as it is. These tarball specs are reinstalled even when the version did
not change: the command drops their stale entries from `package-lock.json`, `yarn.lock` (Yarn 1,
with its cached copy) and `bun.lock` before installing. Specs are relative to
the manifest that holds them, and every Admigo package is also pinned to its
tarball where the package manager reads overrides (Yarn `resolutions`, npm and
bun `overrides`, `pnpm-workspace.yaml`; the workspace root for a member), since
the packages depend on each other by exact version. Pins are relative too, so the
project installs from any checkout; only npm and bun workspace members get
absolute ones, because those managers resolve a pin from the member. Without
`--from` the app leaves its local builds: `--to <version>` (or the newest
release) replaces every `file:` and tarball spec in the dependencies with that
registry version and drops the Admigo entries in Yarn `resolutions`, npm
`overrides` and pnpm overrides that pointed at local tarballs; the plan names
each spec that moves from the local tarball to the registry. `--to`
takes a version only and installs exactly that version whenever it differs from
the installed one, with a notice when it is older.
A prerelease version (`1.0.0-beta.2`, a local build) is written as an exact
version by `init` and `upgrade`, since prerelease tags compare as text and a
caret range could pick up another build; releases get a caret range. `init
--tarballs <folder>` (or `a.tgz,b.tgz`) writes `file:` specs for the packed
packages it finds, the same rule `upgrade --from` follows. The CLI tarball
carries the core code it runs, so `npx --package <folder>/admigo-cli-<version>.tgz
admigo init --tarballs <folder>` starts a new app from local builds alone. The
`create-admigo` and `@admigo/mcp` tarballs carry the CLI code, templates and
skills the same way, so `npx --package <folder>/create-admigo-<version>.tgz
create-admigo` and `npx --package <folder>/admigo-mcp-<version>.tgz admigo-mcp`
also run without the CLI tarball next to them.
The generated dev proxy adds the headers that an optional
`src/app/dev-proxy.ts` returns from `export async function headers()` to every
proxied request, for gateways that expect a signed identity in development.
When the schema declares no security scheme and no sign-in operation but a
current-user read (`GET /admin/session`), `init` proposes `createAuth({ kind:
"gateway" })` and says why. Generated admins build for a strict
Content-Security-Policy: `src/app/strict-csp.ts`, the first import of
`main.tsx`, switches Zod to jitless, and `vite.config.ts` sets
`build.assetsInlineLimit: 0` so fonts are never inlined as `data:` URLs.
Only same-origin requests that carry the app's development marker get them, and
only while the dev server listens on loopback.
`admigo doctor` reports a newer release unless `--offline` (on a local build
newer than the release it names the `admigo upgrade --to` command), understands a dev
proxy (`VITE_API_URL=/<prefix>` with `API_PROXY_TARGET`), probes the first list
endpoint, gives advice for the configured auth kind and exits 1 on problems.
`--format browser|european|us|iso` on `init` sets how numbers and dates look.

Site icons are opt-in. `init` asks "Show site icons for website values? Icons
load from Google's favicon service (this sends each domain to Google)"; the
answer defaults to no (also under `--yes`), so values that name a site show a
colored dot and the admin makes no external requests. `--favicons google` (or
`off`) on `init` and `admigo theme` answers it without asking, and MCP `plan`
takes it as `answers.defaults.favicons`. `google` writes `favicons: "google"`
into the `display` prop of `AdmigoApp` in `src/app/main.tsx`; the choice is
saved in `installation.defaults.favicons`. `admigo theme --favicons off`
removes it again and leaves a `(domain) => url` provider of your own as is.
`admigo doctor` prints whether site icons load externally and which host
receives the domains, or that they are off.

`conform --fixture` loads a local TypeScript module exporting `fixtures`, each
with `resource` (name), known `records`, `missingId`, and the expected `queries`
required by the core contract kit. It forces `mode: "readOnly"` regardless of
fixture content. Use stable fixture data and complete expected query results;
the contract checks pagination, IDs, shapes and declared adapter capabilities.

## Public API

`@admigo/cli/run` exports `run(args?: string[]): Promise<void>` for the shared parser.
`@admigo/cli/operations` exports the installer operations used by the build MCP:
detection, source proposals, interview schema/defaults, init planning, file application,
probe, validate, doctor, check ui and conform. `init(options, { plan: true })` collects exact
file contents and diffs without writing; `applyChanges` checks targets before applying.
Structured `options.answers` uses the same installation state as the CLI interview.
There is no root barrel or private implementation subpath access. create-admigo
exports only its executable.

The operations entry exports only the contracts consumed by the MCP package:
detection, source/interview schemas, planning and file application, permission checks,
maintenance commands, package-manager commands, and safe errors. The MCP server reuses
`projectSchema` and `descriptionSchema` for its outputs, `recipeNames` for its recipe
choice, and `nextSteps(project, directory, workspace, source, task)`, which returns
each step's working directory, command and arguments. Its declaration
report is committed at `api/operations.d.ts`; run `pnpm api:update` after deliberate
public API changes. Internal loaders and URL helpers are not public exports.

Package manager build-script policies are respected. If pnpm refuses an unreviewed dependency script, review it with the project's existing policy and rerun `init` with the same options; the installer does not grant script permissions.

## Testing

`pnpm test` includes the offline CLI tests: layout and manager fixtures, generated
file snapshots, scripted interviews, refresh preservation, command behavior and
read-only network boundaries.

For the packaged installer tests, install Chromium once and run:

```sh
pnpm --filter @admigo/cli exec playwright install chromium
pnpm --filter @admigo/cli test:e2e
```

This suite builds and packs the local packages, then installs create-admigo into
temporary pnpm, npm, Yarn 1, Yarn 4 PnP and Bun workspaces. It generates an app from the existing
Lumen OpenAPI fixture through the CLI’s own install and Orval steps, builds, lints and
validates. A browser then verifies that the app boots and receives product data
from MSW while external browser requests are blocked. The suite removes its
temporary apps and stops its servers. Package installation needs registry access;
no Lumen backend or Docker project is started or changed. A PostgREST fixture
also installs and builds. CI runs the suite on Linux and Windows.

When the schema's server is a local URL without a port (often a framework's
app-URL default), interactive init asks for the local backend URL, prefilled with
that server. With read consent (`--allow-read` or the interview's read-only
choice) it first sends one HEAD request through the same consent check as other
reads (loopback, or the origin classified as non-production in the interview);
when that answers the URL is kept, otherwise the question is prefilled with port 8000. Without a prompt (`--yes`, MCP plans) nothing is requested and the question
is reported instead. `--base-url` and an edited base URL skip all of this. The
final summary names where the backend URL lives: `API_PROXY_TARGET` in
`.env.development` when the dev server proxies the API, otherwise `VITE_API_URL`
in `.env.local`.

`--base-url` also takes a path (`/api`) for an admin served on the API's own
host: requests stay on the admin's origin, `VITE_API_URL` is that path, and no
CORS or proxy setup is written. Init warns when every schema path already starts
with that path (`--base-url /` keeps the schema paths as they are).

`probe --yes` means never prompt; explicit `--allow-read` is still required.
Noninteractive init requires `--yes`. Non-local schema servers are listed, but
the dev app defaults to localhost unless `--base-url` selects another server.
Local schema inputs outside the project are snapshotted without storing local
paths. Failed installs restore generated files and root manifests; rerun init
with the same options after resolving the reported error.

## Build integrations

Install `@admigo/cli@beta` and `@admigo/mcp@beta` as development dependencies with
your project's manager (`npm install -D`, `pnpm add -D`, `yarn add -D` or `bun add -D`).
Run the installed CLI through that manager's local executable command.

```sh
admigo mcp install --client cursor --dry-run
admigo mcp install --client cursor
admigo skill install --client cursor --dry-run
admigo skill install --client cursor
```

| Client        | Default config                        | Server map    | Skill directory           |
| ------------- | ------------------------------------- | ------------- | ------------------------- |
| `claude-code` | `.mcp.json`                           | `mcpServers`  | `.claude/skills/admigo`   |
| `cursor`      | `.cursor/mcp.json`                    | `mcpServers`  | `.cursor/skills/admigo`   |
| `vscode`      | `.vscode/mcp.json`                    | `servers`     | `.github/skills/admigo`   |
| `codex`       | `~/.codex/config.toml`                | `mcp_servers` | `.agents/skills/admigo`   |
| `windsurf`    | `~/.codeium/windsurf/mcp_config.json` | `mcpServers`  | `.windsurf/skills/admigo` |

Use `--cwd` to select the project and `--config` to override the config file.
Without `--client`, exactly one project configuration must be detectable; global
configs are excluded. VS Code and Cursor configs use `${workspaceFolder}`. The
`.mcp.json` config uses cwd-relative paths, so start that client from the project
root. Global configs use an absolute project path and a unique key per root so
projects coexist. The project config of the `codex` client has no project root
variable and its relative paths follow the client's working directory, so the
writer uses its global config.
The writer prints the absolute config destination before its diff, retains other
servers and settings, and refuses malformed configs and symlinks, including symlinked
dotfile directories. An existing remote Admigo entry requires manual review.

Only JSON, JSONC and TOML configs are supported. JSON/JSONC edits preserve surrounding
formatting. TOML settings are preserved semantically; formatting is normalized and
comments are removed, with a warning before the diff and before any write.
Generated commands use the project's manager with offline execution.
The MCP package must already be installed; the writer does not download it.

Two skills are installed side by side. `admigo` covers the integration ladder,
interview, backend recipes, consent, plan/apply and validate/doctor loop.
`admigo-customize` covers changing an admin without breaking its design: theme
tokens, view archetypes, field kinds, building blocks and their customization
layers, copy rules, and the doctor and check ui loop. `skill install --client
<client>` uses the table above and writes `admigo-customize` next to `admigo`.
Without a client it detects an existing project config, falling back to
`.agents/skills` when none exists. Ambiguous clients require `--client`. Use
`--dir` to override the destination of `admigo`; `admigo-customize` goes into
the same parent directory. Identical installs are unchanged;
customized files are refused so they can be reconciled manually.

Client formats follow the [Claude Code documentation](https://code.claude.com/docs/en/mcp),
[Cursor documentation](https://cursor.com/docs/context/mcp),
[VS Code reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration),
[Codex documentation](https://developers.openai.com/codex/mcp) and
[Windsurf documentation](https://docs.windsurf.com/windsurf/cascade/mcp).
