# Admigo contributor reference

Node 24+; pnpm 12.18.0 is the lockfile and release manager. Install with
`pnpm install --frozen-lockfile`. Before browser tests, run `pnpm browsers:install`.
Run commands and formatting from the repository root. Other contributor managers
and their constraints are documented in CONTRIBUTING.md.

- `packages/core`: public runtime, config, REST/OpenAPI, PostgREST, GraphQL and adapter contracts.
- `packages/ui`: React UI, Feature-Sliced Design layers, public components and styles.
- `packages/cli`: detection, interview, sources, generation, maintenance and client installers.
- `packages/create-admigo`: executable forwarding to the CLI parser.
- `packages/mcp`: stdio build tools using `@admigo/cli/operations`.
- `examples`: Lumen Store, Teamflow and Fleetwatch backends and admin examples.
- `tooling`: workspace, release, package and public-content checks.

Use public package exports across package boundaries. Reuse the CLI operations
for build integrations. Keep core backend-neutral and keep UI-specific work in UI.
Use maintained dependencies already chosen by the project; declare every import's
dependency for strict pnpm and packaged PnP installations. Internal dependencies pin
the exact shared workspace version; do not introduce `workspace:` ranges.

Write a failing behavior test before implementation. Code must have no comments.
Keep schema-derived outputs generated; do not hand-edit fixture snapshots.
Preserve user config and other MCP servers. Live backend reads require consent;
production requires separate consent. Admigo has no telemetry. No credentials in
files, URLs or diagnostics. Backend changes require a separate explicit task.

Before committing run `pnpm lint`, `pnpm typecheck`, `pnpm build`,
`pnpm format:check`, `pnpm test` and `node tooling/audit-public.mjs`.
Lint requires zero warnings. Before finishing, run `pnpm test` twice and
`pnpm --filter @admigo/cli test:e2e` for the packaged CLI/MCP matrix.
For package changes also run `pnpm release:check` and `pnpm check:packages`.
Public API changes update the committed reports via `pnpm api:update`.

Add a changeset for published behavior. Releases use `1.0.0-beta.N` and the `beta`
dist-tag; only the protected release workflow publishes. Use concise scoped conventional
commit subjects of at most 50 characters, bodies wrapped at 72, and no trailers.
Never commit private planning material or local environment files.
