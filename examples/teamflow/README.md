# Teamflow

A local, backend-only Supabase example with PostgreSQL 17, PostgREST and GoTrue.
Requires Node 24+, pnpm and Docker Compose on macOS or Linux.

```sh
pnpm example:teamflow
pnpm example:teamflow:test
pnpm example:teamflow:spec
pnpm example:teamflow:down
```

The Compose project is `teamflow`. PostgREST is at <http://localhost:8090>,
GoTrue at <http://localhost:9999>, and PostgreSQL at `localhost:54329`
(database `teamflow`, user `postgres`, password `teamflow-local-postgres`).
Ports bind to loopback. Credentials and signing keys are fixed local fixtures.
Set `TEAMFLOW_PROJECT`, `TEAMFLOW_REST_PORT`, `TEAMFLOW_AUTH_PORT` and
`TEAMFLOW_DB_PORT` to run a second stack beside the default one; the tooling
then targets that project and those ports.
The stack is separate from Lumen and does not require its services.

Start applies numbered SQL migrations and resets the seed. Applied migrations
are checksum-checked; add a migration instead of editing an applied file.
Tests start the stack if needed, discover every `test/**/*.test.ts` file and run
them serially in one Node test invocation with a single combined summary. Each file
resets the seed through `setup()`; edge cases load their additional SQL fixtures
there. The runner restores the seed after success or failure and checks its
fingerprint after a successful run. Stop preserves the volume;
`docker compose -p teamflow -f examples/teamflow/compose.yaml down -v` removes it.

The runner signs in through GoTrue and passes `TEAMFLOW_OWNER_JWT`,
`TEAMFLOW_MEMBER_JWT`, `TEAMFLOW_VIEWER_JWT` and `TEAMFLOW_OUTSIDER_JWT` to every
test file. It also passes `TEAMFLOW_REST_URL`, `TEAMFLOW_AUTH_URL` and
`TEAMFLOW_JWT_SECRET`; these default to the local Compose endpoints and key and
can be overridden in the invoking environment. Compose uses the same signing
key override. Run tests through `pnpm example:teamflow:test` so authentication,
fixtures and cleanup are available. No service-role JWT is used for application
requests except to assert that PostgREST rejects it.

The deterministic seed contains five organizations, 60 users, 62 memberships,
40 projects, 3,000 tasks, 30 labels, 3,290 task labels, 6,036 comments, 14,308
activity records and 26 invitations. Northstar Design and Harbor Logistics keep
the uniform fixtures the tests count on, with dates in October and November 2026. Juniper Health, Fieldwork Energy and Cedar Learning hold demo data from
August to November 14, 2026, each with its own shape: steady work at Juniper, a
storm-week surge at Fieldwork and fast growth at Cedar. Tasks follow working
hours and a weekday rhythm, step through their statuses with recorded status
changes, and carry varied priorities, labels and 0–5 comments. Profiles have no
avatar URLs.

Sign in with `POST http://localhost:9999/token?grant_type=password`, sending
JSON `{ "email": "maya.chen@northstar.test", "password": "teamflow-local-password" }`.
Use the returned `access_token` as `Authorization: Bearer <access_token>` on
PostgREST requests. Refresh with GoTrue's `refresh_token` grant.
Public signup is disabled; all 60 seeded accounts share this local password.

| Account                     | Organization     | Role   |
| --------------------------- | ---------------- | ------ |
| maya.chen@northstar.test    | Northstar Design | owner  |
| leo.martins@northstar.test  | Northstar Design | member |
| amara.okafor@northstar.test | Northstar Design | viewer |
| sofia.reyes@harbor.test     | Harbor Logistics | owner  |
| lucia.moreno@cedar.test     | Cedar Learning   | owner  |
| lucia.moreno@cedar.test     | Juniper Health   | member |
| lucia.moreno@cedar.test     | Fieldwork Energy | viewer |

All twelve public tables enforce membership-based RLS. Profiles are visible
only to people sharing an organization. Viewers read only. Members write tasks,
task labels, their own comments and their own profile. Owners also manage their
organization, projects, labels, memberships, invitations and subscription.
Owners can moderate comments. Audit and monthly usage rows are server-written.
Composite foreign keys prevent cross-organization relationships. The final owner
cannot be removed, and memberships cannot exceed the subscription's seat count.

The `service_role` database login is reserved for seeding and cannot be assumed
by PostgREST. Auth, migration history and private helpers are not exposed by the API.

Tasks start in `backlog`. Allowed transitions are `backlog → todo`,
`todo → backlog/in_progress`, `in_progress → todo/review`,
`review → in_progress/done`, and `done → todo`. Direct updates enforce the same
rules and write activity and monthly usage. Moving a task to `done` stamps
`completed_at`, leaving `done` clears it, and clients cannot write it; the seed
takes it from each done task's last recorded move to `done`. Usage counters count creations and
transitions in UTC months; deleting a resource does not reduce them.

RPCs are available as JSON `POST /rpc/<name>` requests:

| Function                 | Parameters                                                                 | Result                                                            |
| ------------------------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `accept_invitation`      | `p_token`                                                                  | Accepted or expired invitation                                    |
| `create_invitation`      | `p_organization_id`, `p_email`, `p_role`, optional `p_expires_at`          | `invitation` and its one-time `token`                             |
| `transition_task_status` | `p_task_id`, `p_status`, optional `p_expected_status`, `p_organization_id` | Updated task                                                      |
| `bulk_move_tasks`        | `p_task_ids`, `p_from_status`, `p_to_status`, optional `p_organization_id` | Updated tasks                                                     |
| `my_permissions`         | optional `p_organization_id`                                               | `resource`, `role`, `can_create`, `can_update`, `can_delete` rows |
| `organization_usage`     | optional `p_month`                                                         | One usage, plan and seat row per organization of the caller       |
| `usage_aggregates`       | `p_organization_id`, `p_from`, `p_to`                                      | `day`, `status`, `task_count` rows                                |

Owners issue invitations with `create_invitation`: the server draws a random
32-byte token, stores only its SHA-256 hex `token_hash` and returns the token
once beside the new invitation, so build the invitee's link from that answer.
Expiry defaults to seven days and must fall within 30. Owners can still insert
invitations directly with a lowercase email, role, expiry and a `token_hash`
derived from a random token of at least 32 bytes. The raw token is never stored. Acceptance requires the matching
confirmed GoTrue email. Existing memberships retain their role. Expired tokens
return an `expired` row without granting access; revoked or replayed tokens
return `409`. Full subscriptions reject acceptance without consuming the token.

Bulk moves accept 1–100 distinct IDs and are atomic: a missing or inaccessible
task, stale source status or invalid transition rolls back the entire request,
including activity and counters. Pass `p_expected_status` for a single-task
move to detect concurrent edits. Both moves take an optional `p_organization_id`; when
given, a task outside that organization is reported as not found, so a tenant
scope can fill it like any other RPC argument. `my_permissions` mirrors the role rules above for every exposed table, per
organization of the caller (or only `p_organization_id`), so an admin can hide
or disable what a role cannot change; RLS and grants remain the enforcement, and
members still edit only their own comments. `organization_usage` is deliberately not tenant-scoped: it returns one row per
organization the caller belongs to, ordered by name, with the caller's role, plan,
seats, member count and the monthly counters for `p_month` (any day of the
month, the current UTC month by default; quiet months report zeros). Aggregates count tasks by their UTC creation
day and current status, with inclusive dates spanning at most 366 days. Empty
groups are omitted; the values are not historical daily status snapshots.

PostgREST aggregate functions are enabled, so table reads can group, count and
sum on the server, for example
`tasks?select=day:completed_at::date,value:count()&status=eq.done`. Results stay
under RLS and the 2,000-row `max-rows` cap, and the `authenticated` role has an
8-second statement timeout so an expensive aggregate cannot hold the database.

`example:teamflow:spec` authenticates as a seeded owner and exports PostgREST's
OpenAPI 2.0 document to `packages/core/test/fixtures/teamflow.postgrest.json`,
formatting only that fixture through `pnpm format:stdin`. The backend CI job
starts a fresh stack, tests it, compares the exported fixture, and removes only
the Teamflow project. The data adapter is available as `@admigo/core/postgrest`.

## Admin

`admin/` is a Vite app over the running stack. Start it with:

```sh
pnpm example:teamflow:admin
```

It serves <http://localhost:5174> and proxies `/rest` to PostgREST and `/auth`
to GoTrue (`TEAMFLOW_REST_URL` and `TEAMFLOW_AUTH_URL` override the targets), so
the adapter and sign-in use relative endpoints. Sign-in uses GoTrue tokens with
refresh. Development can skip the sign-in screen: set
`VITE_TEAMFLOW_AUTO_SIGN_IN=true` and the dev email and password from
`admin/.env.example` in `admin/.env.local`; production builds never contain it.
The default demo account is Lucia Moreno, who belongs to three organizations.

The app is generated from the exported OpenAPI fixture with
`pnpm example:teamflow:admin:generate` (build the packages first), which runs
`admigo init --refresh` with the composite foreign keys from `postgrest.config.ts`
as recipe hints (`admin/scripts/recipe.ts`), exactly as for an installed app. Its config hides tenant columns and scopes
every request to the organization chosen in the sidebar, including the
organization arguments of the RPCs (`organization_usage` stays unscoped); tasks
open as a board by status, task labels are embedded as chips, comments show as a
conversation and the home page counts completed tasks by `completed_at` with
server-side aggregates (`aggregates: true`). `my_permissions` feeds
the admin's permission source, so a viewer sees write buttons disabled with the
reason and members cannot reach owner-only changes.

## Adapter checks

From the repository root, run the protocol and fixture contract tests with:

```sh
pnpm exec vitest run packages/core/test/postgrest
```

The MSW contract suite uses the exported PostgREST fixture to check every declared
profile filter and sort, search, pagination, chunked reads, writes, server-side
bulk selection with exclusions, partial outcomes, auth recovery and cancellation.
It preserves JSON objects and arrays. Separate protocol tests cover numeric and
date filters, composite IDs, embedding, RPCs, errors and tenant scope. Aggregates use
PostgREST aggregate functions; cursors and validate-only writes are not
advertised, and usage aggregates are callable RPC operations.

The integration suite probes PostgREST and skips locally when the stack is
unavailable. CI sets `TEAMFLOW_REQUIRED=1`, so an unavailable stack fails there.
Run the same required check locally after starting the stack:

```sh
TEAMFLOW_REQUIRED=1 pnpm exec vitest run packages/core/test/postgrest/integration.test.ts
```

When available it authenticates the seeded owner, member and viewer through
GoTrue, or uses `TEAMFLOW_OWNER_JWT`, `TEAMFLOW_MEMBER_JWT` and
`TEAMFLOW_VIEWER_JWT` if supplied. `TEAMFLOW_REST_URL` and `TEAMFLOW_AUTH_URL`
override the local endpoints. An available stack with broken authentication fails
the suite instead of skipping it.

Live checks cover authenticated introspection, exact default totals, literal text
patterns, multi-word search, cross-organization missing IDs, viewer rejection and
RLS-blocked member single/bulk writes followed by owner re-reads. They also cover
uppercase UUID CRUD, `maxSelectable`, rollback when a selection widens, task/project/
label/comment relations, scoped junctions and RLS-only profiles, GoTrue recovery,
and usage RPC isolation. The live contract exercises reads and writes on temporary
labels. Temporary rows are cleaned in `finally` blocks and seed data remains
intact. These tests run no Docker commands or automatic resets; start the stack
with `pnpm example:teamflow` when needed.

## Adapter configuration

PostgREST's document omits Teamflow's composite tenant foreign keys. Pass the
provided mapping from [`postgrest.config.ts`](./postgrest.config.ts) during
introspection to recover task/project, task/label and comment/task relations:

```ts
import { resolveConfig } from "@admigo/core";
import { createPostgrestAdapter, introspectPostgrest } from "@admigo/core/postgrest";
import { teamflowPostgrestResources } from "./postgrest.config.ts";

const inferred = introspectPostgrest(spec, {
  baseUrl: "http://localhost:8090",
  resources: teamflowPostgrestResources,
});
const config = resolveConfig(inferred.config);
const adapter = createPostgrestAdapter(config, {
  headers: () => ({ Authorization: `Bearer ${session.access_token}` }),
  scope: {
    kind: "filter",
    field: "organization_id",
    value: organizationId,
    resources: { organizations: "id", profiles: null },
    rpc: { usage_aggregates: "p_organization_id" },
  },
});
```

`profiles: null` explicitly relies on RLS because profiles have no organization
column. Resource/RPC mapping names and tenant columns/arguments are checked when
the adapter is created. Related queries scope the junction as well as the child.
The config carries serializable `key`, field `format` and relation `through`
metadata, so saving it does not require retaining `inferred.resources` separately.

Counts default to exact. Explicit planned/estimated counts advertise `total: false`
because their totals are approximate under RLS. Both REST and PostgREST transports
default to `credentials: "include"`. GoTrue refresh is shared across concurrent
401s, including delayed answers from an old session.

Bulk query writes require a narrowing filter or search and reject empty patterns.
They pre-count the exact scoped selection, enforce `resource.bulk.maxSelectable`,
and use `handling=strict,max-affected=<count>` for an atomic bound. Single writes
and ID chunks are also bounded. Deploy against a server supporting these
preferences; a widened selection is a conflict, and readable rows blocked by write
RLS produce an explicit failure.

The adapter keeps `validateOnly: false`. To check a server's optional rollback
support in a deployment doctor, enable `db-tx-end = "commit-allow-override"`, send a
disposable write with `Prefer: tx=rollback,return=representation`, require
`Preference-Applied` to confirm `tx=rollback`, and re-read to prove nothing changed.
Clean up if rollback was ignored. This server check does not enable adapter
validation. See the core [rollback check recipe](../../packages/core/README.md#server-opt-in-rollback-check).
