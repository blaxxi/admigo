---
name: admigo-customize
description: Change the look and structure of an Admigo admin without breaking its design. Use when editing theme.css, labels and copy, field kinds, view archetypes, navigation, dashboards or custom pages and cells.
---

# Customize an Admigo admin

Admigo ships a complete design system. Customization means choosing and composing
what already exists, not rebuilding it. The built-in screens are made of the same
public components you can place in your own pages, so a careful composition looks
as good as the generated app. Work in layers and stop at the first layer that
solves the task.

Before editing, read the reference for the area you are changing:

- [Theme and tokens](references/theme.md) for colors, fonts, radius, surfaces and contrast.
- [Views and page shape](references/views.md) for archetypes, the metrics band and dashboards.
- [Lists, boards and actions](references/lists.md) for filters, sorting, refresh, board rules, actions and nav badges.
- [Fields and cells](references/fields.md) for field kinds, widths, pickers, chips and hierarchies.
- [Building blocks](references/blocks.md) for the shell, widgets and the customization layers.
- [Copy and labels](references/copy.md) for American English and copy that matches the content.

## The customization ladder

1. **Theme tokens.** Change the look in `src/app/theme.css` with the `--admigo-*`
   variables. Prefer matching the project's site: `admigo theme --from <site folder
or URL>`. Otherwise run `admigo theme` to pick a preset, accent, fonts, radius
   and shell.
2. **Display options.** Set `display` on `AdmigoApp` for views, record shapes,
   status glyphs and hues (`statuses`), icons, navigation groups, slugs and the
   metrics band.
3. **Config overrides.** Set labels, hidden fields, field metadata and saved views
   in `src/admin.config.ts` overrides. Refresh keeps them.
4. **Compose public blocks.** Build `home`, `pages` and `layout` from the exported
   components and hooks. They carry spacing, states and accessibility themselves.
   Custom pages read operations with `useEndpoint`, run them with `useAction` or
   `ActionButton`, and join the navigation through `label`, `display.navigation`
   and `display.badges` (see `references/blocks.md`).
5. **Slots and options.** Replace a part of a block through its slots and options
   before writing new markup.
6. **Field kinds.** For a kind of value no built-in renders well, register it
   once with `defineKind` and `<AdmigoApp kinds={[...]} />` so every surface
   shows, edits and filters it the same way.

Never reach for a lower layer to do a higher layer's job. Do not hand-write a
table, card, picker or chart that a public block already renders.

## Verify every change

- `admigo doctor` checks theme contrast, American spelling in labels and copy,
  native date and color inputs and `<details>` disclosures in custom code, raw hex colors outside theme
  tokens, and duplicate navigation icon overrides. Each finding names the file,
  line and fix.
- `admigo check ui [url]` opens the running admin (the configured admin URL by
  default) in a headless browser and runs the layout, scale and accessibility
  checks across desktop and phone sizes in light and dark. It opens a record of
  every list and a row of every related list, prints each violation with its
  rule id and the config key that fixes it, grades findings as errors
  (accessibility, developer text, config settings on screen, clicks that land on
  a missing page or error state, API requests answering 4xx or 5xx, raw labels,
  wrong identity marks, statistics or threads shown as tables, constant or
  repeated columns, meaningless tiles, money digits, audit lists above the
  conversation, descriptive values in state colors, separators with nothing on
  one side and the menu rules) or
  warnings, and exits non-zero on errors, or on any finding with `--strict`. Narrow a run with
  `--routes /orders,/orders/new`, `--rules scale.control`, `--skip <rule>` and
  `--viewports 1440x900`; add `--sign-in` (credentials from
  `ADMIGO_CHECK_USERNAME` and `ADMIGO_CHECK_PASSWORD`, or `ADMIGO_CHECK_API_KEY`)
  or `--storage-state` to check signed-in screens, `--allowlist exceptions.json`
  for known seed data, and `--out` for a report with screenshots. The report's
  "Proposed data-baseline-group markers" name only your own markup: a row of
  mixed-size text (a value with its unit or change) that is not a button, tab or
  menu item; add the attribute to that element. The MCP tool
  `check_ui` runs the same checks on a local admin (`signIn: true` or
  `storageState`). Both need Playwright with Chromium in the admin app; the
  command prints the setup for the project's package manager and says loudly
  when `@axe-core/playwright` is missing and accessibility checks did not run.

Fix what the checks report before showing the screen. A change that passes both
keeps the design intact. Run `admigo check ui --sign-in` after every new section
or resource you add; the admin is done only when it is clean signed in.

## After installing

Configure what the backend already implies before building custom screens. The
installer starts some of it; review and finish the rest:

- Saved views: one per queue-like status value (pending, in review, failed,
  quarantined) with counts, the busiest queue as the default view, and a default
  sort matching the existing admin (newest first when nothing else is known).
- Resource roles. Core infers each resource's `role` (entity, child, monitor,
  stats, reference) and a child's `parent`, and `init` writes the non-entity ones
  into overrides with a one-line reason in its plan. Children open inside their
  parent's record, monitors and statistics fold into the Status page, reference
  tables into the Data hub; only entities are menu entries. Promote a resource
  with `role: "entity"` when people work through it on its own, demote it with
  `role` and `parent: { resource, field }`. Children nest under their parent
  even when they hold its slug, code or email instead of its id. A title is
  not a key: two trips can share "Lisbon in June", so a child holding
  `tripTitle` is nested only when `trips.title` is declared unique
  (`fields.title.unique: true` on trips), and otherwise the plan says why it
  stays top-level. Prefer linking by the id (`parent: { resource: "trips",
field: "tripId" }`); a hand-written `key: "title"` makes the parent's record
  check the trips list and hide the list when the title repeats.
- `display.navigation` groups and order from the path namespaces, the schema's
  tags or the existing admin, entities only: at most 9 top-level entries and 7
  per group. Refresh lists only the entities the navigation leaves out (roles
  from the config, overrides included, keep children, monitors, statistics and
  hub reference tables off that list; a group is suggested only when a tag or
  path segment not shared by every resource ties it) and names a menu that
  breaks the role rules; `--navigation rewrite` or `drop` fixes it
  with a diff (role menu first). Resources marked
  `kind: "report"` (list-only statistics) stay out of navigation; build their
  custom page or dashboard from them.
- Role rules where the existing admin has them: `access` per resource and field in
  overrides (`read`, `create`, `update`, `delete`, `actions`), `roles` on
  `pages` entries and navigation groups. The signed-in user's `role` applies them
  everywhere; the backend still enforces them.
- `display.attention` for records that need action, the brand name and logo
  (`brand={{ name, logoUrl }}`), enum labels and tones in field overrides,
  dependent options (`options` with `dependsOn`) and conditional fields
  (`visibleWhen`) where the forms of the existing admin have them.
- `filterOps` only where the backend declares the filter parameters.
- Keep relation sections such as history visible on record pages unless the user
  asks to hide them.

## Hard rules

- Every click lands on a page. Rows, chips and links open only records whose
  resource has a `get` route; a child without one shows its rows in place.
- No screen sends a request the backend rejects: `check ui` must show no 4xx.
- Message children render as a thread, never as a role/text/date table.
- A related list shows only its record's rows. When the child's list route
  cannot filter by the key (it declares only page, sort or search params),
  keep its fields' `filterOps: []` from introspection so Admigo matches the
  rows on the client; never hand-write a filter the API ignores or a
  `filterOps: ["eq"]` it does not declare. Never link a child by a title or
  name two parents can share. `check ui` fails with
  `data.unfiltered-related` when two records show the same row.
- On a record, conversations and work children come first; a list of only who
  and when (readers, views, audit rows) goes last and stays folded.
- State colors belong to state values: a field named `status`, `state` or
  `health` gets them (or `display.statuses` styles it); units, kinds and sources
  stay quiet chips with no red, green or amber.
- A line of parts puts `·` only between parts that have a value: Admigo's cards,
  rows and threads leave empty fields out, and a custom line drops empty values
  before joining, so no line starts or ends with a lone dot.
- People show avatars: email fields are typed `email`, and `titleField` points at
  the name, or at the email when names are often empty.
- Named providers, brands and sources show a monogram or their site icon, never
  a lone dot.
- Label→value rows are facts (`role: "stats"`), not a two-column table.
- Read every header aloud: no glued digits or units ("Searches24h", "Cost usd");
  set `fields.<name>.label` and carry the unit in `type`, `money` or `format`.
- No "This page" tile on a full list and no averages of three rows or fewer.
- The title names the record; no column repeats the title or another column, and
  a column with one value in every row stays out of the table.

- Use design tokens for color, spacing, radius, type and motion. No raw hex,
  pixel spacing or one-off radii in component code.
- American English everywhere: color, canceled, behavior, organization, center, gray.
- Every visible string must describe what is actually on screen. No fixed sentence
  that can lie about the fields or data it labels.
- The table is the default view. Non-table archetypes earn the default only where
  the work is clearly different. People and accounts always open as a table.
- Use Admigo charts for any chart: `Chart` (bar, line, area, stacked bar) and
  `Sparkline`, fed with plain rows from your own endpoint or with a resource
  metric. Never hand-roll a chart from divs, CSS bars or raw SVG. Good:
  `<Chart kind="bar" data={trend} x="date" series={["questions"]} />`. Bad: a
  row of `<span style={{ height }}>` bars with ISO dates and a "max 5 / day"
  caption.
- Replace, never leave. When a public block covers something the app's custom
  code still hand-rolls (a chart, table, picker, card or thread), switch that
  code to the block in the same change, including pages you did not write and
  blocks that arrive with an upgrade. Never finish with "left as is, convert
  later".
- Every navigation item has a distinct, meaningful icon. Hierarchical data is a
  tree on every surface. A record looks the same on every surface.
- Keep the account menu for account actions. Theme switching lives in the header;
  About lives on the Admigo mark. Do not pile settings into the account menu.
- Numbers and dates use the app's `format` setting on `AdmigoApp`: `"browser"`
  (default) follows each user's browser; a fixed format sets `locale` for
  numbers and money, `date` and `dateTime` patterns (`dd.MM.yyyy`,
  `dd.MM.yyyy HH:mm`), `hour12`, `currency`, `currencyDisplay`,
  `numberGrouping` and `timeZone`, the business zone every date, filter and
  dashboard period boundary uses. Change it there, never by formatting values
  or shifting dates in custom code; public blocks on custom pages follow the
  same setting.
- The light and dark switch is optional. Pin one scheme with `admigo theme
--scheme light|dark|system` (it sets `colorScheme` on `AdmigoApp`, drops the
  header switch and writes the matching `<meta name="color-scheme">` into
  `index.html`); never hide the switch with CSS or keep a switch the app ignores.
