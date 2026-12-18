# Installation and maintenance

## Choose the integration

1. Reuse the project's OpenAPI document and a matching REST preset, or the native
   PostgREST/GraphQL adapter. Never force a REST dialect onto GraphQL.
2. If a REST preset does not fit, configure the existing declarative mapping fields.
   Keep the core mapping model unchanged.
3. For irregular query shapes or nested records, use per-resource query/codec
   functions in `RestAdapterOptions.resources`. Use the generated schema types.
4. Use a full `DataAdapter` only when the earlier steps cannot express the API.
   Test shapes, identifiers, pagination, declared capabilities and write round trips
   with `@admigo/core/testing` against disposable fixture data. Live conformance
   probes are read-only; write tests require a separately authorized test environment.

## Interview

Review saved `installation` in `src/admin.config.ts` before asking anything again.
Group unresolved questions, with concrete proposals from the code:

- Audience and the two or three main operational tasks.
- Existing or separate sign-in; allowed users, roles and capabilities.
- Tenant boundaries and whether impersonation is needed.
- Fields to hide or mask, and who can view or export sensitive fields.
- Deletion policy, confirmations, bulk changes and second-person approval. The
  default (and `--yes`) is `dangerousActions: "confirm"`: deletes the API declares
  are offered behind a confirmation. `"disabled"` turns every delete off; init and
  `doctor` print the policy in force. Native bulk delete always asks first and bulk
  update is a form the user submits, so do not add `confirm` overrides for them; a
  read (GET) is never confirmed.
- Development API URL, environment, permission to read and a test sign-in flow.

Present location, deployment URL, languages, currency, timezone, number and date
format (follow the browser, or fixed: European `dd.MM.yyyy` with `1 234,56 €`, US,
ISO or a custom locale and pattern), appearance, site icons, resources, data size
and reusable tooling as one defaults list; when the user declines it, the CLI asks for each
value prefilled with the proposal and continues. Site icons are off unless the user
agrees: "Show site icons for website values? Icons load from Google's favicon
service (this sends each domain to Google)". `--yes` keeps them off;
`--favicons google|off` answers it, and `admigo theme --favicons` changes it later. In a workspace repository also ask whether the admin
joins the workspace (focused install) or stays standalone with its own lockfile; a
folder a workspace glob covers (`apps/*`) can only be a member, so pick one outside
the globs for standalone (init refuses the mix). Ask about exports,
uploads, audit logs, dashboards or notifications when those features are requested.
Saved intent is not permission for later live requests. Do not claim that recorded
roles, tenancy or masking preferences implement backend access control.

## MCP inputs

All paths are relative to the configured project root unless absolute within it.
`list_sources` returns the installer's proposal and `defaults` in the shared
installation schema. Copy the answer fields from that object and replace them
with the user's decisions: audience, auth, tenancy, sensitiveFields,
dangerousActions, environment, liveRead and defaults. `defaults.favicons` is
`"off"` (no external requests, the default) or `"google"` (each shown domain is
sent to Google's favicon service); set `"google"` only when the user agreed.

Call `plan` with `dir`, `source`, local `input`, `baseUrl`, optional built-in
`recipe`, `answers`, `format` (`browser`, `european`, `us` or `iso`), `workspace`
(`member` or `standalone`) and `registerWorkspace`. Prefer `look: { from }` with
the project's site folder, CSS entry or public URL so the admin matches its brand;
pass `preset` only when there is no site or the user picks one. A URL asks the
user for read consent. The target directory may already
hold the schema file; the default directory never reuses an existing admin. Set the latter only when root workspace
registration is part of the approved setup. Inspect every returned file diff.
The response includes `planId`, `expiresAt`, resources and package manager next steps.
`apply` accepts only `planId`. The process retains up to four pending plans with a shared 32 MiB content budget.
Generated files and large diffs are summarized; inspect their complete contents
with `read_plan_file` before approval, or query `describe_resources` with the
`planId` (and a `resource` name) for fields, relations and operation params. A
refresh plan carries a `summary` of the schema changes; show it with the diffs.
`optionalSteps` lists the Playwright setup that `check_ui` needs. Resource previews are bounded; use
`installationPath` to inspect all answers in the planned config.

Use `probe` with `url`, `allowRead: true` and the environment only after consent;
production and unclassified non-loopback origins, including private-network and
link-local addresses, also need `allowProduction: true`. Environment labels never
grant an exception. Only loopback and the exact origin classified as non-production
by the user in the saved interactive interview are exempt, unless explicitly
classified as production. It returns inferred shape without
sample values. No files are written. For durable probe input, use the CLI's
`probe --output` command after approval, then use `source: "probe"` with that local
JSON snapshot. Local OpenAPI references must be bundled; no hidden URL fetching.

`plan` with `refresh: true` takes the same source/location options and optional updated answers;
it reuses saved answers otherwise. It preserves user overrides and auth hooks.
`doctor` is offline. `validate` checks config and installed Steiger; use
`skipSteiger: true` only for a preliminary schema check before installing dependencies.
`conform` first reads one row of every list and opens it through the item route; a list
id the route does not open fails with the key that does (`Set idField: "slug"`). It then
runs contract probes with explicit `allowRead`, separate production consent,
`url`, `dir` and a trusted local `fixture` module exporting `fixtures`. Each fixture
identifies a resource, known records, missingId and expected queries. The fixture
module executes locally and may have side effects; its network transport permits
only reads. The current read-only transport rejects GraphQL POST operations;
use local GraphQL fixtures for adapter contracts.

## Dev proxy and auth

Generated apps proxy the API in development when `VITE_API_URL` is a path and
`API_PROXY_TARGET` names the API (`.env.development`). To add request headers to
proxied calls (a gateway assertion, a signed dev identity), create
`src/app/dev-proxy.ts` exporting `headers(): Record<string, string> |
Promise<Record<string, string>>`; the dev server loads it on each proxied
request, and `vite.config.ts` stays as generated. Those headers carry the
developer's credentials, so they are added only to same-origin requests that carry
the app client's development marker (`x-admigo-dev`, sent only by dev builds and
stripped before forwarding; generated `src/app/auth.ts` passes `fetch: devFetch` so
sign-in and current-user reads carry it too), and only while the dev server listens on loopback; a
cross-site page, another local origin or a LAN client gets nothing. Use it when the backend's CORS
does not allow the admin's origin or a cookie session must stay first-party; cookie
sessions on another origin get it from the start. When the schema's server is a
local URL without a port (a framework's app-URL default), interactive init asks for
the local backend URL; it sends one HEAD request first only with read consent, under
the usual origin rules. MCP plans report the question in `warnings` without a request.
An admin served on the API's own host takes a path base URL (`--base-url /api`):
requests stay on the admin's origin, `VITE_API_URL` is that path and no CORS or
proxy setup is written. Init warns when every schema path already starts with
the path, and `--base-url /` then sends the schema paths as they are.
The final summary names the setting to change: `API_PROXY_TARGET` in
`.env.development`, or `VITE_API_URL` in `.env.local` without the proxy. The installer fills sign-in, current
user, sign-out and CSRF endpoints from the schema; check them against the backend. HTTP
Basic keeps the sign-in for the tab with `storage: "session"`; API keys do by default.
`remember: { days: 30 }` on Basic, API key or token sign-in adds a "Keep me signed in"
checkbox; ticked, the sign-in outlives the tab for that many days, encrypted in IndexedDB
(never in web storage) and forgotten on sign-out or a 401. Script injected into the admin
can still use it while it lasts, so prefer the backend's cookie session (`kind: "session"`)
when it has one; `doctor` notes when the option is on.
The sign-in kind follows the schema's security schemes. Without one, a backend that
signs in through a social route (`/auth/social/{provider}`) gets token sign-in with a
`redirect` (its OAuth callback must send the browser to the admin's
`/sign-in/callback?token=<token>`); one with no sign-in operation but a current-user
read (`GET /admin/session`, `/me`) gets `kind: "gateway"`, sign-in at a gateway in front
of the host (an identity-aware proxy: no sign-in page, any 401 shows a notice to
reload; set `label`, `ended: { title, description }` and `signOutUrl` in
`src/app/auth.ts`, and sign proxied dev requests from `src/app/dev-proxy.ts`); a Laravel
backend and anything else get a cookie session. The plan says which it guessed and
why, so confirm it with the user or pass `answers.auth`. A schema read from a URL (with
consent) settles the sign-in kept at its default the same way once it is read, and the
plan names the declared scheme. Basic and API-key sign-in check credentials on the
current-user read, else on a parameterless status call (`/status`, `/ping`,
`/auth/check`), else on the first list.
The admin's name comes from the project's `package.json` name, else the Git
repository name (`origin`), else the folder, so a checkout named `shop-admigo2`
still says "Shop"; generic names such as `app` or `laravel` are skipped.
Suggested menu groups come from path namespaces (`/catalog/makes`) and from schema
tags shared by several resources; a one-entry tag group is left out when the tag
only repeats the resource's name or also covers resources kept out of the menu
(reports, nested lists).

New admins build for a strict Content-Security-Policy (`default-src 'self'`, no
`'unsafe-eval'`): `src/app/strict-csp.ts` switches Zod to jitless and must stay the
first import of `src/app/main.tsx`, and `vite.config.ts` keeps
`build.assetsInlineLimit: 0` so no font or image becomes a `data:` URL. In an older
admin add both by hand.

## List parameters

The importer binds a list's declared query parameters to fields: `status`, `name[]` and
plural arrays (`statuses`, `roles`, `ids`) filter their singular field; `x_from`/`x_to`,
`x_gte`/`x_lt` (exclusive upper bound),
`min_x`/`max_x` and a bare `from`/`to` pair become one range filter (`date` for the bare
pair, `days_since_activity` for `days_since_activity_from`); typed parameters without a
field (`referrer_id`, enums, booleans, dates) become filter-only fields. A `sort_by` +
`sort_direction` pair is kept in `listing.sort`; a lone `sort_by` enum of field names
becomes a one-direction sort (`listing.sort: { param }`, fields `sortDirection: "desc"`)
that sends the bare key. Free-text parameters that match no
field are listed in `listing.ignored`, left unset and named in the plan output; add a
filter field for one in an override (`fields: { phone_prefix: { type: "string",
filterOps: ["eq"], filterParams: { eq: "phone_prefix" } } }`) to use it. `validate`
still reports parameters the mapping cannot encode (object or `filter[x][op]` shapes).
A paged list whose spec leaves its rows untyped (`{ data: string, meta }` with a `page`
or `cursor` param, as Scramble writes some Laravel lists) imports as a list resource,
never as a settings document; the plan output says "rows have no schema". Ask the
user which fields the rows carry and declare them in an override (`fields: { title:
{ type: "string" } }`) before you place the list.

## Refresh and upgrade

`init --refresh` (or `plan` with `refresh: true`) compares the new schema with the app.
Without `--yes` or a confirmed prompt it only reports; `--dry-run` never writes. Likely
renames are rewritten in overrides once confirmed; overrides that still name removed
fields fail the refresh until fixed. New resources are offered one by one. A standalone
or workspace choice is remembered. An admin built without the installer (no
`export const installation` in `src/admin.config.ts`) is adopted by
`admigo init --refresh --source <kind> --input <schema>`: it writes the saved answers,
`src/admin.policy.ts` and per-resource provenance, keeps the existing overrides and
adapter options, and adds no Orval setup the app does not already have.

Init proposes saved views per list: a default "All" view with every row, newest
first by the record's own event date (`placed_on`, `issued_at`) or else its
creation date, at the page size the list declares as its
default, and queue views (pending, failed, in review…) beside it, never as the
default. Edit or replace them in `views` of the resource.

`admigo upgrade` updates the app's and the repository's Admigo packages together,
moves Admigo entries in npm `overrides`, Yarn `resolutions` and pnpm overrides
(`package.json` or `pnpm-workspace.yaml`) to the same range, restores every file if
the install fails, applies config migrations, refreshes skills you did not edit, clears the Vite cache and
lists changelog entries since the installed version (a build from unreleased sources
says that its notes are not available instead). Restart the dev server afterwards: one
started before the upgrade keeps serving the old packages, and the upgrade names its port
when this app's dev server still answers on its port (it never stops the server).
On Windows the install leaves the running `node_modules\.bin\admigo.cmd` as it was,
since cmd.exe is still reading it, and writes the new launcher once that command exits.
For local builds pass `--from <folder-of-tarballs>` (or comma-separated `.tgz`
paths): entries keep `file:` specs pointing at the new tarballs, same-version
tarballs are reinstalled (stale lockfile entries are dropped first), and a
`file:` spec of a package the folder lacks stays as it is. Without `--from`, the
upgrade leaves local builds: `--to <version>` (or the newest release) replaces every
`file:` and tarball spec in the dependencies with that registry version and drops
the Admigo override entries (Yarn `resolutions`, npm `overrides`, pnpm overrides)
that pointed at local tarballs, so `admigo upgrade --to <version> --yes` moves an
app from a local build to the npm release. Specs are relative to the manifest that
holds them, and every Admigo package is also pinned to its tarball where the manager
reads overrides (Yarn `resolutions`, npm and bun `overrides`, `pnpm-workspace.yaml`),
at the workspace root for a member, so the packages' exact-version dependencies on
each other install from the tarballs too. `--to` takes a version, never a path, and
installs exactly that version whenever it differs from the installed one (an older
one gets a notice).

Both `admigo upgrade` and `init --refresh` check a hand-written `display.navigation`
against the resource roles: a child, monitor or statistics resource listed as a
row, more than 9 top-level entries or more than 7 in a group. They print the
problems and a diff per fix: `--navigation rewrite` keeps the groups and labels and
takes out what roles place elsewhere (children inside their parent, monitors on the
Status page, reference tables in the Data hub), offered only when the result fits
the budget; `--navigation drop` removes the key so the menu follows roles;
`--navigation keep` leaves it. Without the flag a prompt asks; with `--yes` and no
prompt nothing changes and the command to run is printed. `--dry-run` prints the
diffs only. Over MCP, pass `navigation` to `plan` with `refresh: true`.
The command says it updated the file only when the file changed, and that there is
nothing to change when the menu already follows the roles (also when `--navigation
rewrite` or `drop` meets a menu that breaks no rule, dry run included, and in the
MCP plan warnings); read the file back after
a fix and expect every group to have lost the rows the diff took out.
The refresh summary's "Not in display.navigation" list holds only entities the
menu would show ungrouped: roles from the resolved config (a `role` or `parent`
override wins over the inferred one) keep children, monitors, statistics and
reference tables bound for the Data hub off it, and the role notes say "role set
in config" for an overridden role. Its group hint comes only from a schema tag or
path segment that not every resource shares; without one, place the resource by
hand or give it a role.
Prerelease versions are pinned exactly (a caret range on a prerelease can resolve
to another build); `init --tarballs <folder-of-tarballs>` installs a new app from
local tarballs with `file:` specs. The CLI tarball runs on its own, so a new app
starts from local builds with `npx --package <folder>/admigo-cli-<version>.tgz
admigo init --tarballs <folder>` (or `pnpm dlx --package …`), with no other
package passed and nothing fetched from the registry under `@admigo`. The
`create-admigo` and `@admigo/mcp` tarballs also run on their own:
`npx --package <folder>/create-admigo-<version>.tgz create-admigo --tarballs
<folder>` and `npx --package <folder>/admigo-mcp-<version>.tgz admigo-mcp`.
`admigo doctor` reports a newer release; on a local build it names the
`admigo upgrade --to <release>` command that moves the app to the registry.

## Verify and iterate

Run the returned install, generation and build commands from the returned directory.
For OpenAPI, generation and MSW initialization follow dependency installation.
Run `admigo validate` and `admigo doctor` (it also says whether site icons load
from an external host). Fix config or integration issues and repeat;
doctor exits 1 while it finds problems. Then work through the "After installing"
checklist of the customize skill and run `admigo check ui --sign-in` against the
running admin; it must be clean signed in, and again after every section you add.
Read the init plan's structure lines before applying: each resource role, parent,
title field and related-list page size comes with its reason, and "has no record
route" lines name children whose rows show in place instead of opening.
Use `admigo conform` against authorized fixture data when query mapping needs checking.
Verify sign-in, a list, a record and permitted actions in the browser; do not report
success from file generation alone. Fix backend gaps only through a separately
approved backend change with tests.

Keep overrides in `admin.config.ts`; do not hand-edit `admin.generated.ts` or
`admin.policy.ts`. Put custom UI in the generated app's FSD layers and consume public
Admigo exports. Do not import internal package files or fork the adapters.
