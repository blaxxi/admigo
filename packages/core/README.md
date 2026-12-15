# @admigo/core

Admin panel your AI agent installs for any existing API. Core runtime and API adapters for [Admigo](https://admigo.dev). Its contract is the backend-neutral `DataAdapter` SPI plus resource metadata. OpenAPI/REST, PostgREST and GraphQL are ready-made implementations; code readers, probes and other adapters use the same model.

## Install

```sh
npm install @admigo/core@beta
```

Requires Node.js 24 or newer. The runtime is ESM; use TypeScript's `node16`,
`nodenext` or `bundler` resolution.

## Usage

```ts
import { createAdmin, createQuery, defineConfig, resolveConfig } from "@admigo/core";
import { createRestAdapter, introspectOpenApi } from "@admigo/core/openapi";

const specUrl = "https://api.example.com/openapi.json";
const baseUrl = "https://api.example.com";
const key = process.env.ADMIGO_API_KEY ?? "";
const spec = await (await fetch(specUrl)).json();

const generated = introspectOpenApi(spec, { specUrl, baseUrl, mapping: "laravel" });
const config = resolveConfig(
  generated,
  defineConfig({
    resources: { products: { label: "Catalog", hiddenFields: ["internal_note"] } },
  }),
);
const admin = createAdmin(config, {
  adapter: createRestAdapter(config, {
    mapping: "laravel",
    auth: { kind: "apiKey", name: "X-Api-Key", value: key },
  }),
});

const { items, total } = await admin
  .resource("products")
  .list(createQuery({ filters: [{ field: "status", op: "eq", value: "active" }] }));
```

## Entry points

| Import                    | For                         | Holds                                                                                                                                                                                                   |
| ------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@admigo/core`            | apps, the UI, the installer | `defineConfig`, `resolveConfig`, `validateConfig`, `createAdmin`, `createQuery`, `evaluateRule`, `compareRows`, `translationKey`, `fetchFromAxios`, `AdminError` and the model types                    |
| `@admigo/core/adapter`    | adapter authors             | the `DataAdapter` contract types, nothing at runtime                                                                                                                                                    |
| `@admigo/core/openapi`    | OpenAPI and REST backends   | `introspectOpenApi`, `createRestAdapter(config, options)` and the mapping `presets`                                                                                                                     |
| `@admigo/core/postgrest`  | PostgreSQL and PostgREST    | `introspectPostgrest`, `createPostgrestAdapter` and their option types                                                                                                                                  |
| `@admigo/core/testing`    | adapter authors             | `assertAdapterContract` and the `AdapterContractHarness` type                                                                                                                                           |
| `@admigo/core/graphql`    | GraphQL backends            | `introspectGraphql`, `introspectGraphqlEndpoint`, `createGraphqlAdapter` and their option/result types                                                                                                  |
| `@admigo/core/primitives` | Admigo's own packages       | the value guards and name rules core, the UI and the CLI must agree on: `isRecord`, `isId`, `isEmptyValue`, `compositeKeyParts`, `labelFromName`, `nameWords`, `withAcronym`, `imageWord`, `isCodeWord` |

Nested model types are reached through the public ones, for example `FieldDef["constraints"]`, `NonNullable<ResourceDef["relations"]>[number]` or `AdminError["kind"]`.

## Config

`resolveConfig(generated, overrides)` parses both inputs and merges them into a `ResolvedConfig`. Invalid input throws an `AdminError` of kind `server` with a readable path. `validateConfig(config, { overrides, adapter })` returns the semantic issues (rules, option sources, views, bulk, global search, unknown overrides) as `ConfigIssue`s without throwing. Every issue has a stable machine-readable `code` such as `rule.unknownField` or `view.duplicateId` next to its human `message`; match on the code, not the message. New codes can be added in minor releases, so a `switch` over `code` needs a `default` branch. `settings` checks maps keyed by resource name that live outside the config, such as the admin's display settings: `validateConfig(config, { settings: { "display.lists": display.lists, "display.forms": display.forms } })` warns with `settings.unknownResource` for a key that names no resource, and names the resource when the key is a relation (`display.lists.tokens: no resource 'tokens'; the relation accounts.tokens lists 'accounts-tokens'`). `AdmigoApp` runs this check on its own `display` maps (`lists`, `records`, `sections`, `forms`, `fields`) once per mount while the app's bundler sets `process.env.NODE_ENV` to anything but `"production"` (the dev server, tests) and prints each such warning with `console.warn`; production builds skip it.

**Typed names.** A generated config file, `admin.generated.ts`, exports its config written `as const satisfies GeneratedConfig`. The Admigo installer will emit this file; until it ships, [`generate-config.ts`](../../examples/lumen-store/contract/scripts/generate-config.ts) in the Lumen Store example is the reference writer, and a file you write yourself needs the same form. `resolveConfig` keeps those literal resource names and operation ids: it drops excluded resources and hidden operations and adds manual resources from `defineConfig` overrides. A manual resource stays even when its name is excluded, because excluding a generated resource and declaring it manually replaces it. `createAdmin` passes them on, so `admin.resource("products")`, `admin.operationForm("orders.refund")` and `admin.invoke(...)` autocomplete and reject typos at compile time. A config built at runtime, for example parsed JSON, keeps plain `string` names. Overrides typed as `ConfigOverrides` instead of passed through `defineConfig` cannot narrow the names, so they stay those of the generated config. Unknown names still throw at runtime.

**Order.** Resources keep the generated order, which is alphabetical, followed by manual resources. `order: ["orders", "products"]` lists the named resources first, in that order, and the rest after them. With `defineConfig` the names are checked at compile time; a name that is unknown or excluded throws at runtime.

**What a list can do.** `introspectOpenApi(spec, { specUrl, baseUrl, mapping })` reads each list operation with the same `mapping` the adapter uses (`generic` by default) and records what it declares:

- `field.sortable` comes from the sort parameter: its `x-admigo-sortable` list of field names, else its enum (or the enum of its items) without the descending prefix, else a pattern of the exact shape `^-?(?:a|b)(?:,-?(?:a|b))*$`. Any other pattern leaves `sortable` unset. A list operation that declares query parameters but none named like a sort (`sort`, `order`, `sort_by`, `direction` …) is in server order only: every field gets `sortable: false`, so the list shows no Sort control and no sortable column headers. It stays unset when the operation declares no query parameters at all.
- `resource.search` is true only when the list operation declares the mapping's search parameter. It stays unset when the operation declares no query parameters at all.
- `field.filterOps` lists the operators whose encoded filter parameter the operation declares. A list operation whose query parameters all page, sort or search declares no filters: every field gets `filterOps: []`, so nothing offers a filter the server would ignore, and a parent record matches such children on the client (below). It stays unset when the operation declares no query parameters, or one the mapping cannot explain (a `filter` object, say).
- A plain string field becomes an `enum` with the values its filter parameter declares (the mapped `filter[status]` or a bound `status` parameter, a single value or an array of them), so a status known only from the list parameters still gets labels, tones and a choice filter.

Unset means unknown and is treated as allowed. Override any of them in `resources.<name>.fields.<field>` or `resources.<name>.search`. `resource.capabilities().search` and global search honour `search: false`, and `validateConfig` reports a view that sorts by an unsortable field or filters with an operator the field lacks. To keep a filterable field out of the filter bar while lookups and links still filter by it (a `products.id` that a `relation.key: "id"` looks up), set `absentFrom: ["filter"]` rather than `filterOps: []`.

**How records read.** `resources.<name>.titleField` names the field that titles a record on every surface (list title cell, record header, chips, breadcrumbs, ⌘K), when the name, title or label guess is wrong or missing. Pair it with a derived field for a title made of several values:

```ts
resources: {
  sales: {
    titleField: "heading",
    fields: { heading: { type: "string", derive: { template: "{product.name} · {sold_on}" } } },
  },
}
```

`imageField` names the record's picture the same way and may be a nested path (`imageField: "product_summary.thumbnail_url"`) or a derived `url` field whose template builds the address from the row (a service's favicon); without it the picture comes from the record's image fields, then from the images of a nested summary object. `validateConfig` reports a `titleField` or `imageField` that names no field as `resource.unknownField`.

Every resource has a `role` that says where it lives in the admin, and a `parent` when its rows belong to another resource's records. `createAdmin` infers both from the metadata, so `admin.resource(name).def.role` is always set; `resources.<name>.role` and `resources.<name>.parent` override them. The roles: `"entity"` (records people browse and open; the default), `"child"` (rows that only make sense inside a parent record: a nested path such as `/chats/{id}/messages`, or a read-only list its parent lists by a required key or whose field holds another unique field of the parent, such as `tripSlug` for `trips.slug`), `"monitor"` (a small read-only list that reports health or usage: a name or fixed id set with counters such as `callsToday` and `dailyCap`, or a state), `"stats"` (read-only label and value rows, breakdown rows, and `kind: "report"` resources) and `"reference"` (read-only imported rows such as price tables, kept fresh by a `fetchedAt` or `updatedAt` time). `parent: { resource, field, key }` names the parent and the child's field that holds its key; `key` names the parent field that value matches when it is not the id (`{ resource: "trips", field: "tripSlug", key: "slug" }`), and the parent's record lists the child by it, matching the rows itself (up to 20 pages) when the child's list declares no filter for that field; `field` is left out when only the path scopes the rows. A writable resource keeps `role: "entity"` even with a parent, and so does a read-only list with saved views that filter it (a queue such as failed runs), since people work through it on its own. A resource most others point to (a tenant such as an organization) is never taken as a parent. A title is not a key: core infers a non-id `key` only when the parent field is declared unique (`fields.<name>.unique: true`) or is an identifier by name (`slug`, `code`, `key`, `handle`, `username`, `email`), so a child holding `tripTitle` stays top-level while trip titles may repeat. When `key` is not declared unique, the parent's record first checks the parent's list (filtered by the key, or up to 20 pages read) and refuses the related list with an `unsupported` error when two parents hold the value, instead of showing another record's rows. `resourceStructure(resources)` returns `{ role, parent?, reason, note? }` per resource name, the same inference with a one-line reason, for tools that write the structure into config; `note` says why a link was not taken (a title that is not declared unique, and how to fix it). `validateConfig` reports a `parent` that names an unknown resource (`settings.unknownResource`), field or key (`resource.unknownField`).

A field's `format` and `unit` say how its value reads. Strings and enums: `format: "code"` (or `"identifier"`) shows the raw value in monospace, with the full value, or the enum label, in its tooltip; `transform: "uppercase"` also changes how it reads (`DE`), and a locale field with it keeps its code instead of a language name. `prefix: "#"` writes a mark before an identifier, the record id column or a `code` / `identifier` value (`#5`), in cells, record facts and what the copy button copies, and the column is sized for it. Numbers: `format: "year"` and `format: "identifier"` drop the digit grouping, `format: "percent"` shows a ratio (`0.425` as 42.5%), `format: "share"` draws the ratio as a bar with its percentage (colored by the field's `tones`), `format: "progress"` draws a count against its total as a meter with "3/8" (the total from the sibling `totalField`, which for a nested field such as `progress.ready` names a field beside it or a full path, or a `{ completed, total }`, `{ done, total }` or `{ value, max }` object as the value; positive once complete; `progressLabel: "{value} / {total} clips ready"` words the count, beside the meter in cells and above it on the record page), `unit: "%"` a value that is already a percentage, `format: "duration"` with `unit` `ms`, `s`, `min`, `h` or `d` a length of time (`90` minutes as 1h 30m; `durationStyle: "precise"` writes milliseconds under a second and seconds with one decimal under a minute, `868ms` and `7.6s`, and `durationSpaced: true` puts a space before each unit, `868 ms` and `1 h 30 m`), and any other `unit` follows the grouped number (`1,200 chars`) and the input. `fractionDigits: 2` writes a plain number with exactly that many decimals (`2.30`) in cells and record facts. `unitField` names a sibling field that holds the unit per row: a currency code such as `usd` formats the value as money, anything else follows the number, worded by that field's `enumLabels` (`characters: "chars"` reads "46,000 chars") and with its own decimals rather than the column's. A money field whose `money.currencyField` holds a non-currency unit shows that unit the same way. `format: "date"` on a date-time field shows only the date. Dates in the current year leave out the year ("Mar 4"); `dateStyle: "medium"` always writes it ("Mar 4, 2026"). `timeStyle: "seconds"` writes a date-time with its seconds ("10:00:05"), in cells, record facts and templates; a fixed `format.dateTime` pattern gains seconds after its minutes (`"MMM d, yyyy, h:mm a"` reads "Nov 1, 2026, 9:30:15 AM"). `datePattern` writes one date or date-time field in its own pattern next to the app-wide `format.date` and `format.dateTime` (Unicode tokens, as date-fns reads them, in the app's time zone): `datePattern: "dd.MM.yyyy"` reads "15.05.1993" and `"MMM d, HH:mm:ss 'UTC'"` reads "Nov 28, 23:36:20 UTC", in cells, record facts and templates, and a date field's input shows and reads that pattern ("01.02.2024" is February 1); the full date stays in the tooltip. `format: "relative"` on a date or date-time leads with the relative time ("3 hours ago") and keeps the full date in the tooltip. A money field's `money.zero: "Free"` names a zero amount instead of writing $0.00. Lists of whole numbers: `format: "ranges"` writes them as runs, so model years `[2011, 2012, 2013, 2016]` read "2011–2013, 2016" in cells, record facts and cards. `emptyValues` names values that stand for an unknown one, such as a `9999` year: with `emptyValues: [9999]` and `emptyText: "n/a"` the value reads "n/a" on its own and inside ranges ("2016, n/a"), and without an `emptyText` it is left out.

A field's `control` picks its input: `"select"`, `"segmented"` or `"radio"` for an enum (by default up to four values are segmented and more are a select), and `"checkbox"` for a boolean instead of a switch. It works on resource fields and operation inputs alike.

A field's `label` names it everywhere; `surfaces` renames it where a place needs other words: `{ list: { label: "Product" }, filter: { label: "Product" }, form: { label: "Name" }, record: { label: "Product name" } }` for the column (and related lists), the filter chip and menu, the form input, and the record fact. `filter` and `form` also take `enumLabels` for the choices there, so a form can offer "Publish now" for a status the list shows as "Live". `list.enumLabels` gives cells a short label (`{ en: "EN" }`) and keeps the full one in their tooltip. `record` also takes `format`, `unit`, `fractionDigits`, `durationStyle`, `durationSpaced`, `dateStyle`, `timeStyle` and `datePattern`, which the record page and its peek use instead of the field's own: `{ format: "duration", unit: "ms", durationStyle: "precise", surfaces: { record: { format: "number" } } }` reads "11.2 s" in lists and "11,193 ms" in the record facts (related lists on the record page keep the list format).

A `format: "markdown"` field with `markers: "citations"` shows `[1]`-style citation markers as superscript numbers when it renders, for answers that cite their sources.

A field override keyed by a dotted path reaches inside objects and lists of objects, the same paths `hiddenFields` takes: `fields: { "messages.role": { enumLabels: { user: "Question", assistant: "Answer" } }, "messages.attempt.latency_ms": { format: "duration", unit: "ms" } }` relabels the role of each message and formats a value nested in it, and leaves the other item fields as generated. `[]` after a list name reaches its items, also when they are plain values: `"accessory_slugs[]": { relation: { resource: "products", kind: "belongsTo" } }` makes a list of product ids a multi record picker with record chips, and `key: "slug"` on that relation stores and sends the picked products' slugs instead of their ids. `admigo validate` reports a path the schema no longer has.

A boolean reads "No" when false and stays empty when missing. `enumLabels` names both values (`{ true: "Accessory", false: "Base product" }`); in a form a nullable, optional boolean offers Any, Yes and No, and `enumLabels.null` renames Any.

A resource's `noun: { one, other }` is the word for its records inside sentences when its `label` is a section name: a "Billing" list counts "6 accounts", reads "No accounts yet" when empty and offers "New account".

Empty values can say what they mean. A field's `emptyText` ("Retail", "Unknown", "Never", "Any IP" for an empty list) replaces the blank in cells and record facts, `emptyHint` (a template; nothing when it fills to nothing) explains it in the value's tooltip ("Not available from the API"), and `emptyText` is the input placeholder (on an optional enum or option select it is the first choice, which clears the value, such as "Generic within selected rules"), and the column stays even when most rows are empty. A resource's `empty: { title, description, filtered: { title, description } }` replaces "No orders yet" and "No matching orders" in its lists, views and record lists, with a line under the title (`text` and a plain `filtered` line still work as the title alone). The filtered copy shows only when people narrow the list with a filter or a search; a saved view takes its own `empty` for when it has nothing, so a clear review queue reads "All reviewed", not "No matching requests". A saved view with `attention: true` shows its tab count in a warning tone while it is above zero. The `columns` a saved view names stay in the table at desktop widths (1280px and up), which scrolls sideways before it drops one, and stay even when every row is empty or zero. `relations.<resource>.hidden: true` under a resource's own name also hides the list of nested records its record page infers from a field pointing at the same resource. A related list with no records is left out of the record page unless `relations.<name>.showEmpty: true`, which keeps it with the child resource's empty copy, or with its own `relations.<name>.empty: { title, description }` ("No handbooks yet."). The `relations.<name>` settings also apply to a list the record page infers from another resource's belongs-to field (named `<resource>_<field>`, such as `login-sessions_user`); they are kept as `relationSettings` on the parent resource. `relations.<name>.pageSize: 10` pages a related list in place, ten rows at a time, and `moreLabel: "Open full list"` words its link to the filtered list; `url: { page: "ordersPage" }` keeps its page in the address under that param (`?ordersPage=2`, page 1 left out), so a reload or Back returns to the same page. `summary: "{liveTokens} of 5 active"` writes a line under the related list's heading, a template over the parent record. `relations.<name>.filters: true` gives a related list its own filter bar with the child resource's filters (options, dependent pickers, bounds and pinned filters included), counted within the record; a picker's `dependsOn.field` may name the field that ties the child to the record, so a group's campaign filter lists that group's campaigns, and a page param named like a child filter (`/customer-groups/4?tab=sales&campaign=7`) starts the list filtered, and `relations.<name>.search: true` a search box that sends the child list's own search param (shown when the child resource is searchable). A whole child list (`listing.paginated: false`) is filtered, searched and sorted in memory after it loads, as a whole list is, so its search box needs no search param on the server. `relations.<name>.inline: true` edits the child's cells in place, as the main list does. A list nested under a sub-collection row (`/groups/{group}/products/{product}/people`) keeps in `relations.<name>.param` the row field that fills the row's path param; introspection finds it from the param's name and description (`product_summary.slug` for "The product slug"), and the override names it when the row's fields do not tell. When the child's list cannot filter by the field that ties it to the record (its `filterOps` lack `eq`, as on a list that declares no filters, or a child keyed by the parent's title), the related list reads the child's pages (up to 20) and keeps the record's own rows, paged in place without a link to the full list; a cursor-paged child that cannot filter is left out (`listRelated` throws `unsupported`) instead of listing every row, and introspection infers no relation to it.

A resource's `description` is the one line under its list header. A field's `description` is the help under its input, the tooltip and menu note of its column and the tooltip of its record fact.

Derived fields are added in overrides with a `type` and a `derive` rule (also inside an object or on the items of a list: `"plans[].seatLimit": { type: "string", derive: { cases: [...] } }` reads the item's own values); they are read-only and filled on every record read, rows of related lists included (a `secondary: "{recorded_as}"` on a related row reads its derived `recorded_as`). `{ template: "{min_seats..max_seats} seats" }` joins values (empty when a required one is missing), `{ cases: [{ when, value }], otherwise }` picks a value by rules (give the field `type: "enum"` and `enumValues` for a status badge with `display.statuses` tones; `value` and `otherwise` are templates too), `{ count: "versions" }` counts a list and `{ count: "messages", where: { field: "role", op: "eq", value: "user" } }` counts only the items a rule matches; over a list of strings or numbers the rule reads each value as `$value` (and the record as `$parent`), so `{ count: "fields", where: { field: "$value", op: "notIn", value: ["id", "name"] } }` counts the fields beyond the two base ones. `{ flags: { owned: "Owned", wishlist: "Wishlist" } }` lists the labels of the flags that are true (give the field `type: "list"` for chips), and `{ lookup: { ids: "chosen_ids", from: "candidates", key: "id", label: "product.name" } }` lists the labels of the ids found in another list of the row. `{ find: "history", where: { field: "computed_dispatch_date", op: "eq", valueField: "$parent.computed_dispatch_date" }, value: "id" }` picks one value of the first list item the rule matches (empty when none matches, the first item without `where`), so rules (`visibleWhen`, `disabledWhen`) and action `input` (`"$record.current_history_id"`) can use the history entry of the parcel's current dispatch. Inside a rule over list items (`where` of `count` and `find`, and `some`), `$parent` reads the record that holds the list. In a related list on a record page a derive rule reads the parent record under `$parent` (`{ lookup: { ids: "candidate_ids", from: "$parent.candidates", key: "id", label: "product_summary.name" } }` names a member's chosen products from the meeting's candidates). A derived field reads the derived fields declared before it, so a case can compare a count with another field. A field's `tones: [{ when, tone }]` colors its value when a rule matches the row (`positive`, `negative`, `warning`, `muted`, `strong`), `secondary: "{locale}"` adds one short, related muted value after it (it drops out while the value is cut; validation warns with `field.crowdedSecondary` when it joins several fields or holds a separator such as "•", and with `resource.codeTitle` when a `titleField` is derived from ids, codes or categories) (`secondaryLayout: "below"` stacks it under the value as a second line, beside the picture in a title cell, `secondaryLayout: "before"` writes it in front of the value at the value's size, inside a status between its icon and label (a derived `outcome` with `secondary: "{status}"` reads "404 Client error"), a list of templates such as `["{window_words}", "{spend_rate|money}/h now"]` stacks one line each and drops the empty ones, `secondaryFormat: "code"` writes it in monospace, and `surfaces.list.secondary` / `surfaces.record.secondary` replace it in lists or on record pages only), and `transform: "uppercase" | "lowercase" | "trim"` normalizes what is typed into it. `replace: { shopsync: "AutoSync" }` swaps each listed piece of a text value, ignoring case, wherever it is shown (cells, facts, choice chips, templates and record titles: "ShopSync importer" reads "AutoSync importer"), while filters and writes keep the stored text. `invert: true` on a top-level boolean field shows and edits its negation: `is_hidden: { label: "Visible", invert: true }` reads as a Visible switch that is on while `is_hidden` is false. The admin negates the value on every read and write, so records, rules, templates, forms, filters and facet counts all see the shown value, while equality filters, sort order and grouped counts are flipped on the way to the backend and a generated default becomes the shown value. It fails closed: a filter it cannot flip (a range such as `gt`, or a value other than `true`, `false`, `"true"` or `"false"`) is refused before anything is sent, and validation reports `field.invalidMetadata` for `invert` on a field that is not a top-level boolean, on a resource whose `validation.server` goes through an operation, and on a field an action sends to an operation. `writes` routes (create, update and transitions, with their bulk moves) send the stored value. `generate: { length: 8, alphabet: "ABCDEFGHJKMNPQRSTUVWXYZ23456789" }` adds a Generate button that fills a text input with random characters, such as a promo code. A list of short strings, such as country codes, is edited as chips: typed or pasted text splits on commas, semicolons and new lines (and on spaces when the item `pattern` allows none), each item takes the item `transform`, and items that break the item pattern or that the server rejects are marked. A list of integers (pages to read, `"1, 3, 5"`) is edited the same way: typed numbers split on commas and spaces, repeats and numbers outside the item `minimum` and `maximum` stay in the input instead of becoming chips, and the value is sent as numbers. `link: "https://northwind.example/products/{catalog_id}"` turns the value into a link filled from the row (`mailto:`, `tel:` and other URLs open outside the admin, a link to another site carries a ↗ mark, a path inside the admin opens in place), and a resource's `links: [{ label, href, when? }]` adds templated links, such as "View on website", to its record page. Instead of `href`, `to: { resource, id?, tab?, filters? }` points at another admin page by name: a record (`id: "{user_id}"`), one of its tabs (`tab: "billing"`, with `filters: { campaign: "{campaign_id}" }` to start the tab's lists filtered) or a list filtered by values of this record (`filters: { group_id: "{id}" }`). A field's `link` also takes that object form, `{ href | to, label?, when? }`: `label` shows a text link ("Chat") in place of the value, `when` links only the rows that match the rule, and on a list of objects the link belongs to each item and reads its values. `placement: ["record", "row"]` on a resource link also shows it at the end of every list row. `variant: "button"` draws a record link as an outline button instead of a text link, and `icon` names its icon from the UI's resource icon names (`"calendar"`, `"comment"`, `"order"`). Validation reports a `to` that names an unknown resource or filter field as `link.unknownTarget`. Rules read dotted paths (`draft_revision.status`, and `subscriptions.0.state` for one list item by its position, the same paths templates read) and compare two fields with `valueField` instead of `value`: `{ field: "card_country", op: "neq", valueField: "visitor_country" }`. Ordering rules compare a date with the clock through `now` with an optional offset in minutes, hours or days: `{ field: "last_ping_at", op: "lt", value: "now-120m" }` (no ping for two hours), `{ all: [{ field: "dispatch_at", op: "gte", value: "now" }, { field: "dispatch_at", op: "lt", value: "now+24h" }] }` (within a day). Text rules match a prefix or a pattern: `{ field: "external_ref", op: "startsWith", value: "idem_" }` and `{ field: "external_ref", op: "matches", value: "^idem_[0-9a-f]+$" }` hold only for strings, so `{ not: { field: "external_ref", op: "startsWith", value: "idem_" } }` hides an internal reference in `visibleWhen`, `derive` cases and `tones` alike; validation reports a non-string prefix or a pattern that does not compile as `rule.invalidValue`.

**Templates.** Every text written from a record (`derive` templates and case values, `secondary`, `emptyText`, link labels, picker labels, record notices, the action bar status and action copy) uses one template language, also exported as `fillTemplate(template, values, { fields?, format?, partial?, blank? })` (`blank` leaves a missing value empty instead of dropping the text):

- `{path}` inserts a value from the row, a nested path (`{draft_revision.number}`) or every item of a list (`{tags[].name}`, joined with commas). In the admin a bare placeholder is written like its field's cell (as stored in action copy and links): dates in the app date format (relative when the field has `format: "relative"`, without the time when a timestamp has `format: "date"`), money with its currency, enum and boolean values by their labels, numbers with a `format`, `unit` or `fractionDigits` by it, numeric strings such as `"42.25"` included (`{latency_ms}` with `format: "duration"` reads "868ms"); other values as they are.
- Filters pick a format on purpose: `{locale|label}` (the enum or yes/no label), `{stage|humanize}` ("first_time" reads "First time"), `{locale|upper}`, `{code|lower}`, `{published_at|date}` (the day only, also for a date-time; a bare `{published_at}` keeps the time), `{views|number}`, `{price|money}`, `{share|percent}` (0.042 reads "4.2%", 0 reads "0%"; trailing zeros drop, and the field's `fractionDigits` sets the most decimals), `{latency|duration}` (milliseconds: "2.4 s"), `{locale|language}` ("en" reads "English"; the admin names it in its interface language), `{region|country}` ("AT" reads "Austria"), `{started_time|time}` ("19:15:00" reads "19:15"; the admin writes a date-time's clock time in the app time zone and clock; `{at|time|seconds}` keeps the seconds, "10:00:05", and `seconds` after `date` does the same) and `{dispatch_at|relative}` ("in 3 hours", "2 days ago"; as the `secondary` of the field itself, `secondary: "{dispatch_at|relative}"`, the admin writes it beside the formatted date with a past or future arrow in table cells, facts and peeks); a code that names nothing stays as it is. `{locale|code}` keeps the text and marks the value as code, which the admin writes in monospace inside a `secondary` line; `fillTemplateParts` returns the filled template as `{ text, filters, value }` parts (a filtered part carries the stored value it came from) so your own renderer can do the same. `{error_code|raw}` writes the stored value as it is, without the enum label or format a bare placeholder gets ("rate_limited", not "Rate limited"). They apply left to right, so `{status|label|upper}` works. `validateConfig` reports an unknown filter as `template.unknownFilter`.
- An object placeholder writes each key with its value, joined with " · ": `{timings_ms}` over `{ retrieval: 120, model: 2400 }` reads "retrieval 120 ms · model 2,400 ms" when the field has `unit: "ms"` (a JSON or object field's `unit`, `format` and `fractionDigits` format its values); empty values are left out, and filters apply to each value. The `keys` filter writes only its keys, joined with commas: `{payload.changes|keys}` over `{ company: "Acme", vatId: "DE1" }` reads "company, vatId" (empty for an empty object).
- `{name ?? query}` takes the first filled value, and a quoted last choice is plain text for when none is filled: `{snapshot_name ?? buyer.name ?? "Account unavailable"}` names a deleted person. `{min_seats..max_seats}` writes a range ("2–4"), one value when both are equal or one is missing. `{#candidates}` writes the item count of a list.
- `{? · draft r{draft_revision.number}}` is an optional part: it drops, with its text, when a value inside it is empty. The `nonzero` filter also counts a zero as empty, so `{? · {cache_write|nonzero} cache write}` shows only when something was written (`{#photos|nonzero}` for an empty list). Outside an optional part an empty value leaves the whole template empty, so a link or a derived value never shows half filled; a `secondary` line keeps its filled parts and drops the separators next to the empty ones.

Rules can also match one item of a list on several conditions: `{ field: "warnings[]", op: "some", where: { all: [{ field: "blocking", op: "eq", value: true }, { field: "resolved_at", op: "empty" }] } }` is true only when a single warning is both blocking and open. A rule field written `#selected_pages` reads the item count, so `{ field: "#selected_pages", op: "neq", valueField: "page_count" }` compares a count with another field.

A field's `picker` words its relation picker or option list: `label` is a template over each option's record (`"{title} · {locale}"`, falling back to the record name when a placeholder is empty), `labelWhen: [{ when, suffix }]` appends a suffix to the options a rule matches (`" (default)"`), `empty: { title, description, filtered }` replaces "No results" when there is nothing to pick or nothing matches the search, and `create: false` leaves out "Create new…" in the picker. `unavailable: { text, remove, from }` words a chosen value the options no longer offer: `from: { path: "draft_revision.citations", labelField: "title" }` finds its saved row in the record (by `valueField`, `id` by default) to name it, `text` is a template over `{label}` and `{value}` ("{label} is no longer available in the current sources.") and `remove` labels the button that drops it ("Remove unavailable evidence"). `FormField` takes the same `picker` in its `field` shape. `picker` words the form's pickers only; list filter options keep the plain labels unless `surfaces.filter.picker` words them too.

A field's `options` fill its form control: `{ kind: "static", options }`, `{ kind: "resource", resource, labelField, valueField?, dependsOn? }`, `{ kind: "operation", operationId, path?, valueField?, labelField, dependsOn?, query?, paged?, searchParam? }`, `{ kind: "record", path, labelField, valueField?, from? }` or `{ kind: "meta", path, labelField, valueField? }`, where `path` reads the options from an array inside the response (`/flow/settings` → `agencies`) and `dependsOn` reloads them when another field changes (a list of `{ field, param }` or `{ field, filterField }` entries scopes them by several fields at once, waiting until each has a value; `optional: true` on an entry sends it only when set and does not wait for it). An `operation` source that pages on the server takes `paged: { param?, perPage?, perPageParam?, lastPage?, total? }` (the same shape as `useEndpoint` paging: `page` and `per_page` by default, the page count or total read from the answer by path), and `searchParam: "q"` sends the typed term (`query: { ready_for_print: 1 }` adds fixed params to every options request); the select then searches the server and offers Show more, and a list field's checklist does the same. `paged.mode: "pages"` shows one page at a time with Previous and Next buttons and a "2 / 7" count (when `lastPage` is read) instead of Show more, `previous` and `next` word the buttons ("Previous regions"), and picks on other pages are kept. `dependsOn.field` names a form field, a path of the record another field picked (`"$picked.product_slug.id"`, the integer id behind a slug-keyed pick) or a path of the record the form works on (`"$record.id"`). A `meta` source reads an array the list response carries beside its rows (`GET /stores/{store}/products` → `{ data: [...], listings: [...] }`): `{ kind: "meta", path: "listings", labelField: "title" }` adds `path` to the resource's `listing.meta`, so every list result, related lists included, returns that array in `ListResult.meta` under the same key, and the interface offers it as the field's choices for the rows of that list, with no request of its own. A `record` source reads a list inside a record: without `from`, the record the form works on (an edit form's record, or the record an action runs on: `{ kind: "record", path: "versions", labelField: "name" }`); with `from: "price_list_id"`, the record picked in that field, whether a relation picker's record or the row of the option chosen from another source (`path: "product_versions"`). `disabledWhen` on any source greys out the options whose row matches the rule, and `hiddenWhen` leaves them out of every select, paged select and checklist (a value the field already holds stays listed, so its label still shows). Both rules read the row, `$parent` (the row a nested item came from) and `$form.<field>` (the form's current values): `hiddenWhen: { field: "id", op: "eq", valueField: "$form.source_id" }` leaves out the source picked in another field. `preselectWhen` on a `resource`, `operation` or `record` source fills an empty field with the options whose row matches (the first one for a single value, all of them for a list), without marking the form changed. `preselect: "first"` fills it with the first option that can be picked (after `preselectWhen`, when both are set), such as the first citation of a new teaching step. List filters on the field use the same choices; when the filter needs another source than the form (every edition of the product's price lists in the filter, only the chosen price list's editions in the form), set it in `surfaces.filter.options`. A list of objects takes `removableWhen`, a rule read on each item, to keep Remove for the items it matches only. A `record` source on a part of an object or list item (`"content.steps.citation_ids"`) reads the record the whole form works on, so every item offers the same list. A list field with `options` is edited as a checkbox grid of the options (filtered by a search box once there are more than eight). A path can step into nested lists (`"data[].regions"`), and `labelField`, like `descriptionField`, takes a template in which `$parent` reads the row a nested item came from (`"Page {page} · {$parent.text}"`). A list of objects with `options` checks whole items: each option's value is its row cut to the item's fields (`{ page, bbox }`), so items without an id can be picked, and checked items are matched by those fields. `imageField` (a path to a picture URL) and `descriptionField` (a path, or a template such as `"{locale|upper} · {publisher} · {year}"`) on a `resource`, `operation` or `record` source add a thumbnail and a detail line to each option of the grid and of a select, so editions read as their cover, name and details. A list field's `pick` adds ways to fill it from an operation: `{ label, operationId, from: { resource, param } }` first picks one record of `resource` and sends its id as `param` (add every member of a group from `/groups/{group}/member-ids`), `{ label, operationId, search }` sends a typed term as the `search` param (look up attempts by SKU). `path` finds the rows in the answer and `valueField` the value to add (plain id arrays need neither). With `labelField` the rows open as a checklist (`descriptionField`, `imageField`, `preselectWhen` picks matching rows at once); without it every value is added. `item: { field, values }` adds objects to a list of objects (`{ id, is_excluded: true }`). Action inputs take the same `pick` through `operations.<id>.fields.<input>`. A self relation takes `relation.exclude: "self"` or `"self-and-descendants"` so a record cannot become its own parent or the child of its children.

Fields can carry help the server computes. `suggestFrom` names a record field with a suggested value, shown under the input with a Use button. `defaultFrom` names the server default and `overriddenFrom` the flag that says the value replaces it; the input then shows the default and a Reset to default button that sends `null`. `warningsFrom` lists warnings for the value. `fillFrom: { resource, fields: { into: "from" } }` adds a Copy from… picker that fills those form fields from another record.

Inline edits follow the field's rules too. `disabledWhen` locks a cell on the rows it matches, with `disabledReason` (a template over the row) as the explanation, shown in place of an empty value; in a related list both read the record page's record as `$parent` (`disabledWhen: { field: "$parent.catalog_id", op: "empty" }`); `editVia: { operation, param? }` saves an inline edit through a member operation (`POST /reviews/{id}/toggle-home`) with the value in `param` (the field name by default) instead of the record update; and an enum with `format: "cycle"` steps to its next value when its cell is activated.

A file or image field takes `file: { accept, maxBytes }`: `accept` lists media types, wildcards or extensions (`["application/pdf", "image/*", ".epub"]`) and `maxBytes` the largest size. The form schemas reject other files with the `fileType` and `maxBytes` issue codes before anything is sent. Introspection fills `accept` from a schema's `contentMediaType` and a multipart body's `encoding.<field>.contentType` (`application/octet-stream` means any file and is left out). A create or update that sends a file passes `onUploadProgress` on to the transport, as operation calls do.

Files that the API stores through a separate upload endpoint take `upload: { operation, key, param?, url?, groupBy?, readOnlyWhen? }` on the file, image or list field: a picked file is sent to `operation` first (as `param`, `file` by default), and the value keeps the `key` read from the answer (`url` gives the preview). On a list of objects, `groupBy` names an enum item field shown as tabs, new files join the open tab, and items matching `readOnlyWhen` (such as images from an integration) cannot be removed.

A field with a `union` that names its `discriminator` is edited in forms as a choice of variant followed by that variant's fields. When the variants are served by an endpoint instead of the spec's `oneOf`, set `union.variantsFrom: { operationId, path?, value?, label?, fields? }`: each served item gives the variant value (`name` by default), its label and its fields (`fields`, each `{ name, type, label?, required?, options? }`).

`dataSource.kind` is `"openapi"`, `"rest"` or the name of any other backend. Compare it with the known kinds, but treat `specUrl` as optional: it is guaranteed only for `"openapi"`.

## Membership filters

A list field that holds linked records, such as a task's labels or a product's tags, is filtered by the ids of those records: `{ field: "labels", op: "hasAny", value: [designId, docsId] }`. `hasAny` keeps records linked to at least one id, `hasAll` records linked to every id and `hasNone` records linked to none. The value is a nonempty array; the URL carries one `f.labels.hasAny=<id>` entry per id. The operators apply to `list` fields only, and an adapter that cannot encode one leaves it out of `filterOps`, so an interface does not offer it.

- **REST.** The mapping's `filter.ops` names a token for each operator, like any other operator; the Laravel preset sends `hasAny` as the plain filter (`filter[tags]=1,2`), and a backend with its own syntax maps it, for example `hasAny: "in"` for `filter[tags][in]`. Introspection offers the operators only on list fields whose encoded parameter the list declares. Such a field also gives the linked resource, named by the field's item relation or by the field name, a `manyToMany` relation back without `through`, whose `foreignKey` is the list field; core lists it with `hasAny` on the parent id. A `listParams` function encodes them itself when declared in `filterOps`.
- **PostgREST.** A list field linked by a `manyToMany` relation with `through` (named like the field, or the only one to its resource) filters through the junction: `hasAny` and `hasAll` join it with `!inner` under their own alias, `hasNone` keeps the rows whose join is empty. The junction column that names the linked record comes from its belongs-to field or from the reverse relation. Tenant scope also filters the join. Bulk writes by query cannot carry these filters and reject `unsupported`.
- **GraphQL.** A list field whose filter input declares `hasAny`, `hasAll` or `hasNone` takes the ids as that input's value; without one the operators stay off.

## The admin facade

`createAdmin(config, { adapter })` returns the one object the UI talks to. It owns resource and operation lookup, a microtask batcher for `load`, the related-list fallback, global search and memoized form schemas.

- **One `Admin` per app.** Create it once, at module scope or in a provider, and share it. A new instance per render or per request loses the batcher and the form schema cache.
- **Unknown names throw.** `admin.resource(name)` throws an `AdminError` of kind `notFound` when the config has no such resource; `admin.invoke` and `resource.related` reject the same way for unknown operation ids and relations. `admin.findResource(name)` returns `undefined` instead, for a name that may not be in the config. Read the available names from `admin.resources`.
- **Cache keys.** A list is identified by its resource name and its query, so build query keys from `resource.def.name` and the `Query`, for example `[resource.def.name, "list", query]`.
- **URL state.** `resource.serializeQuery(query, { defaults, prefix })` and `resource.parseQuery(params, { defaults, prefix })` map a `Query` to and from URL search params and report dropped params. A translatable field also accepts an `isNull` filter on one locale, such as `name.de`, so a "missing German" view survives the URL; adapters do not send these filters, and the UI applies them to the loaded page.
- **Typed records.** Records are `Record<string, unknown>` by default. Pass a map from resource name to record type, `createAdmin<{ products: Product }>(config, { adapter })`, and `admin.resource("products")` returns `Product` records and accepts only the names in the map. Operation ids then accept any string. Record types may be interfaces or type aliases, but must be objects. Records are not validated; the type is your claim about the backend.
- **Downloads.** A GET whose success response is a file (no JSON media type) is marked `download: true` and offered as an action; file answers arrive as a `Blob`, or a `File` named by `Content-Disposition`.
- **Search.** `admin.search(term, { signal, deadlineMs })` queries every resource with `globalSearch` settings that its adapter can search, and collects per-resource failures next to the hits. `globalSearch` only joins the command palette: a list shows its own search box whenever it declares a search param (`search: true`, set by the importer from the list's `q`/search param). A translated title shows its first filled locale. `globalSearch.group: "People"` heads the resource's hits in the palette with that name instead of the resource label; `icon: "resource"` leads each hit with the resource's icon instead of the record's picture (`"record"` keeps the picture without the trailing icon), and `subtitleStyle: "end"` or `"mono-end"` puts the subtitle at the row's end (in mono for slugs and codes). The palette's Go to lists pages and lists in sidebar order, hub entries as "Hub · Entry", and leaves out what the sidebar does not show until it is searched by name.

```ts
const products = admin.resource("products");
const queryKey = [products.def.name, "list", query];
const page = await products.list(query);
const record = await products.load(id);
const result = await products.deleteMany({ kind: "ids", ids: [1, 2, 3] });
```

## Aggregates

`resource.aggregate({ metric, groupBy, filters }, { signal })` answers dashboard questions: a `count`, or a `sum`, `avg`, `min` or `max` of a field, optionally grouped by a field or by a `day`, `week` or `month` bucket of a date field, over the normal list filters. It resolves to `{ key, value }` buckets; `key` is `null` when nothing is grouped, and time buckets are keyed by the ISO date their bucket starts on (weeks start on Monday).

An `hour` bucket groups a `datetime` field by the UTC hour it falls in and is keyed by that hour's start as an ISO instant (`2026-11-01T09:00:00.000Z`). Day, week and month buckets cut at the backend's own midnight; hours let a client regroup them into days in any time zone. `resource.capabilities().hourBuckets` says whether hours are available: always for whole collections (`listing.paginated: false`), for the REST profile when the aggregate operation lists an hourly grouping such as `placed_on:hour` in its `groupBy` enum, and for GraphQL when an aggregate binding declares `bucket: "hour"`. PostgREST aggregates group with `::date` and cannot group by hour, so an hour bucket rejects `unsupported` before a request is sent.

`resource.capabilities().aggregate` says how the answer is computed:

- **`native`.** The adapter implements `aggregate`. The REST adapter does so for every resource whose spec declares `GET <resource path>/aggregate`, the Admigo REST profile: `?metric=sum:total&groupBy=placed_on:day&<list filters>`, answered with `{ data: [{ key, value }] }` at the mapping's `itemsPath`. When the spec lists the allowed `metric` or `groupBy` values as an enum, anything else rejects `unsupported` before a request is sent.
- **`counts`.** Without an aggregate endpoint, core counts through list totals: one request for an ungrouped count, or one request per value of an enum or boolean field, at most 12 values. The requests run at most four at a time and share one abort signal, so aborting the call or one failing count cancels the rest. Every other request (sums, time series, other groupings) rejects `unsupported` with delivery `notSent`, so the UI can say which endpoint is missing.
- **`none`.** Lists report no total, or the adapter reports `aggregate: "none"`.

The request and bucket types are exported as `AggregateRequest` and `AggregateBucket`, so code that builds requests or caches answers can name them.

## Writes through operations

Some backends create or move records through a procedure instead of a plain write: an invitation that returns its link once, a task whose status may only follow a workflow. Declare the route on the resource and every caller of `create`, `update` and `updateMany` (forms, board moves, inline edits, bulk) goes through it:

```ts
resolveConfig(generated, {
  resources: {
    invitations: {
      writes: {
        create: { operation: "create_invitation", input: { email: "p_email", role: "p_role" } },
      },
    },
    tasks: {
      writes: {
        transitions: [
          {
            field: "status",
            operation: "transition_task_status",
            input: { id: "p_task_id", value: "p_status" },
            bulk: {
              operation: "bulk_move_tasks",
              input: { ids: "p_task_ids", value: "p_to_status", from: "p_from_status" },
            },
          },
        ],
      },
    },
  },
});
```

- **Update.** `writes: { update: { operation, partial? } }` sends `update(id, data)` to that operation, with the record id in each of its path parameters and the method it declares, so a member `POST /package-types/{id}` or an operation outside the resource's own paths (`POST /products/{product}` for rows listed under `/stores/{store}/products`) saves the record. `partial: true` sends only the changed fields. Declaring an update route offers `update` on the resource, so its forms and inline edits appear.
- **Create.** `create(data)` invokes the operation with the fields named in `input`, renamed to the operation's inputs (all fields when `input` is left out), and resolves to its answer, so a returned token can be shown once. Declaring a create route offers `create` on the resource.
- **Transitions.** An `update` that changes the field invokes the operation with the record id and the new value; other changed fields follow as a plain update. `updateMany` on selected ids uses `bulk`: with `from`, core loads the selected records, skips those already at the value and moves each source value in one call, reporting a refused group as failed. A selection by query, or a transition without `bulk`, updates plainly.
- `validateConfig` reports `writes.unknownOperation` and `writes.unknownField`.

A status field can also declare its lifecycle, so an interface offers the next steps by name instead of a raw status picker. `transitions` lists the states each state may move to; `actions` names the step that reaches a state, and `steps` names a step by the transition it makes, which wins when the same state is reached for different reasons. An interface names any other step from the states it connects:

```ts
resolveConfig(generated, {
  resources: {
    trips: {
      fields: {
        status: {
          lifecycle: {
            transitions: {
              PLANNED: ["DISPATCHED", "CANCELLED"],
              DISPATCHED: ["IN_TRANSIT", "DELAYED"],
              DELAYED: ["IN_TRANSIT"],
            },
            actions: { DISPATCHED: "Dispatch", IN_TRANSIT: "Start trip", CANCELLED: "Cancel" },
            steps: { DELAYED: { IN_TRANSIT: "Resume trip" } },
          },
        },
      },
    },
  },
});
```

## Settings documents

Some endpoints hold one settings object instead of a list: maintenance mode, a live banner, a sync status. `introspectOpenApi` imports each id-less `GET` that has a `PUT`, `PATCH` or `POST` on the same path, or `POST` triggers one segment below it, as a document in `config.documents`: `{ name, label, read, write?, actions, itemPath? }`. `read` and `write` are operation ids, `actions` the trigger operation ids, and `itemPath` the envelope key the read answer is wrapped in. A read-only endpoint without triggers, such as `/me`, stays a plain operation. A writable object with one array inside, such as `{ title, agencies: [] }`, is a document, not a list.

Required query parameters of the read operation key the document, such as `?edition=2026-11&locale=pl`; send them to both operations through `admin.invoke(id, { query })`. Trigger operations appear in `config.actions` with the `detail` placement, so their confirm text and success message are overridden like any action.

```ts
resolveConfig(generated, {
  documents: {
    maintenance: { label: "Maintenance mode" },
    banner: { label: "Live banner", read: "banner.show", write: "banner.update" },
  },
  exclude: ["system-tax-sync"],
});
```

An override renames a document or declares one over existing operations, for adapters without paths such as GraphQL. `exclude` drops one by name. A document whose read operation is hidden is dropped, a hidden write or trigger is left out, and a declared document whose read operation does not exist throws.

## Lists and actions

Resource and operation overrides shape lists and actions without code:

```ts
resolveConfig(generated, {
  resources: {
    proxies: { listing: { paginated: false } },
    users: { listing: { sort: { param: "sort_by", directionParam: "sort_direction" } } },
    jobs: { refresh: { every: 30, while: { field: "status", op: "in", value: ["queued"] } } },
    categories: { reorder: { strategy: "tree-rebuild", operation: "categories.rebuild" } },
    groups: {
      confirmDelete: { label: "Archive", body: "Archiving {name} stops its notifications." },
    },
    keys: { operations: { duplicate: false } },
    awards: { bulk: { selectableWhen: { field: "status", op: "eq", value: "pending" } } },
    cards: {
      fields: {
        stage: {
          lifecycle: { transitions: {}, allowedFrom: "available_moves[]", confirm: "Move it?" },
        },
        tasks: {
          itemOperations: {
            create: "tasks.store",
            update: "tasks.update",
            delete: "tasks.destroy",
          },
        },
        status: { filterPresets: [{ label: "Open", values: ["pending", "paid"] }] },
        email: { sensitive: "masked" },
      },
    },
  },
  operations: {
    "orders.pay": {
      input: { user_id: "$me.id", amount: "$form.amount" },
      params: { payment: { resource: "payments" } },
      confirm: {
        title: "Pay {amount}",
        body: "Fee {$preview.fee}",
        preview: "orders.quote",
        submit: "Pay {amount}",
      },
      result: { path: "data.url" },
      errors: {
        "409": "Already paid. Refresh the page.",
        "409:stale_quote": { message: "The quote changed.", reload: true },
      },
      disabledWhen: { field: "locked", op: "eq", value: true },
      disabledReason: "Locked orders cannot be paid",
      form: { order: ["amount", "note"], submitWhen: "valid" },
    },
    "accounts.connect": { redirect: { returnParam: "return_to" } },
  },
});
```

- **Whole lists.** A list that returns every row is searched, filtered (every scalar field gets its type's operators) and sorted after it is read, with totals for counts. `filterPath` filters by a path into a nested list. `listing.rank: [{ when: Rule, rank: 0 }]` orders it: each row takes the rank of the first rule it meets (unmatched rows last, read order kept within a rank), and a chosen sort keeps the rank as its tie-breaker.
- **Choice filters as objects.** `listing.filterList: { param: "filters", field: "field", values: "values", exclude: "exclude", fields: ["status", "locale"] }` sends the `eq`, `in`, `neq` and `notIn` filters of those fields as `filters[0][field]=status&filters[0][values][0]=complete&filters[0][exclude]=0` (the mapping's `booleans` write `exclude`), and gives the fields `in` and `notIn` ("is any of", "is none of"). Without `fields` every enum field goes this way; other filters keep their own params. `notIn` is also a filter operator of whole lists and PostgREST (`not.in`).
- **Sort.** `listing.sort` sends a field and direction pair; `sortKey` names a field's backend key and `sortDirection` its only direction. Both are imported from `sort_by`/`sort_direction` params. `listing.sortOptions: [{ value, label, default? }]` names the orders an enum sort param offers ("Most requested" for `sort=demand`): the REST adapter sends the picked `value` as the bare sort param, `?s=<value>` reads it from the URL, and the `default` option is the first order.
- **Paging params per list.** `listing.page` names the page params of one list when they differ from the mapping: `{ kind: "offset", pageParam: "page", perPageParam: "pageSize" }` or `{ kind: "cursor", afterParam: "cursor", firstParam: "limit" }`, and `listing.nextCursor` the response path of the next cursor (`"nextCursor"`). The importer reads them from the declared params (`page` with `per_page`, `perPage`, `pageSize`, `page_size`, `limit` or `size`; `cursor` or `after` with a `nextCursor`/`next_cursor` response field), so paging params never become filter fields. A cursor list reads its next pages by that cursor ("Load more" in interfaces), and a first offset page is sent as its first cursor page.
- **Largest page.** `listing.maxPageSize` is the most rows one page answers, imported from the `maximum` of the page-size param (`per_page`, `first`). Interfaces never ask for more: option lists, exports and chart reads page through it.
- **Trees.** Rows with a `children` array of the same resource import with `listing.tree` and a parent relation, and the REST adapter flattens them.
- **Refresh, reorder, delete copy, duplicate, selectability.** `refresh` (`every` seconds, at least 1, while the `while` rule holds on a row and every `otherwise` seconds when no row matches), `reorder` (`move`, `positions`, `tree-rebuild`), `confirmDelete`, `operations.duplicate` and `bulk.selectableWhen` are read by interfaces; `validateConfig` checks their rules and operations.
- **Lifecycle per record.** `allowedFrom` reads the moves a record allows from a path (`available_moves[]`, `available_transitions[].to`); `confirm` asks before a move.
- **Embedded items.** `itemOperations` names the operations that create, update and delete the items of a list field; `key` names the item id (default `id`) and `confirmDelete: false` deletes an item without a confirmation. When the create path ends in the item key (`POST /stores/{store}/channels/{channel}`), Add offers the key values the record lacks, read from the enum of the key field or of that path parameter. `toggle: true` lists every value of that enum with a switch instead: on runs create with the value in the path, off runs delete, and all switches of a record wait while one change runs. The importer wires them from the routes under the list: `POST /products/{product}/images` becomes create, and `DELETE /products/{product}/images/{image}` becomes delete keyed by the item's `id` when the items carry no `image` field; wired operations leave the record actions unless an override places them, and a gallery or a list of linked records (`tags`) keeps its own upload, attach and remove controls. Interfaces edit the items on the record page and inside board cards. An action override's `items: "top_ups"` names a list field of the target record that its form dialog lists under the form, with the field's item update and delete, for resources without a record page.
- **Catalog rows.** `catalog: { key: "plan" }` on a list of objects lists one row per enum value of the item field `key`, whether or not the record holds an item for it; the importer sets it, with `itemOperations: { update, delete, key }`, for item routes under the list such as `PUT` and `DELETE /accounts/{id}/plans/{plan}`, so those routes no longer warn that rows carry no `{plan}`. `enumDescriptions` describes each enum value (read from `oneOf` members with `const` and `description`, or `x-enum-descriptions` beside `x-enumNames`). An operation's `errors: { "404": { message: "Already off", success: true } }` settles that status as done, and `{ message, field: "email" }` shows the message under that field. A resource's create and update forms take the form behavior (`transform`, `generate`, `messages`, `placeholder`, the rules and cross-field checks) of the same-named fields of their bound operation's `operations.<id>.fields`, and a `label` or `description` set there (`country: { label: "Country (optional)" }`) as the field's form copy only (`surfaces.form.label` and `surfaces.form.description`), so lists and record pages keep the resource label.
- **Cross-field rules.** `exclusiveWith: ["since"]` rejects a field filled together with any named one (`exclusive`), `requiredTogether: ["per"]` asks for every empty member once one is filled (`requiredTogether`), and `maximumFrom: "price"` or `minimumFrom` bound a value by another field, compared exactly for money text (`maximumFrom`, `minimumFrom`). Each issue carries the other field's label as `{other}`, so `messages: { maximumFrom: "Must not exceed {other}" }` words it; `validateConfig` reports names that are no sibling field. Hidden fields take no part.
- **Param fields.** `operations.<id>.fields` also tunes the fields of the operation's path and query params (`label`, `enumLabels`, `visibleWhen`), so filter bars and forms over them read the same copy.
- **Variants.** `variants: [{ label, input, visibleWhen, disabledWhen, disabledReason, destructive, confirm, successMessage }]` offers one operation as several actions, each with fixed inputs over the operation's own, its own rules and its own tone, such as "Make sample: north" and "Unsample: north" for one toggle endpoint. On a record page the rules read dotted paths through a relation (`source.enabled`), and when the record embeds the relation without that field the related record is looked up.
- **One operation on two resources.** `placements: [{ resource: "revisions", placement: ["menu"], input: { source: "$record.source.id", expected_content_version: "$record.source.content_version" }, variants? }]` also offers the operation on another resource's records, with its own placement (the operation's, else `detail`), its input over the operation's own (path params included) and its own variants (the operation's by default), so Disable source shows on the source page and in the revision page's menu. Rules of a placed action read that resource's fields; a placement naming an unknown resource is reported as `action.unknownResource`.
- **Create and update as actions.** A create, update or other CRUD operation becomes an action once its override sets `placement` or `variants`: `"channels.update": { variants: [{ label: "Turn on", input: { enabled: true }, visibleWhen }] }` toggles one field from a row, and `resource`, `scope: "member"` and `input: { product: "$record.slug" }` attach another resource's create operation to a record. With `input`, the form of such an action asks only for the required fields the input leaves open. Inputs may be literals of any JSON scalar (`true`, `0`, `null`) besides `$record` paths.
- **Guarded money actions.** An action that moves money takes `review`, `idempotencyKey`, `conflict` and `lockAfterAmbiguous` (on the operation or a variant). `review: { title?, body?, bodyWhen?: [{ when, text }], values?: { to: { sum: ["creditMicros", "$form.deltaMicros"], abs? } }, checks?: [{ when, field?, message }], notices?: [{ when, text }], facts?, submit?, fresh? }` adds a step after the form: the record is fetched again (unless `fresh: false`), `values` are exact sums of record and `$form` paths (a leading `-` subtracts), and the texts, rules and facts read the record plus `$record`, `$form` (the body as it will be sent) and `$review`; a check that holds sends the admin back to the form with its message on `field`. `idempotencyKey: { field: "reference", prefix: "idem_" }` fills that body field with one value per opened dialog, resent on every retry, and leaves it out of the form. `conflict: { lookup: "ledger", query: { reference: "$form.reference" }, where?, items?, match: ["deltaMicros", "note"], found?, mismatch?, missing? }` settles a 409 by calling `lookup`: an item whose `match` fields equal the body's is a success (`found`), another one a refusal (`mismatch`, which reads `$found`), none the real refusal (`missing`, else the error copy) unless `unresolved: { when, text }` holds on the body (`when: { field: "$form.deltaMicros", op: "gt", value: 0 }` for a credit that only a duplicate can refuse), which shows its text and locks the fields as after a lost answer. After an answer that may have been lost (no answer or a 5xx) the dialog says so and locks the `lockAfterAmbiguous` fields. A variant's `fields` patch the operation's body fields for that variant only (`admin.operationForm(id, { variant })` builds its form), and `transform: "negate"` sends an amount typed positive with its sign flipped. A conflict lookup naming an unknown operation is reported as `action.unknownOperation`. An operation override with `placement: []` keeps its action, unplaced, so `ActionButton` and `useAction` still use its `input`, `result` and copy; a body field with `fixed` leaves the operation's form and is always sent.
- **Menus and success links.** `menu: "Import catalog now"` puts the operation's actions (all its variants) behind one menu button of that name, a submenu inside the row and record menus. `menuHeading: "Document language"` heads the menu's items, and a variant's `hint: "DE"` shows short muted text, such as a code, beside its label. `successLink: { label, href }` (on the operation or a variant) adds a link to the success notice; both are templates over `$record` and `$answer` (`"/imports?product={$record.slug}"`), and a path opens inside the admin.
- **No success notice.** `successMessage: false` on an operation or a variant finishes the action without a toast, for one whose dialog closing already says it worked (an approval that queues an import); a message that fills to blank shows no toast either, never an empty one.
- **Menu placement.** `placement: ["menu"]` keeps an action (all its variants) in the record's More menu, never as a header button, for a rare or risky action such as "Disable source…"; a destructive one reads as a destructive menu item.
- **Placed on purpose.** An action whose override sets `placement` or `variants` carries `explicit: true`; interfaces keep it as an action even when its operation is also the edit route of a field (`PATCH /sources/{source}/enabled` for `enabled`), which they otherwise leave to that field.
- **Action behavior.** `input` maps operation inputs from `$record`, `$form`, `$me` and `$page` (values a custom page hands to `RecordLayout actionInput`; literals otherwise) and leaves them out of the action form; on a resource's update operation it does the same for the edit form, so `"guides.update": { input: { expected_version: "$record.version" } }` sends the loaded record's version with every save without showing it (`OperationDef.input` keeps the mapping); the edit page and dialog also word a failed save with the update operation's `errors` copy, `reload` included, and keep what people typed until they load the current record; a list (`["$record.draft.version", "$record.published.version", "0"]`) takes its first present value; `params` adds a record picker for a path param the record cannot fill; `confirm` texts are templates over the record, `$form`, `$me` and `$preview` (the answer of `confirm.preview`), and `confirm.pending` names the button while it runs; `result` and `redirect` tell the interface what to do with the answer; `disabledWhen` shows the button disabled, with `disabledReason` as its explanation.
- **Refetch after an action.** `refetchAfter: [0, 3000]` lists the milliseconds after a finished run at which interfaces read the affected data again; the first read is always right away, so a backend that settles a moment later shows its result without a manual refresh.
- **Operation copy.** `errors` and `form` belong to the operation, so they hold wherever it runs, placed or not. `errors` keys are a status (`"409"`) or a status and the server's error `code` (`"409:already_queued"`); a value is the copy, or `{ message, reload, reloadLabel }` to offer reloading the current record while keeping the typed input (`reloadLabel` names that button, "Load current revision"). The copy is a template over the record, plus `{$label}` (the action or variant that ran) and `{$message}` (the server's reason): `"{$label} search not started: {$message}"`. `acknowledge: "I checked the citations"` (or `{ label, resetOn: [fields] }`) adds a consent checkbox its dialogs need before they submit. `confirm` copy holds for an unplaced operation too, and `confirm.facts` sums up the record inside its dialog. `form.order` lists the fields of its form first, `form.sections: [{ title: "Pagination", fields: [["perPage", "maxPage"]] }]` groups them under headings (an inner array puts fields side by side; `title` is optional for a section that only pairs fields, and `description` adds a line under the heading), `form.width: "sm" | "md" | "lg"` sizes its dialog (resolved as the operation's `formWidth`; left out, the UI picks one from the sections), and `form.submitWhen` keeps the submit button disabled until the form is `"valid"` or `"changed"`, or until a rule over the form values holds (`{ when: { field: "amount", op: "notEmpty" } }`, other fields checked on submit); `form.dirtyHint` words the hint beside it once something changed ("Unsaved changes" instead of the changed field names); `form.errorSummary: "server"` shows the form's error summary only after the server refused the fields (a 422), while checks in the browser show only under each field.
- **Rules.** A rule field may be a path (`summary.state`) and cross a list (`emails[].kind`), matching when any item matches; the validator checks the head field. `$picked.<relation field>.<path>` reads the record a relation field points at (`{ field: "$picked.registry_id.blocked", op: "eq", value: true }`): forms load it and pass it to `visibleWhen`, `disabledWhen`, `requiredWhen` and form notices, and the form schema checks `requiredWhen` against it while leaving it out of the values.
- **Rule cases.** `constraintsWhen: [{ when, constraints }]` adds the constraints of the first case whose rule holds to the field's own (a top-up needs `exclusiveMinimum: 0` while an opening balance may be `0`), checked by the form schema, and `descriptionWhen: [{ when, text }]` replaces the field's help text while its rule holds. `messages: { exclusiveMinimum: "Enter an amount above $0.", minimum: "Enter an amount of {limit} or more.", required: "Pick a date." }` words a failed check of the field by its issue code (`{limit}` and the other issue params fill in), over the app's default copy; a case's bound reports its own code. Both read the same values as the other rules, `$picked` paths included.

## Permissions

`resource.permissions({ signal })` says what the signed-in user may do with a resource, so an interface can hide or disable writes a role cannot make before the server rejects them. It resolves to `{ create, update, delete, actions }`, each a `{ allowed, reason? }` verdict; `actions` is keyed by the operation id of every action on the resource. An operation the resource does not offer is never allowed and carries no reason; everything else is allowed unless a permission source denies it.

The source is `createAdmin(config, { adapter, permissions })`, a function of the resource definition and `{ signal }` that returns a `PermissionGrant`, or, without it, the adapter's optional `permissions(resource, { signal })` method. A grant may set `create`, `update` and `delete`, and `actions` by operation id, to `true`, `false` or `{ allowed, reason }`; anything it leaves out is allowed. Sources are called on every request, so cache inside them when the answer comes from the network, and keep the server as the enforcement: a grant only shapes the interface.

### Roles

`access` on a resource (in the generated metadata or an override) names the roles that may read it, create, update, delete or run each action; `access` on a field names who may read and who may update it. Anything without `access` is open to every role.

```ts
const overrides = {
  resources: {
    "flow-settings": { access: { read: ["admin"] } },
    "flow-cards": {
      access: { read: ["admin", "flow"], update: ["admin"], actions: { move: ["admin", "flow"] } },
      fields: { budget: { access: { read: ["admin"] } } },
    },
  },
};
```

`admin.as(role)` returns the admin as that role sees it: resources it may not read are gone, fields it may not read are removed, fields it may not update are read-only, and writes and actions it may not make are not offered. The same admin is returned while no `access` is declared, and each role's view is cached. `AdmigoApp` applies it with the signed-in user's `role`, so navigation, the command palette, routes, record sections and inline editors all follow it. `PermissionGrant.read` lets a permission source deny reading at runtime; it is reported as `permissions().read`.

## Forms

`resource.form(mode)` returns the create or update form: `schema` for the whole record, `fieldSchemas` per field and `defaults()`. The schemas implement [Standard Schema](https://standardschema.dev), so any library that accepts it works without depending on the validator inside core. With react-hook-form, use `standardSchemaResolver`:

```ts
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useForm } from "react-hook-form";

const form = admin.resource("products").form("create");
const methods = useForm({
  resolver: standardSchemaResolver(form.schema),
  defaultValues: form.defaults(),
});
```

Each form takes nullability from its own request body. When a response marks a field nullable but a body does not (or the other way round), the importer records the bodies that accept `null` in `nullableIn` (`["update"]`), and `form("create").fields` reports that field as not nullable. Set `nullableIn` in a field override when the spec is wrong. A blank optional value (`""` or `null`) passes the schema: on a non-nullable field it becomes absent, so the body leaves the key out; a nullable field keeps it, and the built-in forms send `null`. Only a required non-nullable string still sends `""`.

`generate: { kind: "uuid", auto: "submission" }` makes a field a client-generated idempotency key: it leaves both forms, every `resource.create` sends a fresh UUID in it, and a retry of the same values after a failed create sends the same UUID again, so the API can drop the duplicate. Changed values or a successful create draw a new one.

A date field's `default` and its `constraints.formatMinimum` / `formatMaximum` may be relative to today: `"today"`, or `"today"` shifted by days, weeks, months or years (`"today+1d"`, `"today-2w"`, `"today+3mo"`, `"today+1y"`; a month shift keeps the month end). A `default` fills new records only: an edit form, or an operation form prefilled from a record, keeps a stored `null`. `defaultIn: ["create", "update"]` also fills an empty stored value on edit, and `defaultIn: ["update"]` keeps new records blank (and the field required on create). `defaults()` fills the date on every call, and `relativeDate(value, today?)` returns the ISO date a token stands for (or `undefined`), for your own date controls.

A field override with `fixed` (`fields: { kind: { fixed: "official_pdf" } }`) leaves the field out of both forms and sends that value with every `resource.create`, whatever the caller passed, for a body field the API needs but people never choose.

For nested content, dotted overrides such as `"content.steps.say": { label: "Say", format: "multiline" }` shape each part. `initial: { from?, by?, templates? }` says where a form starts a field the record does not carry: `from` lists record paths tried in order (`["draft_revision.content", "published_revision.content"]`), and `templates` gives a starter value per value of the `by` field (`by: "kind"`, `templates: { teach: {...}, summary: {...} }`), used when no path is filled. The built-in forms apply it; a new record follows the chosen `by` value until the field is edited.

`admin.operationForm(operationId)` builds the same kind of form from an operation's request body, for actions such as a refund. A read (`get`) operation has no body, so its form asks for its path and query params instead, for lookups such as a report by SKU. Pass the record id to its methods for member operations.

## Validation

Every form reports how it validates in `form.validation`: `{ mode, server, live, rules }`. Declare it per resource in `validation`, per create or update form in `validation.create` and `validation.update`, and per operation in `operations.<id>.validation`:

```ts
export default defineConfig({
  resources: {
    customers: {
      validation: { live: { debounceMs: 300 }, update: { mode: "server" } },
      fields: { email: { check: { operationId: "customers.checkEmail", idParam: "except" } } },
    },
    products: {
      validation: { rules: { kind: "record", path: "meta.rules", format: "fields" } },
    },
  },
  operations: {
    "orders.refund": {
      validation: {
        rules: {
          kind: "operation",
          operationId: "orders.refundRules",
          format: "jsonSchema",
          path: "data",
        },
      },
    },
  },
});
```

- **Modes.** `client` validates in the browser only and never calls the server. `server` leaves validation to the API: `schema` reports no issues but still strips hidden fields. `both` does both. The form-level mode wins, then the resource or operation mode, then the default `both`.
- **Server route.** `validation.server` is `"request"` (the default for resource forms: the normal write request with a validate-only marker), `{ operationId }` (a dedicated operation) or `"none"` (the default for operation forms). `form.validation.server` is `true` only when that route can actually be used, so show live server validation only when it is.
- **Live trigger.** `form.validation.live` is `"blur"` (the default), `"change"` or `{ debounceMs }`, and tells the UI when to validate. When a field sets its own `live`, use that for the field.

### Validate on the server without saving

`form.validateOnServer(values, { id, fields, signal })` resolves when the API accepts the values and rejects with an `AdminError` of kind `validation` and `fieldErrors` when it does not. `fields` limits the answer to the listed fields, for example the ones the user has touched. Other kinds pass through unchanged.

A validation must never save data, so core guards both ends:

- **Derived capability.** The `"request"` route needs `resource.capabilities().validateOnly`, which is `true` only when the adapter implements `validate` and reports `validateOnly: true`. Otherwise `validateOnServer` rejects `unsupported` with delivery `notSent` and sends nothing. A `client` form never calls the server.
- **Presets.** For the REST adapter, `RestAdapterOptions.validateOnly` is a preset name or a `RestValidateOnly` object. The `precognition` preset speaks [Laravel Precognition](https://laravel.com/docs/precognition). The adapter sends the same method, URL and body as the real create or update, plus the markers, which win over request meta.
- **Confirmation guard.** Every 2xx answer must carry the `confirm` header, with `value` when one is set (compared case-insensitively). Without it the call rejects `server` with delivery `answered` and says the data may have been saved: an API that ignored the marker has performed a real write.
- **CORS.** When the admin runs on another origin, the API must list the confirmation header in `Access-Control-Expose-Headers` (for Precognition: `Precognition`, `Precognition-Success` and `Vary`). Otherwise the browser hides it, and every validation fails with the guard error.

```ts
import type { RestValidateOnly } from "@admigo/core/openapi";

const validateOnly = {
  query: { dry_run: "1" },
  fields: { param: "validate_only" },
  confirm: { header: "X-Dry-Run", value: "ok" },
} satisfies RestValidateOnly;
```

A `RestValidateOnly` needs at least one marker in `headers` or `query`. `fields` sends the listed fields in a header or a query param, joined with `fieldSeparator` (default `,`).

### Async field checks

`FieldDef.check` declares a server check for one field through an operation: `{ operationId, param, idParam, dependsOn }`. `form.checkField(field, values, { id, signal })` sends the value under `param` (default: the field name), the present `dependsOn` values and, in update forms, the record id under `idParam` or in the single path param. It goes in the query for `get` and `delete` operations and in the body otherwise.

- A 2xx answer resolves. A validation answer rejects `validation` with `fieldErrors` keyed by the form field name, even when the operation names the parameter differently, plus the entries of its `dependsOn` fields. Other errors keep their kind. Aborting one call rejects only that call.
- A check that cannot be sent (a `client` form, an adapter without `invoke`, an unknown operation, an operation with several path params) is removed from `form.fields`, and `checkField` rejects `unsupported` with delivery `notSent`. A field without a check rejects `notFound`.
- Core neither debounces nor caches checks. Debounce with the live trigger and dedupe with the query key `[resource, "check", field, value, id, ...dependsOn values]`.

### Runtime rules

`validation.rules` names where the API publishes its current rules: `{ kind: "operation", operationId, format, path }` or `{ kind: "record", path, format }`. `path` selects the rules inside the response or the record; it uses the property path syntax described under [REST mapping and auth](#rest-mapping-and-auth). `format` is `"jsonSchema"` (`properties`, `required`, `type`, `nullable`, `readOnly`, `enum`, `const`, length, number and item bounds, `pattern`, `multipleOf`, `uniqueItems`) or `"fields"` (the `FieldDef` keys `required`, `nullable`, `readOnly`, `constraints`, `enumValues`, `enumLabels`, `visibleWhen`, `disabledWhen` and `requiredWhen`, keyed by field name).

`form.withRuntimeRules({ id, record, signal })` loads them and resolves to `{ form, dropped }`, a new form whose schemas include the rules:

- **Precedence.** Server rules win over config, and config wins over generated rules, key by key. `constraints` merge per key. With a generated `maxLength` of 120, a config override of 100 and a server value of 80, the form uses 80; when the server sends no `maxLength`, it uses 100.
- **Known fields only.** The server may tighten or loosen known fields but never adds fields. Unknown fields, unsupported or malformed keywords and rules that name unknown fields are left out and listed in `dropped`, such as `rules.price.format`.
- **Errors.** A payload that is not an object rejects `server` with delivery `answered`. A missing or `null` record path means no rules.
- **Identity.** The static form is never changed. A form without a rule source resolves to itself, so the UI can always call `withRuntimeRules`.
- **Cache scope.** `form.validation.rules` is `"record"` when the rules depend on the record or its id, `"form"` for an operation without an id, and `"none"` without a source. Key scope `record` as `[name, "record", id, "rules", mode]`, so invalidating the record also invalidates its rules, and scope `form` as `[name, "rules", mode]`. A create form whose source needs a record reports `"none"`.

### Translating issues

`createAdmin(config, { adapter, formatIssue })` passes every client issue to `formatIssue(issue)`, which returns the message. An issue is `{ code, field, params }`. `field` is the top-level form field name, the list field for list items, and `""` when the whole input is not an object. Without `formatIssue`, messages are zod's defaults, except a `required` issue raised by a rule or an empty string, which reads "Required". Core changes no global zod configuration. Server messages are shown as the API sends them; localize them with `meta.locale`.

| `code`                                  | When                                                                                                                                                        | `params`                                                                                   |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `required`                              | the value is missing, `null` on a non-nullable field, `""` on a required non-nullable string-like field, or a `requiredWhen` or visible-required rule holds | none                                                                                       |
| `type`                                  | the value has the wrong type, or a number is outside a bound core adds itself, such as the safe-integer range                                               | `expected`: the field type (the item type for list items), or `object` for the whole input |
| `format`                                | an `email`, `url`, `date` or `datetime` value is malformed                                                                                                  | `format`                                                                                   |
| `pattern`                               | a string does not match the declared pattern                                                                                                                | `pattern`: the declared source                                                             |
| `enum`                                  | the value is not one of the enum values                                                                                                                     | `values`: the allowed values joined with `", "`                                            |
| `minLength` / `maxLength`               | a string is too short or too long                                                                                                                           | `limit`: characters                                                                        |
| `minimum` / `maximum`                   | a number is below or above a declared inclusive bound                                                                                                       | `limit`                                                                                    |
| `exclusiveMinimum` / `exclusiveMaximum` | a number is at or beyond a declared exclusive bound                                                                                                         | `limit`                                                                                    |
| `multipleOf`                            | a number is not a multiple of the step                                                                                                                      | `divisor`                                                                                  |
| `minItems` / `maxItems`                 | a list is too short or too long                                                                                                                             | `limit`: items                                                                             |
| `uniqueItems`                           | a list has duplicates                                                                                                                                       | none                                                                                       |
| `custom`                                | anything else, such as unknown keys or uncoded refinements                                                                                                  | none                                                                                       |

New codes can be added in minor releases, so a `switch` over `code` needs a `default` branch.

## REST mapping and auth

The neutral defaults read item responses as bare records and encode multipart forms
with `true`/`false`, `null` and dotted nested keys (`dimensions.width`). An API that
wraps single records sets `response.itemEnvelope` (for example
`{ key: "data", siblings: ["meta"] }`); one that reads bracketed form keys sets
`writes.form`. The `laravel` preset carries both: the `data` envelope with `meta` and
`links`, and PHP form encoding (`1`/`0`, empty nulls, `dimensions[width]`).

`RestAdapterOptions.mapping` is a preset name (`generic`, `laravel`) or a `RestQueryMapping` object describing supported query params, envelopes, errors and write encodings. Its vocabulary is frozen except for named mainstream conventions expressible as data. Use resource functions for irregular APIs, or implement `DataAdapter` when the REST profile does not fit. `createRestAdapter` resolves and validates it once, at creation. Type a mapping object with `satisfies RestQueryMapping` to get completion and checks in `admin.config.ts`:

```ts
import { createRestAdapter } from "@admigo/core/openapi";
import type { RestQueryMapping } from "@admigo/core/openapi";

const mapping = {
  filter: {
    param: "filter[{field}]",
    ops: { eq: "", in: "" },
    opStyle: "suffix",
    arraySeparator: ",",
  },
  sort: { param: "sort", descPrefix: "-", separator: "," },
  page: { kind: "offset", pageParam: "page", perPageParam: "per_page" },
  response: { itemsPath: "data", totalPath: "meta.total" },
} satisfies RestQueryMapping;

const adapter = createRestAdapter(config, { mapping, validateOnly: "precognition" });
```

To change one part of a preset, spread it: `{ ...presets.laravel, filter: { ...presets.laravel.filter, ops: { eq: "", in: "", gt: "gt" }, opStyle: "param-template", param: "filter[{field}][{op}]" } }` sends `filter[status]=paid` and `filter[refunded][gt]=0`.

`filter.arrayParams` names how the API takes a list of values: `"join"` (the default for filters) sends `ids=1,2` with the mapping's `arraySeparator`, `"repeat"` sends `ids=1&ids=2`, and `"brackets"` (the Laravel preset) sends `ids[]=1&ids[]=2`; a parameter whose name already ends in `[]` is repeated as it is. Filters with a declared parameter use it, and so does every operation call (`useEndpoint`, `OperationForm`, actions and options read from an operation) for a query list whose parameter the spec declares without `style` or `explode`, or does not declare at all; a declared `style` or `explode` wins. Without `arrayParams`, operation lists follow the OpenAPI default, `ids=1&ids=2`.

The response paths (`itemsPath`, `totalPath`, `nextCursorPath`) and rule paths are property paths: segments separated by `.`, with `[0]` or `.0` for list items. Escape a `.`, `[` or `\` that belongs to a key with a backslash, as in `meta\.v2.total`. The keys `__proto__`, `prototype` and `constructor` read nothing. A malformed path, such as `data[` or `data[x]`, is rejected when the mapping or config is parsed.

A list response can carry objects beside its rows, such as KPI counts or a
campaign gate. Name them per resource with `listing.meta`, a map from a name to a
property path, and each list result returns them in `ListResult.meta`; a path the
response lacks is left out:

```ts
resources: { documents: { listing: { meta: { kpis: "kpis", gate: "meta.gate" } } } }
```

A resource `list` function returns its own `meta` instead.

`response.totalHeader: "X-Total-Count"` reads a nonnegative integer total; a valid header takes precedence over `totalPath`. `response.linksHeader: "Link"` reads `rel=next`, `prev`, and `last` into `ListResult.pagination`, each a neutral `Page`. The link query parameters must match `mapping.page`; omitted page sizes inherit the requested size and unrepresentable links are omitted. Cursor links also populate `nextCursor`. The list footer follows `pagination.next` when offset responses have no total, including a changed page size. Links are parsed as metadata and are never followed as arbitrary URLs. Browser servers must expose these headers through CORS. Link headers up to 64 KiB are accepted; larger headers fail explicitly so truncated reads cannot silently classify records as missing.

### Resource functions

`RestAdapterOptions.resources[name]` accepts `listParams`, `list`, `decode`, `encode`, and an optional resource `mapping`. The mapping reuses the existing type to handle different envelopes and paging conventions in one adapter.

- `listParams(query: Query)` returns `URLSearchParams` or a readonly record of string/string-array values. It replaces the whole list query encoding, including pagination, search, filters and sorting. Array values become repeated parameters.
- `list(body, headers)` receives the complete list document and response headers, and returns `{ items, total?, nextCursor?, pagination?, meta? }`. Resolve sideloaded records here before item decoding.
- `decode(raw: unknown)` returns one normalized record, after the configured list/item envelope is removed. It runs for list/get/create/update, nested relations and batched reads.
- `encode(record, mode)` returns an unknown request body for create/update/validate-only, fanout writes and the data payload of native bulk updates. Modes are `"create"` and `"update"`. JSON, multipart encoding and method overrides remain in the adapter. Empty write responses return the submitted normalized record.

These functions must be synchronous and pure: do not mutate input, perform I/O, refresh auth or catch transport failures. A preparation failure is `notSent`; a decoding failure after a response is `sent`, so bulk writes remain unconfirmed when their result cannot be decoded. The package still owns abort propagation, single-flight auth recovery, validate-only confirmation, batching and bulk reconciliation. Request metadata is applied after the resource query and validation markers are applied last.

The REST adapter reads several records at once with one `in` filter on the id field
(`getMany: "filterIn"`) only when that filter is available: the mapping defines `in`
and, when the id field lists its `filterOps` (as imported schemas do), they include
`in`. Otherwise it reads each record through `get` (`getMany: "fanout"`). Unpaginated
lists keep the mapping's filter, since their field operators run in the browser.

Declare `filterOps`, `search`, `cursor` and `total` per resource when a list function changes those capabilities. With `listParams`, defaults are conservative: no search, no filters, no total or cursor capability, and get-many uses individual reads. Native query-selection bulk is disabled and rejected before sending because list parameters cannot encode its selection body. Explicit id selections remain available. Unknown resource names reject during adapter construction.

### Migration before 1.0

Move `dataSource.mapping` and `dataSource.validateOnly` from `defineConfig`/`resolveConfig` to the second argument of `createRestAdapter`. Old keys now throw migration guidance; generated config stays serializable and transport-neutral. Export `restOptions` beside `overrides` in Lumen example config modules: the generator reads `restOptions.mapping` for introspection and runtime construction spreads the same options.

The incomplete `jsonApi` preset was removed. It mapped URL parameters but did not decode attributes, relationships or included resources. Use resource `list`/`decode`/`encode` functions for compound documents that fit the REST request model, or a dedicated `DataAdapter` for other protocols.

`validateConfig(config, { adapter })` includes the adapter's mapping-fit diagnostics. REST compares declared list parameters with its active mapping and reports unexplained names and coverage counts at `RestAdapterOptions.resources.<name>`. A resource `listParams` function clears those mapping diagnostics. Generated metadata carries no REST-specific issue codes.

`createRestAdapter(config, options)` takes `fetch` (or `fetchFromAxios(instance)` to send requests through your axios client), `headers()` and `query()` callbacks evaluated per request, `credentials`, `recover` for one retry after an unauthorized answer, and static `auth`:

```ts
const user = process.env.ADMIGO_API_USER ?? "";
const password = process.env.ADMIGO_API_PASSWORD ?? "";
const key = process.env.ADMIGO_API_KEY ?? "";

createRestAdapter(config, { auth: { kind: "basic", user, password } });
createRestAdapter(config, { auth: { kind: "apiKey", name: "api_key", value: key, in: "query" } });
```

Headers from `headers()` override `auth`, and per-call `meta.headers` override both. REST, PostgREST and GraphQL share request preparation, cancellation and single-flight session recovery. All default to `credentials: "include"`; set `credentials` explicitly to change the browser cookie policy. Current [Cloudflare Workers](https://github.com/cloudflare/workerd/blob/main/src/workerd/api/http.h) accepts this request option and ignores browser credential policy. Credentials containing CR, LF or NUL, and header API keys with characters above U+00FF, are rejected at creation, and error messages never include a credential value.

Upload progress: pass `onUploadProgress(loaded, total)` in the per-call options of `invoke`, `create` or `update`. When the adapter uses the platform `fetch` and a body is sent, the request goes through `XMLHttpRequest`, which reports sent bytes; the answer is mapped exactly as a `fetch` answer is, and the call's `signal` aborts it. A custom `fetch` (including `fetchFromAxios`) cannot report progress, so the callback is not called and the caller shows indeterminate progress.

## PostgREST adapter

`@admigo/core/postgrest` implements the same SPI for PostgREST, including
Supabase-style Postgres and GoTrue installations. It adds no dependencies and
uses Web APIs in browsers, Node and Workers.

```ts
import { createAdmin, resolveConfig } from "@admigo/core";
import { createPostgrestAdapter, introspectPostgrest } from "@admigo/core/postgrest";

const baseUrl = "http://localhost:8090";
const headers = () => ({ Authorization: `Bearer ${session.access_token}` });
const response = await fetch(`${baseUrl}/`, { headers: headers() });
if (!response.ok) throw new Error(`Introspection failed: ${response.status}`);
const inferred = introspectPostgrest(await response.json(), { baseUrl });
const config = resolveConfig(inferred.config);
const adapter = createPostgrestAdapter(config, {
  headers,
});
const admin = createAdmin(config, { adapter });
```

The generated config carries serializable `ResourceDef.key`, `FieldDef.format`
and relation `through` metadata through `resolveConfig`. Composite keys and JSON
columns therefore work after saving and reloading the config without passing
`inferred.resources` separately. That object remains available for explicit
adapter overrides. `inferred.issues` contains `ConfigIssue`s with code
`adapter.configuration` for information the document cannot establish.

The four public exports have distinct purposes: `introspectPostgrest` converts
OpenAPI 2 documents into config, adapter settings and issues;
`createPostgrestAdapter` supplies the SPI; `PostgrestIntrospectionOptions` types
schema overrides; `PostgrestAdapterOptions` types transport and query settings.
Helpers, wire types and GoTrue sessions stay internal to this entry point.

### Inference and overrides

Table/view routes and declared HTTP methods determine resources and operations.
`<pk/>` descriptions identify keys, including composite keys. Composite records
receive a read-only `_postgrestId` containing a JSON array of key values in schema
order. Reads and writes translate it into predicates over the real columns;
writes remove the synthetic key. Resources without keys support collection reads
and declared creation, while member operations stay disabled until keys are supplied.
Manual resources with `_postgrestId` require a composite `key` or a
`resources[name].primaryKey` override; missing key metadata fails at construction.

UUIDs remain strings; integer, numeric, boolean, date and timestamp formats map to
neutral field kinds. SQL default expressions are not used as literal form defaults.
Typed JSON objects and arrays retain recursive schemas; opaque `jsonb` stays JSON
and produces an issue. SQL arrays use list fields. Enumerated status fields and
Postgres types ending in `_status` use enum metadata when values are present;
transition graphs and CHECK-based values are not inferred. Text patterns and ordering
are advertised only for supported formats; opaque PostgreSQL string formats do
not inherit those capabilities. Structured fields are not sortable. Function
defaults make generated keys and audit timestamps read-only while ordinary due
timestamps stay editable. Returned
integers outside JavaScript's safe range are rejected; expose such columns as text
through a view when full bigint precision is needed.

Annotated single-column foreign keys become belongs-to fields and reverse
relations. Pairs of foreign keys covering a junction's composite primary key
produce many-to-many relations with pivot fields and an explicit `through`
junction name. Related lists remove internal junction embeddings from returned
records and scope both the child and junction. PostgREST omits some composite
foreign keys, including Teamflow's task-label joins. Supply them explicitly:

```ts
const inferred = introspectPostgrest(spec, {
  baseUrl,
  resources: {
    task_labels: {
      foreignKeys: [
        {
          columns: ["organization_id", "task_id"],
          resource: "tasks",
          referencedColumns: ["organization_id", "id"],
        },
        {
          columns: ["organization_id", "label_id"],
          resource: "labels",
          referencedColumns: ["organization_id", "id"],
        },
      ],
    },
  },
});
```

`resources[name].select` controls embedding, for example `"*,projects(*)"`.
Use PostgREST's relationship hints when multiple joins are ambiguous. Related
lists support inferred single-column reverse relations and junction relations.
Reverse relations from composite parent keys and joins to alternate unique keys
require explicit embedding and produce issues.
`/rpc/*` POST routes become operations with required/optional JSON argument fields.
Invoke workflows and `usage_aggregates` through `adapter.invoke` or `admin.invoke`;
RPC return shapes and arbitrary aggregate mappings are not inferred.

### Requests and guarantees

| Neutral query                               | PostgREST encoding                                                                                                   |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `eq`, `neq`, `lt`, `lte`, `gt`, `gte`, `in` | Corresponding operators, with quoted IN values                                                                       |
| Boolean equality, `isNull`                  | `is` / `not.is`                                                                                                      |
| Text `contains`, `startsWith`               | Literal-escaped `imatch` regexes; `startsWith` is anchored; `patternOperator: "like"` selects case-sensitive `match` |
| Array/object `contains`                     | `cs`; `arrayOperator: "cd"` selects contained-by semantics                                                           |
| `search`                                    | `wfts` on `resources[name].search.field`; optional `language` and search `mode`: `wfts`, `plfts`, `phfts` or `fts`   |

Operators are declared per field kind. Core's neutral filter vocabulary is
unchanged. A configured search field enables facade search unless config overrides
explicitly disable it.
`FieldDef.format: "json" | "jsonb"` distinguishes JSON arrays from SQL arrays.
`resources[name].jsonFields` remains available for manual overrides. Text pattern
filters reject an empty string; literal `*`, `%`, `_` and backslash characters
retain their meaning as data. Search defaults to websearch syntax, so spaces
and punctuation do not become raw `to_tsquery` expressions.

Lists use `limit`/`offset`, or `pagination: "range"`, and read totals from
`Content-Range`. Counts default to `exact`, including under RLS. Explicit
`count: "planned"` or `"estimated"` options are available globally or per resource;
these opt-ins advertise `capabilities(resource).total: false` because their
returned totals are approximate. They must not drive exact dashboard counts or
affected-row checks. An absent/unknown total is omitted. Expose `Content-Range`
through CORS in browser deployments.

Member reads and get-many use key filters. Get-many deduplicates and chunks IDs
(at most 100 per request), follows server-capped pages with exact counts, and
returns records and missing IDs in requested order. UUID key matching is
case-insensitive. CRUD requests use returned representations. Single-record
PATCH/DELETE requests send `handling=strict,max-affected=1`; ID chunks send a
bound equal to their size. The server must support these preferences to enforce
atomic affected-row bounds; verify this against the deployed PostgREST using
its [max-affected preference](https://docs.postgrest.org/en/v12/references/api/preferences.html#max-affected).

Bulk PATCH/DELETE sends selection filters and exclusions directly to the server
without list pagination. Query selections require a nonempty filter or search;
empty string, array and object containment patterns that match everything are
refused. The adapter counts the same scoped, excluded selection exactly before
writing, enforces `resource.bulk.maxSelectable`, and sends that count as a strict
`max-affected` bound. A widened selection fails atomically with `PGRST124`, mapped
to an answered conflict. Query selections use one write statement. Explicit ID
selections are chunked; each chunk is atomic, while multiple chunks can partially
succeed. Every bulk response must provide an exact affected count and matching
identifiers; truncated or malformed responses remain unconfirmed. Readable rows
blocked by write RLS produce forbidden failures, or a forbidden error when none
were writable, instead of an empty success.

Uniqueness errors and delete FK violations become conflicts; insert/update FK,
check and not-null violations become field validation errors. Invalid UUIDs on
key reads map to `notFound`; rejected write values identify the supplied field
when possible. Adapter/metadata errors such as unknown columns or malformed
PostgREST syntax are unsupported/server errors. `42501` follows HTTP status to
unauthorized/forbidden. The original payload remains in `cause`. Errors before
dispatch are `notSent`, acknowledged rejections are `answered`, and network/gateway
failures or invalid success responses are `sent`. Rows hidden by RLS appear
missing; a single empty update/delete returns `notFound` because it cannot
distinguish hidden rows from nonexistent rows.

Bearer JWTs use the existing `headers`/`recover` transport hooks. Alternatively,
`gotrue: { url, getSession, setSession, headers? }` obtains the bearer token from
an application-owned session and refreshes through GoTrue once after a 401.
Concurrent failures and delayed 401s from the old session share one refresh,
and `setSession` stores rotated tokens. Cancellation stops a caller waiting on
headers, scope, session or recovery hooks without cancelling other refresh waiters.
Do not combine `gotrue` and `recover`. Static API-key/basic auth remains available
through `auth`, for example an API key required by a gateway.

`scope: { kind: "header", name, value }` sets a protected tenant header on every
request. Filter scopes use `{ kind: "filter", field, value, resources?, rpc? }`:
reads/writes intersect the tenant predicate, inserts and updates enforce its value,
and `resources` maps exceptional resources to their tenant column. A `null` mapping,
for example `resources: { profiles: null, organizations: "id" }`, explicitly leaves
that resource to database RLS without adding a tenant column. Map every resource
without the default tenant column, including resources only reached by relations.
Naming the column explicitly, for example `resources: { tasks: "organization_id" }`,
keeps the scope when config hides that column from the interface.
A `{ through }` mapping, for example `resources: { profiles: { through: "memberships" } }`,
scopes a resource without a tenant column by a linking resource that has one: reads
join `memberships` with `!inner` on the tenant value and strip the join from the rows,
updates and deletes first count the targeted rows outside the tenant and refuse with
`forbidden` before sending when any are, and inserts are sent unchanged.
`rpc` maps operation IDs to tenant argument names. A `null` mapping, for example
`rpc: { organization_usage: null }`, declares an RPC that deliberately spans tenants
and sends its body unchanged. These keys are typed from the config. Unknown mappings and missing tenant columns/RPC arguments fail when the
adapter is created; an unmapped RPC fails before dispatch. Scope values may be
callbacks and are captured once per operation, including chunks, junctions and
retries. An empty value rejects scoped requests before dispatch while RLS-only
resources stay readable, so an app can list its tenants before choosing one.
Per-call input or metadata headers cannot override tenant headers,
authorization/static API-key headers, `Range`, `Prefer`, `Accept*` or `Content-*`.
Database RLS remains the security boundary, including RPCs accepting IDs or tokens.

The adapter does not advertise cursors or validate-only writes. With exact totals
it reports `aggregate: "counts"`, so dashboards count records and enum groups
through list totals. When the server runs with `db-aggregates-enabled`, which the
OpenAPI cannot reveal, opt in with `aggregates: true` (or per resource under
`resources`) and every aggregate is one request with the list filters and scope:

```ts
const adapter = createPostgrestAdapter(config, { aggregates: true });
await adapter.aggregate(tasks, {
  metric: { fn: "sum", field: "estimate" },
  groupBy: { field: "created_at", bucket: "day" },
  filters: [{ field: "status", op: "eq", value: "done" }],
});
```

If the server answers that aggregates are off (`PGRST123`), the adapter stops
asking and reports counted aggregates again, so counts keep working through list
totals and other metrics fail before a request is sent.

That sends `GET /tasks?status=eq.done&select=key:created_at::date,value:estimate.sum()`.

Time buckets group by `::date` in the database time zone (hour buckets reject
before sending); weeks and months are
folded from days, and weekly or monthly averages are computed exactly from sums
and counts. `sum`, `avg`, `min` and `max` need a numeric field. Grouped answers are
limited to 1000 rows (days for week and month buckets), so the server's
`db-max-rows` must allow at least 1001.
Teamflow's OpenAPI describes grants, not per-user permissions, so operation metadata
is not a promise that a particular JWT can write.

### Server opt-in rollback check

The adapter reports `validateOnly: false`. A deployment doctor can separately
probe PostgREST's transaction rollback support after a server operator enables
`db-tx-end = "commit-allow-override"` (or `PGRST_DB_TX_END`). Send a disposable
POST/PATCH with `Prefer: tx=rollback,return=representation`, require a successful
answer with `Preference-Applied` containing `tx=rollback`, then re-read the
record and verify the insert is absent or the previous values remain. Clean up
the disposable row if rollback was not applied. An unconfirmed preference must
never be treated as a successful dry run. This manual server check does not
enable the adapter's validation capability. See PostgREST's
[transaction end preference](https://docs.postgrest.org/en/v12/references/api/preferences.html#transaction-end-preference)
and [server configuration](https://docs.postgrest.org/en/v12/references/configuration.html#db-tx-end).

## GraphQL

```ts
import { createAdmin, resolveConfig } from "@admigo/core";
import { createGraphqlAdapter, introspectGraphqlEndpoint } from "@admigo/core/graphql";

const endpoint = "http://localhost:8070/graphql";
const headers = () => ({ Authorization: `Bearer ${session.accessToken}` });
const inferred = await introspectGraphqlEndpoint({ endpoint, headers });
const config = resolveConfig(inferred.config, {});
const adapter = createGraphqlAdapter(config, {
  metadata: inferred.metadata,
  issues: inferred.issues,
  headers,
  recover: async () => session.refresh(),
});
const admin = createAdmin(config, { adapter });
```

GraphQL dialects are data: `GraphqlConventions` names the connection fields (`nodes`,
`edges`, `node`, `pageInfo`, `hasNextPage`, `endCursor`, `totalCount`), the arguments
(`input`, `filter`, `order`, `first`, `after`), the payload fields (`deletedId`,
`userErrors`) and the aggregate `pageSize`. The exported `relay` preset is the default.
Pass partial `conventions` to either introspection function; the returned metadata
carries them into the adapter. Edge connections and direct node lists both work.

```ts
const inferred = introspectGraphql(schema, {
  endpoint,
  conventions: { nodes: "items", totalCount: "total", input: "data" },
});
const adapter = createGraphqlAdapter(inferred.config, { metadata: inferred.metadata });
```

For offline generation, `introspectGraphql(sdlOrIntrospection, { endpoint })` accepts
SDL, an introspection result, or its `{ data }` envelope. Both introspection functions
return `{ config, metadata, issues }`. Resolve the neutral config with the normal
overrides, and pass the accompanying serializable metadata to the adapter. The
metadata retains the canonical schema and resource bindings, so GraphQL transport
choices do not become requirements of the `DataAdapter` SPI. Pass `issues` to the
adapter to include resource diagnostics in `validateConfig(config, { adapter })`.
Global issues remain in `inferred.issues` and should be displayed once.

The public exports each serve a separate boundary: `introspectGraphql` supports
build-time generation, `introspectGraphqlEndpoint` performs authenticated discovery,
and `createGraphqlAdapter` implements the SPI. `GraphqlIntrospectOptions` names
reusable inference declarations, `GraphqlIntrospection` names the serializable
result, and `GraphqlAdapterOptions` names runtime setup. Nested binding and scalar
mapping types are reached through those types; schema internals and document
builders are private. [GraphQL.js](https://www.graphql-js.org/docs/) is an optional
peer dependency used only by `@admigo/core/graphql`. Install `graphql` alongside
core when using that entry; REST consumers do not need it. It handles schema
parsing, introspection, validation and AST printing. The adapter uses Web APIs.

Inference follows these rules:

- Query fields with Relay `edges.node` and `pageInfo` become resources when the
  node has an `id`; object types implementing `Node` also become resources. The
  first connection for a type is its default list. Additional connections, such
  as `latestPositions`, remain operations and produce a diagnostic until mapped.
- Scalar and enum types, nullability, nested objects, arrays and input defaults
  become field metadata. Enums ending in `Status` produce a GraphQL diagnostic:
  their transitions and terminal states cannot be inferred. The neutral model
  carries only their enum values. `Date`, `DateTime`,
  `Money` and `GeoPoint` map to date, datetime, decimal money and JSON respectively.
  Override or extend these with `scalars: { CurrencyAmount: { type: "money",
money: { scale: "minor", currency: "EUR" } } }`. Unknown scalars use JSON and
  produce a `ConfigIssue`; a scalar's internal wire representation is not guessed.
- Object fields targeting resources become embedded belongs-to relations.
  Scalar ID fields ending in `Id` or `_id` target matching resource/type names;
  a type suffix also handles `originDepotId`. `parentId` targets the same resource,
  enabling hierarchy pickers. Connection fields infer their foreign key from the
  child type (for example `Trip.stops` uses `Stop.tripId`). Unmatched keys produce
  diagnostics. Override with `relations: { ownerId: { kind: "belongsTo",
resource: "drivers" }, stops: { kind: "hasMany", resource: "stops",
foreignKey: "tripId" } }`.
- `create<Type>`, `update<Type>` and `delete<Type>` associate CRUD mutations.
  Their `input` objects supply operation form fields; other mutation arguments
  supply operation fields, with `id` represented as a member parameter. CRUD
  returns a direct node, `{ node, errors/userErrors }`, or, for deletion,
  `{ deletedId, errors/userErrors }` or a Boolean. Other mutation names remain
  operations. Resource fields are read-only when absent from both write inputs;
  create requirements come from the create input. The actual mutation input
  remains authoritative when create and update accept different fields.
- `filter` input fields containing operator objects become per-field `filterOps`.
  `order: { field: <Enum>, direction: <Enum> }` maps enum names such as
  `SCHEDULED_START` to `scheduledStart`. An order list supports multiple sorts;
  a single order object supports one. Unsupported operators, compound filters
  such as `bbox`, required extra arguments and ambiguous queries are diagnostics.
  Enum filters require matching enum input types. A mismatch produces a
  `ConfigIssue` and disables those operators. Declare `filterValues` to map every
  enum value to its wire value, for example `regions: { filterValues: { kind:
{ COUNTRY: "country", REGION: "region", DEPOT: "depot" } } }`. The adapter
  encodes equality and membership values; string searches are not enum operators.
  Ordering requires both ascending and descending enum values (`ASC`/`DESC` or
  `ASCENDING`/`DESCENDING`, case-insensitive).

Declare exceptions in `resources` when introspecting. Keys identify resources;
`type`, `list`, `get`, `create`, `update`, `delete`, `bulkUpdate`, and `bulkDelete`
name schema types or root fields. A declared single query accepts `id`. Bulk
mutations accept `ids`, and updates require an `input` object. They return `results` containing `id`
and `errors` or `userErrors` for each item. Empty error arrays confirm success;
missing, duplicated, or contradictory outcomes are unconfirmed. A payload error
with item results preserves explicit row failures and leaves all other rows
unconfirmed. `bulkDispatch` is an action: invoke it with `{ body: { ids } }` to
receive a `BulkResult`. Binding an action without `input` as `bulkUpdate` produces
a diagnostic and drops that binding. Empty update patches reject before transport.
Query selections and undeclared bulk operations also reject. Bulk CRUD IDs are
deduplicated and chunked at 100.

Aggregate meaning also requires a declaration. Each binding maps one metric and
grouping to a query; fixed `arguments` select it. For example, Fleetwatch trips can
count by status through its generic aggregate query:

```ts
const trips = {
  filterValues: {
    status: {
      PLANNED: "planned",
      DISPATCHED: "dispatched",
      IN_TRANSIT: "in_transit",
      DELIVERED: "delivered",
      DELAYED: "delayed",
      CANCELLED: "cancelled",
    },
  },
  aggregates: [
    {
      query: "tripsAggregate",
      metric: { fn: "count" },
      groupBy: { field: "status" },
      arguments: { metric: "COUNT", groupBy: "STATUS" },
      filterArgument: "filter",
      key: "key",
      value: "value",
    },
  ],
} as const;
```

The adapter matches the declared metric and grouping, follows connection pages,
and returns buckets. Repeated keys are added for count and sum; other duplicate
metrics reject. Object and object-list aggregate results are also supported.
`filterArgument` names an optional argument with the normal per-field filter
shape; filters otherwise reject. When the grouped field declares `filterValues`, bucket
keys are decoded from wire values back to enum values, and an undeclared key is a
response error. For dynamic dashboard arguments, invoke the
query operation directly. Without declared aggregates, list totals support the
facade's existing count fallback. With declared aggregates, an unmatched count
also falls back when the list guarantees a total. Other unmatched metrics reject.

Lists use `first`/`after`, returning `nextCursor` and `total` only when available.
Nullable `totalCount: null` means unknown total. The `total` capability is true
only for non-null counts, so automatic counts require a guaranteed total.
Declare `maxPageSize: 100` to enforce a server limit before transport. Null edge
nodes produce an explicit answered error; invalid cursors produce validation
errors on `after`, allowing a caller to reset pagination.
Offset page 1 is accepted as a convenience; later pages require cursors. `get`
and `getMany` use `nodes(ids:)`, aliased `node(id:)` fields, or a declared single
query. The existing facade batches `resource.load` calls per microtask, preserving
order and cancellation without an additional client cache. An alias-local invalid
or missing ID becomes missing without discarding other aliases. A forbidden alias
rejects the batch with `forbidden/answered`: the neutral batch result has no
per-ID error slot, so access denial cannot be represented as a missing record.
Unscoped errors, nested errors, unknown codes, and `nodes(ids:)` errors still fail
the request. Documents are ASTs
validated against the schema; all values, including IDs and cursors, are variables.
Selections honor resource field metadata, include identity, and leave connection
relations for explicit related-list requests. Embedded resources select identity
and `displayFields` (defaulting to available name/title/label/code fields). Batched
aliases share a fragment. Recursive object selections are
bounded; their unresolved shape is reported during inference.

Bearer/OIDC uses `headers()` and single-flight `recover()` callbacks.
Static basic/API-key auth and
`fetch`, `credentials`, and per-call `meta.headers` are also supported.
`credentials` defaults to `"include"`, as in REST. Recovery
retries once after a confirmed unauthorized answer. Partially executed mutations
are never retried. Mutation error arrays are recognized from their schema item
shape and combined across `errors` and `userErrors`; query fields named `errors`
remain domain data. CRUD payloads may use `node` or a field of the resource type.
Payload errors preserve field paths (including array indices) after stripping the
declared input argument prefix. Known codes map to `AdminError` kinds. Schema
validation and parse failures report server drift with `introspect --refresh`
guidance; GraphQL HTTP 400 response bodies are retained for both
`application/graphql-response+json` and `application/json`. Codeless errors in
these 400 responses are `server/answered`. Preparation failures are
`notSent`, explicit rejections are `answered`, and network failures, malformed
responses or uncertain execution are `sent`. Validate-only and free-text search
are not declared capabilities.

The SDL-backed MSW tests execute generated documents with GraphQL.js and run the
contract kit for CRUD, every inferred Region filter/sort, cursors/totals, missing
and large lookups, auth recovery, cancellation and native partial bulk results.
Additional unit tests cover inference, nested relations, operations, aggregates
and delivery. `test/graphql/fleetwatch.integration.test.ts` uses real Keycloak
roles, refreshes a Keycloak token after a forced 401, and deletes its temporary
records. It skips only when the default local API is unreachable. When
`FLEETWATCH_URL` is set, an unreachable or unhealthy API fails the suite.
`FLEETWATCH_URL` and `FLEETWATCH_ISSUER` override the local URLs. The dedicated
GraphQL workflow starts and seeds the Fleetwatch stack, then runs the suite with
an explicit URL. The browser bundle smoke test uses a Node VM without Node globals;
it does not establish workerd compatibility.

## Writing an adapter

An adapter implements `DataAdapter` from `@admigo/core/adapter`. Only `capabilities`, `list` and `get` are required:

- **Optional methods.** `create`, `update`, `delete`, `updateMany`, `deleteMany`, `getMany`, `listRelated`, `invoke` and `aggregate` may be left out, for example by a read-only adapter. The facade then rejects calls to them with an `AdminError` of kind `unsupported` and delivery `notSent`, loads records one by one through `get` when `getMany` is missing, and lists related records through a foreign-key filter when `listRelated` is missing. The REST adapter reads a relation with an `operationId` under the parent's path through that route with the parent's id; it falls back to the child's own list with a foreign-key filter when the route cannot take the sort or filters asked for, unless the child itself lives under the parent's path, where the route is the only way and the sort or filters it does not declare are left out.
- **Capabilities are synchronous and fixed.** `capabilities(resource)` is read once per resource, on first use, and must return at once. An adapter that discovers its capabilities at runtime, for example through an OPTIONS request or schema introspection, does that before `createAdmin` and answers from what it learned.
- **Derived capabilities.** `resource.capabilities()` fills every member from what the adapter implements: `writes` is true only when `create`, `update` and `delete` are all present and the adapter does not report `writes: false`, `bulk` keeps the reported strategy only when both `updateMany` and `deleteMany` are present and is `"none"` otherwise, `getMany` is `"fanout"` without `getMany`, and `filterOps` lists every filter operator when the adapter does not report the ones it can encode (the REST adapter reports the operators its mapping defines, in the order of the `FilterOp` union), and `aggregate` is `"native"` only when the adapter implements `aggregate` and reports `aggregate: "native"` (see [Aggregates](#aggregates)).
- **Open values.** `getMany` and `bulk` name known strategies but accept any string, so an adapter can report its own.
- **Evolution.** New members of `DataAdapter` and `AdapterCapabilities` are always optional, with defaults in core, so an adapter written today keeps compiling and working.

## Errors

Every failure is an `AdminError` with a `kind` (`validation`, `unauthorized`, `forbidden`, `notFound`, `conflict`, `unsupported`, `server`, `network`), an optional `status`, field and form errors, an optional server `code`, and a `delivery` (`notSent`, `sent`, `answered`) that tells whether a write may have reached the server. The REST adapter reads `code` from the body through `errors.codePaths` (default `code`, `error.code`, then a string `error`), GraphQL from the first coded entry and PostgREST from the database code. New kinds can be added in minor releases, so a `switch` over `kind` needs a `default` branch.

## Privacy and dependencies

Core sends no telemetry. The only requests it makes are the ones your adapter sends to your API.

Core runs in browsers, Node 20+ and Cloudflare Workers. Its runtime dependencies are small, MIT-licensed, ESM and free of Node-only APIs:

- `zod` builds the form schemas inside core. Public types never mention it: forms expose Standard Schema.
- `dot-prop` reads the configured paths in list responses and runtime rule payloads.
- `p-limit` caps how many requests run at once when ids are fetched or changed one by one.
- `es-toolkit` splits and dedupes id lists.
- `@web3-storage/parse-link-header` parses Link relations with an explicit size limit and overflow errors.

No dependency type appears in the published declarations, so your types never depend on these packages.

## Structured fields

`FieldDef` describes objects with recursive `fields`, arrays with `type: "list"` and one `items` field, and translations with `type: "translatable"`, `locales`, `requiredLocales` (the locale keys the schema requires; forms reject a value that leaves one blank) and one `items` schema. Relation and file arrays use relation/file items. `itemType` is removed. Items have singular names and labels. Recursive references stop at bounded opaque JSON fields. Structured fields are not sortable by default.

In client and both modes, top-level form validation strips unknown, read-only and hidden values. Nested objects preserve those keys, including read-only ids, so editing one child does not discard stored data. Validation still reports paths such as `socials.0.url` and `title.pt`.

Fixed relations require a `resource` and may specify `embedding: "id" | "object" | "link"`. Polymorphic belongs-to relations instead declare `polymorphic: { typeField, idField, resources, location }`; `location` is `"value"` for keys inside one object or `"siblings"` for columns in the enclosing record. `ResourceDef.relations` owns many-to-many `attachOperationId`, `detachOperationId` and `pivot` metadata; field items describe the values. Invoke declared operations through the operation API.

Money metadata is `money: { scale: "minor" | "decimal", exponent?, encoding?, sign?, currency?, currencyField?, fractionDigits? }`. Core does not rescale stored values. `@admigo/ui` shows and edits minor-unit amounts in major units of the field's `currency`, or of the currency stored in `currencyField`, with `fractionDigits` or the currency's own digits. `exponent` sets the minor unit of a `minor` amount (`exponent: 6` for micro-units, 1 USD = `1000000`; the currency's digits when left out). `encoding: "string"` says the amounts travel as integer strings (`"-125437500"`, or decimal strings for `decimal`), so amounts past 2^53 stay exact; forms accept integer numbers and integer strings, compare `minimum`/`maximum` exactly, and report typed amounts that did not convert as `format` (`params.format: "money"`), `precision` (`params.digits`), `negative` (the field's `pattern` or `minimum` admits no minus) and `tooLarge` (more digits than the `pattern` admits, or past `maximum`). Rules and whole-list filters compare numeric strings with numbers exactly (`"30.00"` equals `30`, while the codes `"007"` and `"7"` stay apart), contract shapes accept these strings, and URL filters keep them as strings. `sign: "always"` writes `+` on credits for ledgers. Introspection infers `{ scale: "minor", exponent: 6, encoding: "string" }` for string fields named `*Micros` or `*_micros` whose `pattern` admits only integers (`^-?\d+$`, `^(0|[1-9][0-9]{0,14})$`); other money is declared in the config, as it does not read `x-money` yet.

`x-translatable`, `x-relation` and `x-money` are **Admigo OpenAPI vendor extensions**, not standard OpenAPI keywords. `x-translatable: true` explicitly enables translations. `x-relation` accepts relation metadata; array declarations produce `list` fields with `belongsTo` relation items. `x-money` is reserved for money metadata; automatic emission is deferred as described above.

Composite keys can be normalized to one reversible string id in resource functions. Automatic composite-key inference and member paths requiring multiple key parameters remain open adapter work; use a custom adapter for those member paths.

## Adapter contract kit

`assertAdapterContract(harness)` from `@admigo/core/testing` runs without a test-framework dependency and rejects a nonconforming adapter. Its default `mode: "readOnly"` runs reads only. Provide `adapter`, `resource`, ordered known `records`, a `missingId`, and `queries` with expected records/totals. Search, supported field/operator pairs and sortable fields need query evidence. A `filterIn` get-many strategy also needs an id-field `in` query and a `getMany` fixture containing more than 100 unique ids to exercise chunking.

Use `mode: "fixture"` only against an isolated, resettable backend: it enables create, update, delete, bulk and validate-only checks. Provide `writes` samples and `observeState` for independent persistence checks. Select-all capability requires `bulk: { query, except, ids }` evidence with a nonmatching, nonexcluded control record. The update sample must preserve that query’s membership so the subsequent delete checks the same selection. Fixture updates require a `failures.validation` setup with the expected 422 field errors; bulk updates require a `failures.bulk` setup with successful, failed and unconfirmed ids. The kit verifies result partitions, delivery classification, successful changes and untouched records.

Optional `wire: { records, decode, encode }` evidence checks `encode(decode(raw))` against each original wire record. Optional `failures.unauthorized` and `failures.abort` setups exercise single-flight recovery and cancellation before and after transport. These scenario checks run only when supplied, and failure setup callbacks run only in fixture mode. The kit checks record values against field kinds as well as expected fixture values.

The repository exercises the kit through HTTP fixtures for Lumen, irregular query conventions, and structured documents with sideloaded records, a cents codec, Link pagination, composite string ids and nested read-only values. Adapter-owned fixture setup stays outside the runtime adapter.

## License

MIT
