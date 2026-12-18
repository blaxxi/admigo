# Backend recipes

Prefer a checked-in schema over inferred code. The built-in static code recipes
cover Laravel resource routes and FastAPI typed list routes; they do not execute
the backend. Inferred metadata must be reviewed before enabling writes.

| Backend            | Read first                                                               | Schema and API conventions                                                           |
| ------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Laravel            | routes, Eloquent models/casts, migrations, FormRequest, policies         | Scramble OpenAPI; API Resources and FormRequest; existing Sanctum/session auth       |
| Django/DRF         | urls, views/viewsets, models, serializers, permissions                   | drf-spectacular; DRF pagination and django-filter; preserve queryset permissions     |
| FastAPI            | routers, Pydantic models, dependencies, auth scopes                      | Export `/openapi.json`; preserve router prefixes and response models                 |
| NestJS/Express     | routes/controllers, DTOs, validation, guards/middleware                  | Existing OpenAPI or swagger tooling; preserve response envelopes and auth middleware |
| Rails              | routes, controllers, models, serializers, authorization scopes           | Existing serializers and pagination; schema from the project's chosen tooling        |
| Go                 | route registrations, request/response structs, validation and middleware | Existing OpenAPI or huma/swag conventions; preserve context and auth checks          |
| PostgREST/Supabase | OpenAPI, primary/foreign keys, SQL grants and RLS                        | Native adapter; composite identifiers and tenant restrictions belong in the backend  |
| GraphQL            | SDL/introspection, resolvers, connections, auth directives               | Native adapter; explicitly map nonstandard operations and review diagnostics         |

Without a schema, inspect routes, field validation and model shapes. Use the built-in
code reader where supported; otherwise create manual resource declarations in the
same core schema. Record `source: "code"`, `"probe"` or `"manual"` honestly. Never infer
that a field is safe to expose merely because it exists in a database model.

If there is no API, propose resources, fields, auth and access first. Wait for the
user's answers and approval before adding backend endpoints. If an API already
exists, follow its style. For a new API, use the Admigo REST profile: collection GET
with `page`/`per_page`, `sort=-created_at,name`, `q`, field/operator filters and
`{ data, total }`; record GET, POST, PATCH and DELETE with backend authorization.
Use the current core `generic` preset as the source of truth. Never expose passwords,
tokens or hidden model fields. Do not perform destructive migrations or connect the
browser directly to the database.

Write endpoint tests in the backend's existing test framework. Test role and tenant
boundaries, pagination, filters, field validation and error responses. Export the
schema using the project's established tools, then run read-only `admigo conform`
with known fixture data before continuing with normal installation. For PostgreSQL,
PostgREST or Supabase may be an alternative; the user chooses the architecture.

## No JSON API yet

Signs: pages are rendered on the server (Blade, ERB, Django or Jinja templates, EJS),
routes return HTML, there is no `routes/api.php`, `/api` router or schema export, and
`admigo init` reports "No JSON API was found". The admin needs an HTTP API it can read;
add a thin one beside the existing app instead of pointing the browser at the
database. Propose it as its own plan (resources, fields, roles, actions), wait for
approval, then build it with tests.

Rules for every framework:

- Mount it under its own prefix with the app's existing sign-in and an admin role
  check on every route. `/admin-api` in the table below is an example: when the panel
  already lives behind its own path (an `ADMIN_PATH` setting such as `/desk`), mount
  the API beside it (`/desk/api`) and use the same prefix in every place the recipe
  names one; reuse the app's services and models instead of
  copying queries out of controllers or templates.
- One collection GET per resource with `page`/`per_page` (or the framework's
  paginator), `q`, plain filter params named after fields (`status`, `statuses[]`,
  `created_at_from`/`created_at_to`) and `sort`, declared with the sorts the list
  really supports (an enum such as `-created_at`, `name`) so the admin offers only
  those; a list without a `sort` param is offered every column; one item GET by the route key the
  pages already use; writes only for what the existing admin can change, validated by
  the framework's request validation; actions as `POST /{resource}/{id}/{verb}`.
- Responses through the framework's serializers so hidden columns stay hidden; never
  return password hashes, tokens or secrets.
- A typed OpenAPI document generated from the code, exported to a file the installer
  reads (`--input openapi.json`), and endpoint tests for roles, pagination, filters,
  validation errors and 404s.

| Backend      | Routes and controllers                                                                                                                                                                                                    | Schema export                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Laravel      | `routes/admin-api.php` loaded with prefix `admin-api` and `auth` + role middleware; thin controllers in `app/Http/Controllers/Admin` calling existing services; `JsonResource` + `->paginate()`; `FormRequest` for writes | `dedoc/scramble` with `api_path => 'admin-api'`; `php artisan scramble:export --path=openapi.json` |
| Express/Node | an `express.Router()` mounted at `/admin-api` behind the existing session middleware and a role guard; zod schemas for queries and bodies                                                                                 | `zod-openapi` (or `@asteasolutions/zod-to-openapi`) writing `openapi.json`                         |
| NestJS       | an `AdminModule` with controllers under `admin-api`, guards for roles, DTOs with `class-validator`                                                                                                                        | `@nestjs/swagger` `SwaggerModule.createDocument` written to a file                                 |
| FastAPI      | `APIRouter(prefix="/admin-api", dependencies=[Depends(require_admin)])`, Pydantic response models, `fastapi-pagination` if no paginator yet                                                                               | built in: save `app.openapi()` to `openapi.json`                                                   |
| Django       | DRF `ModelViewSet`s on a router under `admin-api/`, `IsAdminUser` or a role permission, `django-filter` for filters                                                                                                       | `drf-spectacular`: `manage.py spectacular --file openapi.json`                                     |
| Rails        | `namespace :admin_api` routes, controllers inheriting the app's authenticated base, serializers the app already uses                                                                                                      | `rswag` or `rspec-openapi` generating `openapi.json` from request specs                            |

Follow `examples/lumen-store` in the Admigo repository for the Laravel shape (resource
controllers, request validation, Scramble export, contract tests). Laravel points that
cost time when the prefix is not `api/*`:

- Errors: Laravel renders validation errors and 404s as redirects or HTML outside
  `api/*`. Make the prefix render JSON in `bootstrap/app.php`:
  `->withExceptions(fn (Exceptions $e) => $e->shouldRenderJsonWhen(fn (Request $r) => $r->is('desk/api/*') || $r->expectsJson()))`
  (with your prefix), and answer 401 instead of redirecting to the sign-in page.
- Single records: a `JsonResource` wraps one record as `{ "data": { … } }` and Scramble
  documents that wrap. Either return records unwrapped (`JsonResource::withoutWrapping()`
  in a service provider, or `public static $wrap = null;` on a base resource the admin
  resources extend) or keep the wrap. When the spec documents the wrap, `admigo init`
  sets the REST mapping's `response.itemEnvelope` itself. Pick one and keep the spec
  and the responses the same.
- Sign-in: Sanctum's `/login`, `/logout` and `/sanctum/csrf-cookie` live at the site
  root, outside the API prefix. `admigo init` writes `preset: "sanctum"` (with `me` from
  the spec), which sends them to the API origin, and `API_PROXY_ROUTES` in
  `.env.development` so the dev server forwards them. Do not point them under `/api`.
- Filters: `filter[field]` is equality (or any of, comma-joined), and operator keys the
  spec declares, `filter[total][gt]` (`gt`, `gte`, `lt`, `lte`) and `filter[tags][in]` on
  a list field (has any of), are mapped by `admigo init` with comma-joined values; do not
  add `filterParams` for them by hand.
- Scramble: set `api_path` to the prefix (`'desk/api'`), then re-export the spec after
  every route, request or resource change (`php artisan scramble:export --path=openapi.json`)
  and run `admigo init --refresh`.
- Octane (Swoole, RoadRunner, FrankenPHP) keeps the old code in memory: run
  `php artisan octane:reload` after each PHP edit before testing the endpoint or
  exporting the spec, or run Octane with `--watch` in development.

### Read-only start with PostgREST

For a PostgreSQL app that needs an admin today, PostgREST can serve a read-only API
over the same database: a dedicated `admin_api` schema of views over the tables the
admin shows, a role with `SELECT` on those views only (plus row-level security where
tenants apply), and the admin installed with `--source postgrest`. It cannot do what
lives in application code: actions that call services or other APIs, computed values
and URLs built in PHP/Ruby/Python, figures that come from HTTP services, or writes that
must run the app's validation and events. List those gaps to the user and plan the
framework admin API for them.

## Backend conventions

Backend differences live in recipe data, never in installer branches. A custom recipe
module (`admigo init --source code --recipe ./recipe.ts`, inside the project) can set
`mapping`, `codeMapping`, `inferMapping`, `collection`, `auth`, `adminDirectory`,
`sourceHints` and `emptyHints` next to `name`, `patterns` and `extract`. For a PostgREST or
GraphQL schema, `resourceHints(document)` returns introspection hints per resource
(composite `foreignKeys`, enum `filterValues`, `aggregates`) and the module needs no
`patterns` or `extract`: `admigo init --source graphql --input schema.graphql --recipe ./recipe.ts`.

GraphQL servers that do not follow Relay names pass partial `conventions` to
`introspectGraphql`, for example `{ nodes: "items", totalCount: "total", input: "data" }`.
Keep the returned metadata with the config: the adapter reads the names from it.

REST imports start from neutral defaults: bare single records and `true`/`false`,
`null`, dotted keys in multipart forms. `admigo init` writes an item envelope or bracket
form encoding only when the OpenAPI document shows it (records wrapped in `data`,
bracketed form keys), or when a recipe such as Laravel recognizes the document.
