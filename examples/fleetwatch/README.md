# Fleetwatch backend

European logistics example using Python 3.13, FastAPI, Strawberry, async SQLAlchemy 2, Alembic, PostgreSQL 17 with PostGIS, and Keycloak, with an Admigo admin in `admin/`.

Run from the repository root:

```sh
pnpm example:fleetwatch
pnpm example:fleetwatch:test
pnpm example:fleetwatch:schema
pnpm example:fleetwatch:down
```

The Compose project is `fleetwatch`. GraphQL and its interactive explorer are at `http://localhost:8070/graphql`; readiness is `/health`. Keycloak is at `http://localhost:8082` and PostgreSQL at `localhost:54330` (database, username and password: `fleetwatch`). Ports bind to localhost. These services and volumes are independent of Lumen. Keycloak uses port 8082 to avoid an existing local service on 8081.

Startup applies migrations and seeds an empty database. Repeated startup preserves data. To rebuild the demo dataset explicitly:

```sh
docker compose -p fleetwatch -f examples/fleetwatch/compose.yaml exec -T api uv run --frozen python -m fleetwatch.seed --reset
```

The seed anchors time at the start of the current UTC day, so a fresh seed always has recent history and upcoming work; everything else is deterministic: 200 vehicles, 300 drivers, 20,000 trips (fewer on weekends, planned trips spread over the next 45 days), 40,000 ordered stops, 20,000 shipments, incidents of five kinds named after the depot they happened near, and 1,000,000 telemetry points across the preceding 90 days. It includes Lisbon, Porto, Madrid, Barcelona, Paris, Lyon, Berlin and Munich. Telemetry uses chunked PostgreSQL COPY and rebuilds its secondary indexes inside the seed transaction. PostgreSQL/PostGIS builds natively on ARM and x86.

## Authentication

Realm `fleetwatch` imports users `dispatcher`, `driver`, and `auditor`, all with password `fleetwatch-demo`. The administrative login is `admin` / `fleetwatch-admin`. These are local demo credentials.

Client `fleetwatch-cli` supports password grants for testing; `fleetwatch-web` is a public authorization-code client with PKCE. Access tokens must have audience `fleetwatch-api`. Get a token:

```sh
curl -s http://localhost:8082/realms/fleetwatch/protocol/openid-connect/token \
  -d grant_type=password -d client_id=fleetwatch-cli \
  -d username=dispatcher -d password=fleetwatch-demo
```

Send `Authorization: Bearer <access_token>` with GraphQL requests, including introspection. Validation checks RS256 signatures against cached JWKS, issuer, audience, expiry, issued-at and not-before claims. Unknown signing keys refresh the JWKS cache. `OIDC_ISSUER`, `OIDC_JWKS_URL`, `OIDC_AUDIENCE`, and `DATABASE_URL` are configurable; internal JWKS routing does not change the external issuer.

Dispatchers can read and mutate everything. Auditors can read everything. Drivers can read their own trips, the vehicles assigned through those trips, and those trips' stops, shipments and incidents. They can transition only their own trips. Other collections and dashboards are forbidden. Driver identity uses the verified subject, never a client-provided driver identifier.

## Admin

`admin/` is the Admigo admin for this API. With the stack running, build the UI package once and start the dev server on port 5176:

```sh
pnpm --filter @admigo/ui build
pnpm --filter fleetwatch-admin dev
```

Open `http://localhost:5176`, choose **Continue with Keycloak** and sign in as `dispatcher`, `driver` or `auditor` with password `fleetwatch-demo`. The admin uses `fleetwatch-web` with authorization code and PKCE; the realm allows redirects from ports 5175, 5176 and 5194 to 5199. A Keycloak volume created before these redirect URIs were added keeps its old client; add the URIs in the Keycloak admin console or recreate the `keycloak-data` volume. Signing out also ends the Keycloak session, so another role can sign in. Development can skip the sign-in screen: set `VITE_FLEETWATCH_AUTO_SIGN_IN=true` and the dev username and password from `admin/.env.example` in `admin/.env.local`. The dev server then signs in with a password grant on `fleetwatch-cli`, proxied through `/realms` to `FLEETWATCH_KEYCLOAK_URL` (default `http://localhost:8082`), so any dev port works; signing out shows a username and password form for the other roles. Production builds never contain it. Browser automation without the flag signs in through the Keycloak form. Vite proxies `/graphql` to `FLEETWATCH_API_URL` (default `http://localhost:8070`); `VITE_FLEETWATCH_ISSUER` overrides the issuer.

`pnpm example:fleetwatch:admin:generate` (build the packages first) refreshes the admin from the SDL export with `admigo init --refresh`, exactly as for an installed app: it writes `admin/src/admin.generated.ts`, `admin/src/admin.policy.ts`, the saved answers and GraphQL adapter metadata in `admin/src/admin.config.ts` and the `admin/schema.graphql` snapshot; never edit those by hand. Enum filter wire values and the aggregate bindings behind the dashboard are declared in `graphqlBindings` in `admin/src/admin.config.ts`; the recipe in `admin/scripts/recipe.ts` turns each binding into the matching `<resource>Aggregate` query for the introspection. CI fails when the committed output is out of date.

## GraphQL

The SDL export is `packages/core/test/fixtures/fleetwatch.graphql`. Introspection remains enabled. Every entity implements `Node`, with opaque global IDs and `node(id:)` lookup. Entity queries, dashboard group queries and `latestPositions` use connections with `edges`, `pageInfo`, and `totalCount`.

Use `first`/`after` or `last`/`before`; pages default to 25 and cap at 100. Cursors use keyset comparisons with a unique ID tiebreaker and bind to the entity, filters, ordering and permission scope. They remain stable across insertions and deletions before the page. Editing a record's sort value can move that record between pages. `totalCount` counts all authorized filtered records, independently of cursor bounds.

Each resource has typed filters and ordering. Operators include `eq`, `in`, `gte`, `lte`, and literal case-insensitive `contains` as appropriate. Foreign keys and ID filters accept global IDs. Time filters require timezone-aware timestamps. Geographic filters use PostGIS bounding boxes; west greater than east crosses the antimeridian. Trips expose ordered, paginated `stops`.

```graphql
query {
  trips(
    first: 20
    filter: { status: { in: ["planned", "delayed"] } }
    order: { field: SCHEDULED_START, direction: ASC }
  ) {
    totalCount
    edges {
      cursor
      node {
        id
        status
        scheduledStart
        stops(first: 10) {
          edges {
            node {
              sequence
              name
              latitude
              longitude
              eta
            }
          }
        }
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
```

All eleven entities have create, partial update and delete mutations. Results carry a node or deleted ID and typed errors (`FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `CONFLICT`, `INVALID_TRANSITION`). References use restrictive deletion. Trip status changes use `transitionTrip`; new trips must start planned. Allowed transitions:

| From                 | To                               |
| -------------------- | -------------------------------- |
| planned              | dispatched, cancelled            |
| dispatched           | in_transit, delayed, cancelled   |
| in_transit           | delivered, delayed, cancelled    |
| delayed              | in_transit, delivered, cancelled |
| delivered, cancelled | terminal                         |

Dispatch checks driver and vehicle availability under locks. Delivery records actual timestamps and shipment delivery times. `bulkDispatch(ids:)` accepts up to 100 trips and preserves input order, committing successful items and returning per-item errors for failures.

`dashboard` returns delivered-trip count, on-time percentage and shipment SLA breach count. `tripsByStatusPerDay`, `fuelPerVehicle` and `activityHeatmap` are paginated grouped queries. Dashboard ranges are half-open `[start, end)`, timezone-aware, at most 366 days. Days and hours are UTC; weekdays use ISO numbering (Monday 1). On-time percentage uses delivered trips selected by scheduled start; SLA breaches use deadlines in range, exclude cancelled trips, and include late deliveries or undelivered shipments overdue at `asOf`. Fuel is litres consumed per telemetry interval. `latestPositions` returns the newest telemetry sample per authorized vehicle, including timestamp and speed, for polling a live map.

`tripsAggregate`, `vehiclesAggregate`, `incidentsAggregate`, `maintenanceEventsAggregate` and `shipmentsAggregate` return `[AggregateBucket!]!` with a nullable string `key` and a `value`. They take the resource's `filter`, a `metric` (`COUNT` by default, or `SUM`, `AVG`, `MIN`, `MAX` with a numeric `field`), an optional `groupBy` field and, for time fields only, a required `bucket` (`DAY`, `WEEK` or `MONTH`, truncated in UTC; weeks start on Monday). Keys are stored values for strings and enums (for example `in_transit`), global IDs for references and ISO dates for time buckets; buckets are ordered by key, and an ungrouped metric has a null key. Aggregates use the same permission scopes as lists: drivers aggregate only their own trips and the records reachable from them. Invalid combinations answer `BAD_USER_INPUT`.

## Development and verification

```sh
cd examples/fleetwatch
uv sync --frozen
uv run ruff check .
uv run ruff format --check .
uv run mypy --strict fleetwatch tests migrations
uv run python -m fleetwatch.export_schema
```

The root test script runs lint, formatting, strict typing, migration drift checks, PostgreSQL integration tests, real Keycloak token tests, and full-scale performance smoke tests. Functional tests use an isolated `fleetwatch_test` database and rollback their transactions; performance tests only read the full demo database. The benchmark collects objects left by functional tests before each query group; garbage collection remains enabled during measurement. The performance limit is 200 ms for each warmed sample across vehicle, trip, telemetry and latest-position list queries, including GraphQL execution and exact counts. Database indexes include trip status/time, driver and vehicle foreign keys, telemetry vehicle/time, and PostGIS GiST indexes.
