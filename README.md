<div align="center">

<a href="https://admigo.dev">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/wordmark-light.svg" />
    <img src="docs/assets/wordmark-light.svg" alt="Admigo" width="220" />
  </picture>
</a>

<h3>Admin panels for any backend, set up by your agent.</h3>

<p>
  An admin panel for the API you already have: a React app that your coding agent installs
  next to any backend and describes in one typed config. No spec required, no backend changes,
  any login.
</p>

<p>
  <a href="https://github.com/blaxxi/admigo/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/blaxxi/admigo/ci.yml?branch=main&style=flat&label=CI&labelColor=16171a" alt="CI status" /></a>
  <a href="https://www.npmjs.com/package/@admigo/core"><img src="https://img.shields.io/npm/v/%40admigo%2Fcore/beta?style=flat&label=npm%20beta&labelColor=16171a&color=2f5fd0" alt="npm beta version of @admigo/core" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2f5fd0?style=flat&labelColor=16171a" alt="MIT license" /></a>
  <a href="https://github.com/blaxxi/admigo/discussions"><img src="https://img.shields.io/badge/discussions-ask%20%26%20share-2f5fd0?style=flat&labelColor=16171a" alt="GitHub Discussions" /></a>
</p>

<p>
  <a href="https://admigo.dev"><b>Website</b></a> ·
  <a href="https://admigo.dev/demo/lumen/"><b>Live demo</b></a> ·
  <a href="https://admigo.dev/docs"><b>Docs</b></a> ·
  <a href="https://github.com/blaxxi/admigo/discussions"><b>Discussions</b></a> ·
  <a href="https://github.com/blaxxi/admigo/releases"><b>Changelog</b></a>
</p>

<br />

<img src="docs/assets/agent-demo.gif" alt="A real coding agent session in the Lumen Store Laravel API: the prompt 'add an admin for this project', the agent's questions and plan, then the generated admin with a sales dashboard, a product gallery, a product record and the orders list in light and dark" width="100%" />

<sub>A real session with Admigo 1.0.0-beta.1, sped up.</sub>

</div>

Tell your agent, after the [quickstart](#quickstart):

> add an admin for this project

Works with Laravel, FastAPI, Django, Rails, NestJS, Express, Go, Supabase, PostgREST, Hasura
and any GraphQL API. See [supported backends](#supported-backends).

> [!NOTE]
> Admigo is in public beta. Packages are published as `1.0.0-beta.N` under the `beta` npm tag,
> and APIs may change between beta releases. From 1.0, breaking changes wait for a major version.

## How it works

Your coding agent reads what your backend already offers, writes one typed config, and Admigo
renders the admin from it. Your API stays exactly as it is, and authorization stays in it.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark) and (max-width: 600px)" srcset="docs/assets/how-it-works-dark-narrow.svg" />
    <source media="(max-width: 600px)" srcset="docs/assets/how-it-works-light-narrow.svg" />
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/how-it-works-dark.svg" />
    <img src="docs/assets/how-it-works-light.svg" alt="Your coding agent reads your API with your consent and writes admin.config.ts after you review the plan. The config renders the Admigo admin, which calls your API with your login." width="791" />
  </picture>
</p>

1. **Inspect.** The agent reads an OpenAPI, GraphQL or PostgREST schema, your Laravel or
   FastAPI code, or live responses. Every live read asks for your consent first.
2. **Plan.** It shows each file change as a plan before anything is written.
3. **Generate.** `admigo init` writes a standalone admin app with one typed config,
   checked by `admigo validate` and `admigo doctor`.
4. **Keep up.** When the API changes, `admigo init --refresh` picks up new fields, filters
   and actions. Your own edits stay as they are.

## Features

- **Any backend, any login.** OpenAPI and REST, PostgREST and GraphQL adapters, or your own; cookie
  session, token, OpenID Connect, HTTP Basic or API key.
- **Set up by your agent.** A skill and a local build MCP that ask before each live read and show
  every file change as a plan.
- **Pages shaped by the data.** Ten list views, from table and board to map and calendar, plus record
  pages and dashboards that read your API.
- **Data and forms.** Saved views, search across resources, bulk actions, server-side validation and
  conditional rules.
- **Light and dark, five looks.** Designed on shadcn/ui and ReUI; `admigo theme` picks a look and
  checks contrast in both schemes.
- **Yours to change.** Plain React and TypeScript, public building blocks, and `admigo check ui` for
  layout and accessibility.

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/lumen-orders-dark.png" />
        <img src="docs/assets/screenshots/lumen-orders-light.png" alt="Lumen Store orders filtered to paid orders, with a summary band, status badges, customers and payment methods" />
      </picture>
      <p align="center"><sub><b>Lumen Store</b> · an order queue with filters · REST</sub></p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/lumen-products-dark.png" />
        <img src="docs/assets/screenshots/lumen-products-light.png" alt="Lumen Store products as a gallery with a category tree, status breakdown and prices" />
      </picture>
      <p align="center"><sub><b>Lumen Store</b> · a product gallery with categories · REST</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/lumen-record-dark.png" />
        <img src="docs/assets/screenshots/lumen-record-light.png" alt="A Lumen Store order record with its lifecycle, items, timeline, customer and payment details" />
      </picture>
      <p align="center"><sub><b>Lumen Store</b> · an order record with its lifecycle · REST</sub></p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/teamflow-board-dark.png" />
        <img src="docs/assets/screenshots/teamflow-board-light.png" alt="Teamflow tasks on a board grouped by status: backlog, to do, in progress and in review" />
      </picture>
      <p align="center"><sub><b>Teamflow</b> · tasks on a board · PostgREST</sub></p>
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/fleetwatch-operations-dark.png" />
        <img src="docs/assets/screenshots/fleetwatch-operations-light.png" alt="Fleetwatch operations home: a map of vehicle clusters across Europe, alerts, fleet utilization, trips and incidents" />
      </picture>
      <p align="center"><sub><b>Fleetwatch</b> · an operations home with a vehicle map · GraphQL</sub></p>
    </td>
  </tr>
</table>

## Supported backends

| Your backend                       | How Admigo learns it                     | Adapter                       |
| ---------------------------------- | ---------------------------------------- | ----------------------------- |
| Laravel                            | OpenAPI, or the built-in code reader     | REST with the Laravel mapping |
| FastAPI                            | OpenAPI, or the built-in code reader     | REST                          |
| Django, Rails, NestJS, Express, Go | OpenAPI                                  | REST                          |
| Supabase, PostgREST                | PostgREST OpenAPI                        | PostgREST                     |
| Hasura, any GraphQL API            | SDL or introspection                     | GraphQL                       |
| Anything else                      | Live probe with your consent, or by hand | Your own `DataAdapter`        |

Your own adapters are verified with the contract kit in `@admigo/core/testing`.
Read more in the [backend recipes](packages/cli/skills/admigo/references/backends.md).

## Quickstart

Admigo needs Node.js 24 or newer. Add the CLI and the MCP server to your project as dev
dependencies:

<details open>
<summary>npm</summary>

```sh
npm install -D @admigo/cli@beta @admigo/mcp@beta
```

</details>

<details>
<summary>pnpm</summary>

```sh
pnpm add -D @admigo/cli@beta @admigo/mcp@beta
```

</details>

<details>
<summary>Yarn</summary>

```sh
yarn add -D @admigo/cli@beta @admigo/mcp@beta
```

</details>

<details>
<summary>Bun</summary>

```sh
bun add -D @admigo/cli@beta @admigo/mcp@beta
```

</details>

Connect your agent (`claude-code`, `cursor`, `codex`, `vscode` or `windsurf`), review the
dry run, then run it again without `--dry-run`:

```sh
npx admigo skill install --client claude-code
npx admigo mcp install --client claude-code --dry-run
```

In Claude Code, the skills also install from this repository's plugin marketplace:

```text
/plugin marketplace add blaxxi/admigo
/plugin install admigo@admigo
```

Then tell your agent:

> add an admin for this project

<details>
<summary>Without an agent</summary>

Create a standalone admin app from a schema with the CLI:

```sh
npm create admigo@beta -- --source openapi --input ./openapi.json
```

PostgREST, GraphQL, code, probe and manual sources work the same way. See the
[CLI documentation](packages/cli/README.md) for every command and flag.

</details>

<details>
<summary>Mount in an existing React 19 app</summary>

Install `@admigo/core@beta` and `@admigo/ui@beta`, export `admin` from `admin.config.ts`
following the [OpenAPI example](packages/core/README.md#usage), then mount the UI:

```tsx
import { createRoot } from "react-dom/client";
import { AdmigoApp } from "@admigo/ui";
import "@admigo/ui/styles.css";
import { admin } from "./admin.config";

createRoot(document.getElementById("root")!).render(<AdmigoApp admin={admin} basePath="/admin" />);
```

Configure your application server to serve the frontend for `/admin/*` routes. Only supply
browser-safe credentials to a browser application.

</details>

## Packages

| Package                                             | What it is                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------ |
| [`@admigo/core`](packages/core/README.md)           | Runtime, typed config and the OpenAPI, PostgREST and GraphQL adapters          |
| [`@admigo/ui`](packages/ui/README.md)               | `AdmigoApp`, sign-in, views, record layouts and public building blocks         |
| [`@admigo/cli`](packages/cli/README.md)             | The `admigo` installer: `init`, `describe`, `upgrade`, `doctor`, `check ui`    |
| [`@admigo/mcp`](packages/mcp/README.md)             | Local stdio MCP build tools with reviewed file plans and explicit read consent |
| [`create-admigo`](packages/create-admigo/README.md) | `npm create admigo@beta`, forwards to `admigo init`                            |

[llms.txt](llms.txt) lists the entry points for agents, and [llms-full.txt](llms-full.txt)
carries the full skill and MCP text.

## Demos

Three example backends live in [`examples/`](examples), each with an Admigo admin and
synthetic data. They run locally with Docker Compose.

- **[Lumen Store](examples/lumen-store/README.md)**: Laravel, OpenAPI and REST with a Sanctum
  cookie session. A shop with a sales dashboard, order queues, a board by status, a product
  gallery with categories and three staff roles.
- **[Teamflow](examples/teamflow/README.md)**: Supabase-style PostgreSQL, PostgREST and GoTrue. A
  team workspace with token sign-in, a switcher between organizations, row-level tenant policies
  and a task board.
- **[Fleetwatch](examples/fleetwatch/README.md)**: FastAPI, GraphQL, PostgreSQL with PostGIS and
  Keycloak. Fleet operations with OpenID Connect sign-in, cursor pages, a vehicle map, trips on a
  board and incidents to handle.

```sh
pnpm example:lumen
pnpm example:teamflow
pnpm example:fleetwatch
```

## Privacy

Admigo has zero telemetry. It sends no usage analytics, tracking events or crash
reports. API requests go to the endpoints configured by your application.

Site favicons are off by default, so no request leaves for a third party.
Turning them on with `display.favicons: "google"` makes each browser ask
Google's public s2 favicon service for the icon of every site value it shows,
which sends that domain to Google (without a referrer). Pass your own function
`(domain) => url` to use a host you control, or leave it unset (or `false`) to
keep the colored dot.

## Community and support

- **Questions and ideas:** [GitHub Discussions](https://github.com/blaxxi/admigo/discussions)
  is the only support channel. See [SUPPORT.md](SUPPORT.md).
- **Bugs and proposals:** [issues](https://github.com/blaxxi/admigo/issues/new/choose) for
  reproducible bugs and feature proposals.
- **Security:** report vulnerabilities privately through
  [GitHub Security Advisories](SECURITY.md).
- **Contributing:** read [CONTRIBUTING.md](CONTRIBUTING.md). All participation follows the
  [Code of Conduct](CODE_OF_CONDUCT.md).

<a href="https://github.com/blaxxi/admigo/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=blaxxi/admigo&max=100" alt="Contributors" />
</a>

## License

[MIT](LICENSE)
