# Lumen Store

Example shop API used as the Admigo test fixture and live demo. Laravel 13, Postgres 18.

## Start

From the repository root:

```sh
pnpm example:lumen
```

The API is available at <http://localhost:8080>. Health check: <http://localhost:8080/up>.
OpenAPI 3.1 spec: <http://localhost:8080/docs/api.json> (UI at <http://localhost:8080/docs/api>).

Every start rebuilds the image and runs `migrate:fresh --seed`, so the database is reset to the seed each time.

Set `LUMEN_PORT` to publish the API on another host port, for example `LUMEN_PORT=9090 pnpm example:lumen`; `APP_URL`
follows it. `APP_DEBUG` defaults to `true` because the stack is for local use only (stack traces in error responses);
set `APP_DEBUG=false` to see production-style errors.

## Data

Seeding is deterministic (seed `20261108`): 12 categories in two levels, 240 products, 80 customers, 600 orders.

Every product has 2–4 gallery images on the public disk, reusing the tinted SVG renders from
`database/seeders/images`. Products have English names and descriptions, with varied German and Russian
translations, and 0–3 tags from six catalogue labels. Customers have varied phone and social arrays, including
empty arrays. Three integration key records contain hashes only; two historical indexing operations demonstrate
success and failure.

Test-only staff accounts, password `password`:

| Email                | Role    |
| -------------------- | ------- |
| `admin@lumen.test`   | admin   |
| `manager@lumen.test` | manager |
| `support@lumen.test` | support |

## Authentication

Sanctum SPA cookie auth. Fetch `GET /sanctum/csrf-cookie`, then `POST /login` with `{ "email", "password" }` and the
`XSRF-TOKEN` cookie value in the `X-XSRF-TOKEN` header (answer `204`; wrong credentials answer `422` with
`errors.email`, at most five attempts per minute per email and IP and twenty per email across IPs, then `429` with
`Retry-After`; a successful login resets the counters). `POST /logout` ends the session. Requests must come from a
stateful origin listed in `SANCTUM_STATEFUL_DOMAINS`. `compose.yaml` always sets it, defaulting to
`localhost:*,127.0.0.1:*`: any explicit port is stateful (a Vite dev server on `http://localhost:5173` works out of the
box), but a port-less origin such as `http://localhost` is not. A value you pass replaces the whole list. Outside
compose, with the variable unset, the same default applies and Sanctum also adds the host and port of `APP_URL`. CORS answers credentialed requests (`Access-Control-Allow-Credentials: true`) from `http://localhost` and
`http://127.0.0.1` on any port, plus the comma-separated origins in `CORS_ALLOWED_ORIGINS` (empty by default). Both
variables pass through `compose.yaml`, so `SANCTUM_STATEFUL_DOMAINS=admin.test CORS_ALLOWED_ORIGINS=http://admin.test
pnpm example:lumen` works without editing files. `/login` and `/logout` always answer JSON; clients should
still send `Accept: application/json` on every request so validation errors come back as JSON.

The admin in `admin/` opens on its own Sanctum sign-in screen. Visual lint and end-to-end runs can skip it: start
the dev server with `VITE_LUMEN_AUTO_SIGN_IN=true` and it signs in with `VITE_LUMEN_DEV_EMAIL` and
`VITE_LUMEN_DEV_PASSWORD` from `admin/.env.local`. The flag only works in development; production builds never
contain the automatic sign-in.

New users default to the `support` role (least privilege); the seeder assigns the three roles explicitly. The role
default lives in the users migration, so run `php artisan migrate:fresh --seed` to apply it to an existing database.

`GET /api/me` returns `{ data: { id, name, email, role, permissions } }`. Roles:

| Role    | Permissions                                                                                     |
| ------- | ----------------------------------------------------------------------------------------------- |
| admin   | everything, including `users.manage` (`GET /api/users`)                                         |
| manager | shop resources, deletes, bulk actions, refunds and job status; no users, API keys or reindexing |
| support | read products, customers, orders, tags and job status; no mutations                             |

Forbidden actions answer `403`.

## API

All routes live under `/api` and require authentication.

| Resource     | Operations                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------- |
| `categories` | index, show                                                                                 |
| `products`   | index, store, show, update, destroy, `bulk-archive`, `bulk-update`, `bulk-delete`           |
| `customers`  | index, store, show, update, destroy, `POST customers/email-check`                           |
| `orders`     | index, show, status update, `POST orders/{order}/refund`, `GET orders/{order}/refund-rules` |
| `tags`       | index, store, show, update, destroy                                                         |
| `api-keys`   | index, store, destroy (admin only)                                                          |
| `jobs`       | show                                                                                        |

Lists return `{ data, meta: { total, per_page, current_page, last_page }, links }`; `per_page` is capped at 100.
Filter with `filter[field]=value` (`filter[id]=1,2,3`, at most 100 ids; `filter[search]=...`) and sort with
`sort=-price,name`; an unknown filter key answers `422` naming the allowed ones. Ids in paths are numeric (up to 18
digits), anything else answers `404`. Money is stored in cents and exposed as decimal numbers (`price`, `total`,
`refunded`); prices and refund amounts take at most two decimals and at most `21474836.47`. Product images
(`multipart/form-data`) accept JPEG, PNG and WebP up to 5 MB, including the original product create/update upload.

Bulk update and delete take a `selection`: either `{ "ids": [1, 2] }` or `{ "filter": { ... }, "except": [3] }`,
resolved on the server with the list filters. They answer `200` with `{ "succeeded": [...], "failed": [{ "id", "message", "status" }] }`;
a failing row never aborts the others. `status` is the HTTP status the row would get alone: `422` for a broken rule,
`409` for a product still referenced by orders, `404` for an unknown id.
Refunds are recorded one by one and listed on each order under `refunds`.
Showing an order also lists its `lines`: `product_id`, `quantity` and `unit_price` per product.
Products carry read-only `units_sold` and `revenue` (line quantity times unit price) totalled over their order
lines, excluding cancelled and refunded orders; `sort=-revenue` and `sort=-units_sold` rank them.

Products also carry an optional `rating` from 1 to 5; `filter[rating]=4` matches an exact rating and `sort=-rating`
ranks them. The admin shows it as stars through a custom field kind registered with `defineKind`
(`admin/src/app/rating.tsx`).

### Feature endpoints

- `POST products/{product}/images` uploads an `image` file and returns `{ data: { id, url, width, height, position } }` with `201`. `DELETE products/{product}/images/{image}` removes it. `PUT products/{product}/images/order` takes `{ "ids": [...] }`, containing every gallery image exactly once, and returns the updated product. Positions start at zero; the first image supplies `image_url`. URLs are public local storage URLs. Existing primary images are backfilled when upgrading; a missing legacy file has dimensions `0` until replaced.
- `POST products/reindex` is admin only. It queues a deterministic catalogue scan and returns `202`, a `Location` polling URL and `{ job: { id, status, progress, url, message, result } }`. `GET jobs/{job}` returns the same envelope. Status is `queued`, `running`, `succeeded` or `failed`; progress is 0–100. The database queue worker starts with Compose. Completed results contain the indexed count and a checksum; failures expose a safe retry message.
- `POST api-keys` takes `{ "name": "Warehouse integration" }` and returns `{ api_key: { id, name, last4, created_at }, token }` with `201` and `Cache-Control: no-store`. Only the SHA-256 hash is stored. `GET api-keys` lists paginated metadata; `DELETE api-keys/{api_key}` revokes by deleting the record. All three endpoints require admin. These keys demonstrate secret management; API authentication remains Sanctum SPA cookies.
- Product `name` and `description` are locale objects with required `en` and optional `de` and `ru`. Updates replace the supplied locale object. `filter[search]`, `filter[name]` and `filter[description]` match across locales; `sort=name` sorts English names. `display_name` is a read-only English label for global search. OpenAPI marks translatable properties with `x-translatable: true`.
- Customers accept `phones: [{ label, number }]` (up to five, E.164, distinct numbers) and `socials: [{ network, url }]` (up to six HTTP/HTTPS links). Validation errors retain item paths such as `phones.1.number`; empty arrays clear the fields.
- Tags have a unique `name` and a `color` hue key such as `amber`, `green` or `violet`. `POST products/{product}/tags` attaches `{ "ids": [...] }`, `PUT products/{product}/tags` syncs it, and `DELETE products/{product}/tags/{tag}` detaches one. Product responses include `{ id, name }` tags; `filter[tags][in]=1,2` matches any listed tag without duplicate products.
- `PATCH orders/{order}` takes `{ "status": "paid" }`. Allowed transitions are pending → paid → shipped, paid/shipped → refunded, and pending → cancelled. Other moves return `422` with `code: "invalid_order_transition"` and `errors.status`. Moving to refunded records the remaining refund amount.

### Validation

Product and customer `store` and `update` support [Laravel Precognition](https://laravel.com/docs/precognition):
send the normal request with `Precognition: true` to validate without saving. A valid request answers `204` with
`Precognition-Success: true`; an invalid one answers `422` with `errors`. `Precognition-Validate-Only: name,email`
limits validation to the listed fields. CORS exposes `Precognition`, `Precognition-Success`, `Vary` and `Location`, so a browser
client on another origin can read the confirmation header.

`POST customers/email-check` takes `{ "email", "except"? }` and answers `204` when the email is free (ignoring the
customer id in `except`) or `422` with `errors.email`; it needs the `customers.update` permission.
`GET orders/{order}/refund-rules` answers `{ "data": <JSON Schema> }` for the refund body, with `amount` capped at
the order's refundable balance; it needs the refund permission. A product with orders carries
`meta.rules = { "status": { "enumValues": [...] } }` and cannot return to `draft` (`422` on `status`, also per row
in `bulk-update`): the list is `["active", "archived"]`, plus `draft` while the product is still a draft. Products
without orders have no `meta`.

## Stop

```sh
pnpm example:lumen:down
```

Add `-v` to the underlying `docker compose down` to drop the database volume.

## Contract suite

The Node suite in `contract/` drives `@admigo/core` against the running API. From the repository root, with the stack
up:

```sh
pnpm --filter @admigo/core build
pnpm --filter lumen-store-contract test
```

It targets `LUMEN_URL` (default `http://localhost:8080`; set it when you change `LUMEN_PORT`) and expects a freshly
seeded database: it counts seeded products and logs in as the seeded staff. Run `pnpm example:lumen` again to reseed.

The suite builds its admin from `contract/src/lumen.generated.ts`, the generated config written with
`as const satisfies GeneratedConfig`, so resource names and operation ids are checked at compile time. A contract case
compares it with what core introspects from the live spec. `pnpm example:lumen:config` regenerates it from the fixture
(build core first); CI fails when the committed file is out of date, so rerun it after `pnpm example:lumen:spec`.

The admin in `admin/` is refreshed from the same fixture with `pnpm example:lumen:admin:generate` (build the packages
first), which runs `admigo init --refresh` exactly as for an installed app: it writes the metadata, the safety policy,
the saved answers in `admin/src/admin.config.ts` and the `admin/openapi.json` snapshot. CI fails when they are out of
date.

## Development

```sh
composer install
php artisan test
vendor/bin/pint --test
```

`php artisan test` runs on in-memory SQLite. CI also runs the suite on Postgres inside the app container, against a
separate `lumen_test` database (created on first run); do the same locally with the stack up:

```sh
pnpm example:lumen:test
```

Scramble reads column types from the database, so `php artisan scramble:export` needs a migrated database; without one, resource fields fall back to `string`.
`tooling/export-spec.sh` prints the spec exported from a fresh SQLite database. `pnpm example:lumen:spec` formats it
with the repository Prettier config and writes it to `packages/core/test/fixtures/lumen-store.openapi.json`, the fixture
core tests read; CI fails when the committed file is out of date, so rerun it after changing routes, requests or
resources.

`php tooling/strip-comments.php <directory>` removes comments from PHP files; `NoCommentsTest` fails when any remain.

The existing UI test data retains string product names and read-only orders. Root test configuration uses the frozen
`packages/core/test/fixtures/lumen-store-ui.openapi.json` for those tests. Core schema tests and the live contract suite
use the regenerated `lumen-store.openapi.json`; the UI package is unchanged.
