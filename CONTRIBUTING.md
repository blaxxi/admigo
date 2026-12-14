# Contributing

Use Node.js 24 or newer, including when installing with Bun. Run commands from the
repository root. Use a fresh checkout when switching package managers so their
dependency layouts and local lockfiles do not interfere.
Copy only tracked source files into verification checkouts. Never share or copy
`node_modules`: package-manager links can retain paths into temporary checkouts,
and a frozen install may consider that damaged layout up to date. If this happens,
remove the root and workspace `node_modules` directories and reinstall.

| Manager              | Install                          | Checks, in order                                                     |
| -------------------- | -------------------------------- | -------------------------------------------------------------------- |
| npm 11               | `npm install`                    | `npm run lint && npm run typecheck && npm run test && npm run build` |
| pnpm 12.18.0         | `pnpm install --frozen-lockfile` | `pnpm lint && pnpm typecheck && pnpm test && pnpm build`             |
| Yarn Classic 1.22.22 | `yarn install`                   | `yarn lint && yarn typecheck && yarn test && yarn build`             |
| Yarn Berry 4.18.1    | `yarn install`                   | `yarn lint && yarn typecheck && yarn test && yarn build`             |
| Bun 1.3.12           | `bun install`                    | `bun run lint && bun run typecheck && bun run test && bun run build` |

For Yarn, select the desired release with
`corepack install --global yarn@1.22.22` or
`corepack install --global yarn@4.18.1`. The repository intentionally omits a
`packageManager` field so Corepack does not force contributors onto pnpm.
Yarn Berry uses the committed `nodeLinker: node-modules` setting. Its CI install
sets `YARN_ENABLE_IMMUTABLE_INSTALLS=false` because no Yarn lockfile is committed.
Changesets stays on its compatible 2.x line: 3.x declares Yarn >=4.5.2 and prevents
Yarn Classic from installing. Do not bypass engine checks to upgrade it.

PnP is not supported. A Yarn 4 PnP install succeeds, but `yarn lint` fails with
`steiger: command not found`: Wireit resolves workspace executables through
`node_modules/.bin`, while PnP needs Yarn's generated executable environment.
Supporting it would require a different command dispatch path, plus validation
of the Vite, TypeScript and browser-test loaders. Use the node-modules linker.

Before the first test run, install Chromium with `npm run browsers:install`,
`pnpm browsers:install`, `yarn browsers:install`, or `bun run browsers:install`.
On Linux, append `--with-deps` (`-- --with-deps` with npm) to install system
libraries too. Use `bun run test`, since `bun test` selects Bun's own test runner.
The CLI upgrade tests run pnpm 12.18.0 and Yarn 1.22.22 through Corepack, fetched
with `npm exec` on the first run, so any manager runs them without a global pnpm
or Yarn Classic; that run needs network access to the npm registry.
The contributor checks include the example frontend build, but do not need Docker.
The live Lumen contract tests remain in the separate pnpm CI job.

Installs register the pre-commit hook through `simple-git-hooks` in `postinstall`,
which also runs on Yarn Berry. The hook invokes the installed `lint-staged` CLI
through Node, so Git does not need any particular package manager on its PATH.
Run formatting through the root `format` and `format:check` scripts with your
chosen manager; staged paths are converted to repository-relative paths.

## Workspace and release maintenance

The root `package.json` workspaces array is authoritative. Mirror it in
`pnpm-workspace.yaml`; `tooling/workspaces.test.js` fails on drift and on missing
root build/typecheck tasks. Add task dependencies in the corresponding manifest
when adding a workspace.

Internal dependencies pin the exact local package version, such as
`1.0.0-beta.0`, so a published package always installs the Admigo packages
released with it. npm and Yarn Classic cannot install `workspace:` specifiers. pnpm explicitly enables `linkWorkspacePackages` and
`preferWorkspacePackages`; all supported
managers link matching local versions. The tooling test rejects stale internal
ranges, preventing accidental registry fallback.

pnpm disables dependency hoisting so the gates catch undeclared imports.
`@admigo/ui` declares React runtime peers and an optional React type peer.
`addMissingPeerTypes` links installed types beside libraries that declare runtime
peers. Version-scoped `packageExtensions` supply the missing React peer for
`country-flag-icons` and the missing i18next peer for `i18next-icu`. Review those
extensions when upgrading either package; keep required dependencies explicit
instead of restoring hoisting to hide missing declarations.

Every public package shares one version: the Changesets `fixed` group releases
`@admigo/*` and `create-admigo` together, and `pnpm release:check` rejects
diverging versions or ranges. Changesets updates these ranges when packages are
released. Private examples have
versions and participate in version updates, but are never published or tagged.
`bumpVersionsWithWorkspaceProtocolOnly` is explicitly false. Published manifests
therefore contain usable registry ranges without a package-time rewrite or
repository-relative `file:` links.

Only `pnpm-lock.yaml` is committed. Other JavaScript lockfiles and Yarn install
artifacts are ignored. Bun 1.3 may warn that it cannot import pnpm 12's lockfile
and then resolves the manifest ranges normally. Alternate managers resolve the manifest ranges; their
matrix detects compatibility problems while pnpm remains the reproducible release
gate. After changing dependencies, run `pnpm install` to refresh its lockfile.
Release versioning also refreshes that lockfile before the version PR is created.
Maintainers run `pnpm release:version` for this pnpm-specific lockfile update;
the contributor checks use the same commands under every manager.

## Task runner

[Wireit](https://github.com/google/wireit) executes the existing workspace commands
in dependency order and runs the example watch processes together. Core builds
before UI, and UI builds before its example. Commands run on every invocation;
no task output cache hides a failed check. No custom package-manager detection is needed.
Bun currently prints Wireit's user-agent fallback warning; the checks still run
through Node. Browser tests use four workers, prebundle their lazy portrait
dependency and reset color-scheme emulation before each test for repeatable runs.

`npm-run-all2` handles sequences and parallel commands but would need additional
workspace dispatch scripts. Turbo adds lockfile/package-manager selection and
cache configuration that this small graph does not need. A custom Node scheduler
would duplicate dependency ordering, failure propagation and watch-process cleanup.
Wireit keeps those responsibilities in an existing maintained package.

## Public beta contributions

Use [GitHub Discussions](https://github.com/blaxxi/admigo/discussions) for support.
Use the issue templates for reproducible bugs and scoped feature proposals.
Follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately
through the [security policy](SECURITY.md).

Keep pull requests focused on one behavior. Include a changeset for changes to
published packages and update relevant documentation. Every package ships its
`CHANGELOG.md`, and `admigo upgrade` prints the entries between the installed
and the new version. When a change needs action in an existing app, add a
paragraph that starts with `Migration:` to the changeset; upgrade lists those
first. If the app's files can be fixed mechanically, add an idempotent step to
`packages/cli/src/config/migrations.ts` instead of asking users to edit them. Describe what changed and
how it was verified in the pull request template.

Commit subjects use conventional prefixes and at most 50 characters; wrap bodies
at 72 characters. The `commit-msg` hook (`tooling/commit-msg.mjs`) rejects
messages that break these rules or carry trailers, and drops the conflict list
Git adds to merge messages. Use `build:`, `ci:`, `docs:` or `chore:` for release maintenance.
Do not include trailers or development-tool attribution. Use **Admigo** in public
copy. Code must contain no comments; the existing lint rule enforces this policy.

Run the checks above plus `pnpm format:check`, `pnpm release:check`,
`pnpm check:packages` and `pnpm audit:public` before review. Package checks require
built output. Install Gitleaks to include local secret scanning; CI requires it.
The audit checks full history, so deleting an offending file is insufficient.
Never commit local environment files, private planning material or local tool instruction
files. The reviewed root AGENTS.md and packaged product skill are contributor and
product documentation. Do not rewrite history as part of an ordinary contribution.

Follow [the beta release guide](docs/releases.md) for versioning, adding a public
workspace and the owner's one-time GitHub/npm setup. Publishing requires owner
configuration, successful CI and the protected release environment.

The full text guide is generated from the package guides and skill sources. After
editing those sources, run `node tooling/llms-full.mjs`; tests and CI reject drift.
Inspect reviewed audit exceptions with `node tooling/audit-public.mjs --explain`.
