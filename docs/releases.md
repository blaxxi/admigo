# Beta releases

Admigo publishes `1.0.0-beta.N` versions with the `beta` dist-tag. Core, UI, the
CLI, the project initializer and the MCP package share one version, starting at
`1.0.0-beta.0`. No stable release is permitted by this pipeline.

## Versioning and validation

Add a changeset with `pnpm changeset`. Keep `.changeset/pre.json` in `pre` mode
with tag `beta`. Changesets retains consumed entries during prerelease mode;
do not remove them or run `pre exit` during the beta.

`pnpm release:version` checks the prerelease state, runs Changesets, moves the
MCP Registry entry `packages/mcp/server.json` to the new version, checks the
resulting versions and updates the pnpm lockfile. Generated `CHANGELOG.md` entries
become the notes for GitHub prereleases. The Changesets `fixed` group
`["@admigo/*", "create-admigo"]` releases every public package together, and
internal dependencies pin that exact version, so a published package installs
the Admigo packages released with it. Private examples are never published;
`updateInternalDependents: always` versions them with their pinned dependencies.

`pnpm check:packages` validates every public workspace with publint and checks its
packed tarball with `@arethetypeswrong/cli`. The packages support ESM, so the check
uses the `esm-only` profile. CSS exports are excluded from type resolution; publint
still verifies the exported files. Tarballs are removed even when checks fail.
Core's `@admigo/core/postgrest` subpath is included in both checks; the release
policy requires its JavaScript and declaration exports. The PostgREST changeset
queues the adapter for the next beta, and versioning tests preserve its exports.

`pnpm release:check` and the publishing check require one shared `1.0.0-beta.N`
across public packages, exact internal pins, the metadata, beta tag, public access
and provenance settings, and an MCP Registry entry that matches `@admigo/mcp`'s
`mcpName` and version. After a release publishes `@admigo/mcp`, the workflow
installs a pinned, checksum-verified `mcp-publisher`, signs in with the workflow's
OIDC token and publishes `server.json` to the MCP Registry. `pnpm check:packages` also rejects built output that
imports an Admigo package its manifest does not declare.

Every public package runs `node ../../tooling/release-guard.mjs` as
`prepublishOnly`. It refuses `npm publish` and `pnpm publish` unless they run in
the enabled release workflow on `main` with an OIDC token, so a local publish
never reaches the registry configured in `publishConfig`.
Changing to stable requires a separately reviewed release-policy change.

The publisher uses npm directly with `--tag beta --access public --provenance`.
Changesets 2.x can select `latest` for packages with only prerelease versions and
rejects a custom publish tag in prerelease mode. It therefore handles versioning
and release notes, while the guarded publisher handles registry writes. Registry
errors stop publishing; already published versions are skipped and missing local
tags and missing GitHub release notes can be recovered on a retry. Existing
GitHub releases are left intact. The release action creates GitHub prereleases
from those tags and package changelogs.

## One-time GitHub setup (owner)

1. Resolve the complete-history audit findings before public exposure. Do not
   hide historical findings behind a baseline. The owner/controller controls
   history remediation and the decision to make the repository public.
2. In **Settings → General → Features**, enable **Discussions**. Create a Q&A
   category for support. Enable Issues and the Sponsors button. GitHub Sponsors
   must be active for `blaxxi` for the funding link to work.
3. In **Settings → Code security**, enable **Private vulnerability reporting**,
   secret scanning and push protection when available. In **Settings → Moderation →
   Reported content**, enable reports to repository moderators.
4. In **Settings → Rules → Rulesets**, protect `main`: require pull requests,
   owner review and successful CI checks, including **check**, all five
   **Contributor / …** jobs, **contract-lumen** and **Public repository audit**.
   Require branches to be current and prevent force pushes and deletion.
5. In **Settings → Actions → General**, allow the actions referenced by the
   workflows and enable **Allow GitHub Actions to create and approve pull requests**.
   Workflow-level permissions grant only the release job write access.
6. In **Settings → Environments**, create **npm-beta**, restrict deployment to
   `main`, and require an owner reviewer. The name must match npm exactly.
7. Leave **Settings → Secrets and variables → Actions → Variables →
   BETA_RELEASE_ENABLED** unset or `false` until npm setup and the public audit
   are complete. Do not add a permanent npm publishing token.
8. When the owner/controller has made the source public and all setup is done,
   set **BETA_RELEASE_ENABLED** to `true`. A successful **CI** push run on `main`
   triggers **Release**. Approve the environment deployment. Release rejects a
   completed CI run if its commit is no longer the current `main` tip.

A version PR created with `GITHUB_TOKEN` does not automatically trigger another
workflow. Close and reopen that PR as a maintainer to trigger its pull-request CI,
then merge only after the required checks pass. The resulting push triggers CI
and then Release. No workflow dispatch bypasses the CI gate.

## One-time npm setup (owner, for each package)

The package names are `@admigo/core`, `@admigo/ui`, `@admigo/cli`, `create-admigo`
and `@admigo/mcp`. Configure only packages that exist; repeat this setup as each
new workspace becomes ready.

1. Enable 2FA on the owner account. Ensure it can publish in the `@admigo` scope
   and owns the unscoped `create-admigo` name before releasing that package.
2. npm requires an existing package before trusted publishing can be configured.
   If the name has never been published, perform the first beta publication as
   the owner, using an explicitly approved, temporary GitHub-hosted bootstrap
   workflow on the public repository. Keep **BETA_RELEASE_ENABLED=false**.
   Use Node 24, npm 11.13.0, `id-token: write`, the `npm-beta` environment and
   the same successful-CI commit, frozen install, build and package checks as
   `release.yml`. Supply a short-lived granular npm publish token through
   `NODE_AUTH_TOKEN` and `actions/setup-node`'s `registry-url` setting only in
   that temporary workflow. Set `BETA_RELEASE_ENABLED: "true"` only in the
   publish step's environment so the package publish guard accepts it. After
   `node tooling/check-beta.mjs`, publish the built packages in dependency order
   with:

   ```sh
   npm publish ./packages/core --tag beta --access public --provenance
   npm publish ./packages/ui --tag beta --access public --provenance
   ```

   Do not publish an empty placeholder or disable provenance. Delete the temporary
   workflow and secret and revoke its token immediately after the initial publish.
   Repeat this owner-controlled bootstrap for future packages only when needed.
   The regular release workflow has no npm token fallback.

3. On **npmjs.com → package → Settings → Trusted Publisher**, choose **GitHub
   Actions** and enter these exact values:

   | Field                | Value                       |
   | -------------------- | --------------------------- |
   | Organization or user | `blaxxi`                    |
   | Repository           | `admigo`                    |
   | Workflow filename    | `release.yml`               |
   | Environment name     | `npm-beta`                  |
   | Allowed actions      | Enable direct `npm publish` |

4. Save the publisher. After verifying OIDC publication, set **Publishing access →
   Require two-factor authentication and disallow tokens** and revoke obsolete
   automation tokens. Do not enable standalone dist-tag management for this workflow.
5. Create a new changeset for the next beta after bootstrap so the trusted
   publisher completes a real publish. Complete that first trusted publish within
   two days of configuration; otherwise delete and recreate the expired publisher.
6. Verify `npm view <package> dist-tags --json` points `beta` at the intended
   `1.0.0-beta.N`, and verify the npm package page shows its provenance. First-time
   npm publication may also create a `latest` tag; inspect it and have the owner
   remove it with `npm dist-tag rm <package> latest` if present. The pipeline never
   requests that tag or publishes a stable `1.0.0` version.

Provenance requires public source and a public package. The release workflow
stays disabled while the repository is private. Trusted publishing requires npm
11.5.1 or newer on GitHub-hosted runners; the workflow pins a newer compatible client.

Sources: [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/),
[npm first-publication limitation](https://github.com/npm/cli/issues/8544),
[Changesets prereleases](https://github.com/changesets/changesets/blob/main/docs/guide/prereleases.md).

## Adding a package

Name the package `@admigo/<name>` so it joins the fixed group, create the
workspace at the current shared version, add its build/typecheck tasks to the root graph,
and copy the metadata contract from core. Set the repository directory to the
actual workspace path, include a README and MIT license, expose built JavaScript
and declaration entrypoints, and preserve CSS in `sideEffects` if applicable.
Executable packages must also declare their built `bin` entries and the
`prepublishOnly` guard. Pin internal dependencies to the shared version.

Add a changeset for the new package and its name to the release-policy allowlist.
The next version PR moves it with the rest of the group to the next beta number.

## Public audit

Run `pnpm audit:public` in a full checkout. It checks current tracked and unignored
files, every reachable commit message, deleted historical paths and every reachable
file blob across all local refs. A shallow checkout fails. Only locations and
object IDs are printed for content findings, never matching source text.

List names that must stay private in `private-names.local` at the repository root,
one per line. Git ignores the file. The audit reports current paths and lines that
contain a listed name, ignoring case; it does not check history for them.

`pnpm test` exercises the auditor using small temporary Git repositories with
isolated configuration and fixed commit metadata. `pnpm audit:smoke` runs the
single real-repository smoke test separately, only in the **Public repository
audit** CI job with full history. It is outside the regular test suite.

`pnpm audit:public` also runs the existing lint rules, including the no-comments rule.
If Gitleaks is installed, it scans complete Git history and a temporary snapshot
of current publishable files with redaction, including merge changes and all refs.
Without Gitleaks the local command prints a warning that no secret scan ran;
CI and `--require-gitleaks` fail. CI installs and runs Gitleaks through its
[maintained v3 action](https://github.com/gitleaks/gitleaks-action) before dependency
installation, removes the action's generated SARIF report, then runs the same
audit with `--require-gitleaks`.
The personal `blaxxi` repository does not need an action license. If ownership
moves to an organization, configure its Gitleaks action license first.

`tooling/audit-public-allowlist.json` records reviewed exceptions with a reason.
Only `examples/lumen-store/.env.example` and
`examples/lumen-store/admin/.env.example` are allowed environment paths. They
contain public local demo values and remain subject to content and secret scans.
Historical content exceptions require both an exact path and an exact blob ID:
six reviewed third-party demo blobs across two ReUI examples, and one historical
Lumen Store ignore file. They never exempt current contents, other paths, new
blobs, commit messages or secret scans.

Tool-specific editor and agent ignore entries belong in the local Git exclude,
not tracked `.gitignore` files; the audit rejects them in current files. Other
forbidden local configuration, environment files, private planning files and tool
instruction files must never be committed. Deleting a file from the current tree
does not remove it from history. Audit failures block release until the owner
resolves them; this command never rewrites history.
