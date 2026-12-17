# Lists, boards and actions

Everything here is config: resource and operation overrides in `admin.config.ts`
and `display` on `AdmigoApp`. Reach for these before writing a custom page.

## Lists

**Named orders.** A list whose sort param is an enum of orders rather than field
names (`sort=demand|recent`) takes `listing: { sort: { param: "sort" },
sortOptions: [{ value: "demand", label: "Most requested", default: true },
{ value: "recent", label: "Most recent" }] }`; the Sort menu lists those labels
and no direction. Bad: a custom select that sets the param by hand.

**A whole list filters in the browser.** When an endpoint returns every row
(`listing: { paginated: false }`), search, filters, sort and view counts work on
the loaded rows. Good: a 40-row proxy list with status filters and tab counts.
Bad: a custom page that re-implements filtering for it. Put the rows that need
attention first with `listing.rank: [{ when: { field: "status", op: "eq", value:
"error" }, rank: 0 }, { when: { field: "low", op: "eq", value: true }, rank: 1 }]`:
the first rule a row meets ranks it, unmatched rows come last in read order. A list that caps its page
size (`per_page` with `maximum: 100`) imports `listing.maxPageSize`; set it by hand
when the spec leaves it out, and option lists and charts page within it.

**Page the way the API pages.** Each list imports its own paging params:
`page` + `pageSize` (or `perPage`, `page_size`, `limit`) becomes `listing.page:
{ kind: "offset", pageParam: "page", perPageParam: "pageSize" }`, and `cursor` (or
`after`) + `limit` with a `nextCursor` response field becomes `listing.page: {
kind: "cursor", afterParam: "cursor", firstParam: "limit" }` with `listing.nextCursor:
"nextCursor"`; the list loads more rows by that cursor, and a related list of it
turns pages (Previous/Next) by it.
Set them by hand when the spec names them differently. An override's `listing`
keys merge over the imported ones, so set only the keys you change; `unset:
["total"]` drops an imported key the API does not send. Bad: a
`pageSize` filter field, a cursor list that shows only its first page, or copying
the whole imported `listing` into the override.

**Map the sort the API has.** `sort_by` + `sort_direction` pairs import as
`listing.sort`; a field may name its backend key (`sortKey`) and a single
direction (`sortDirection: "desc"`), so the menus never offer a sort the API
ignores.

**Column headers are labels, not icons.** A header shows its label alone; an
arrow appears for the active sort, and on hover or keyboard focus where the
column sorts. The header itself is the button that opens Sort and Hide, so
both stay one Tab away. A field icon (a kind's `icon`) belongs in the filter
menu, never before a header label. Good: "Customer" with a down arrow while
sorted. Bad: a custom header cell with an icon before every label, which
fails `table.header-icon` in `admigo check ui`.

**Filter by what the API offers.** A filterable field with an `options` source
filters by those choices: `options: { kind: "operation", operationId:
"price-lists.index", path: "data", valueField: "id", labelField: "title",
dependsOn: { field: "product_id", param: "product" } }` lists the price lists of the product
in the active `product_id` filter, and changing or removing that filter drops the
dependent one. A list of them scopes by several filters at once (a campaign of
the chosen product in the chosen group: `dependsOn: [{ field: "product", param:
"product" }, { field: "group", param: "group" }]`); changing any of them drops it.
`optional: true` on an entry sends it only once that filter has a value and
loads the options without it (all campaigns of the group until a product is
picked); entries without it wait. `path` walks nested lists with `[]` (`data[].product_versions[]`),
each value listed once. Bad: a filter that offers every price list of every product.

**Give filters the shape people think in.** `filterPresets` adds named groups to
a choice filter (Open = pending + paid); a nullable field with `isNull` gets a
Not set choice; `filterPath: "tasks[].done_at"` filters a whole list by a nested
list. Choice menus show counts on their own. Date fields with `gte` and `lt`
get "is within" Today, Last 7/30/90 days … This year or a custom range
(`filterPeriods` on the field keeps a subset, such as `["today", "7d", "month"]`), cut at business-zone
midnight (`format.timeZone`) and kept by name in the link
(`?f.created_at.within=week`); never hand-build date range presets.
A chip's menu follows the field's `filterOps`: Negate appears only with the
inverse op (`neq` for `eq`, `notIn` for `in`) and Duplicate only with more than
one op, so a backend param that takes one positive value offers neither. Bad: a
custom filter bar to hide them.

An API that takes choice filters as a list of objects
(`filters[]={field, values, exclude}`) gets `listing.filterList: { param:
"filters", field: "field", values: "values", exclude: "exclude", fields:
["status", "locale"] }`; those fields then offer "is any of" and "is none of"
(`notIn`). A filter people always reach for stays in the bar while empty with
`display.fields.<resource>.<field>.pinnedFilter: true`, and Clear keeps it.
Bad: a `listParams` hook that builds the objects by hand. A date range that
people set one end at a time ("Sold from", "Sold through") gets
`display.fields.sales.sold_on.filterBounds: { gte: "Sold from", lte:
"Sold through" }`: two filters with an order check instead of "is within"
(also for reversed bounds in a link, which show the message, not a load error).

**Link lists, don't rebuild them.** `/orders?status=pending` and
`/orders?view=pending` open filtered lists, and so does the backend name of a
filter (`/conversations?product=lamp` for a field whose `filterParams.eq` is
`product`); related lists link to the filtered list. An object field the backend
filters by its key (a product filtered by slug) becomes `type: "relation"` with
`relation: { resource: "products", kind: "belongsTo", embedding: "object" }`, so
its filter picks products and `?product=lamp` reads as that product. Hide a related list with `relations.<name>.hidden: true` and pick its columns with
`relations.<name>.columns: ["created_at", "status", "amount"]` (every column
named there shows, even empty ones, and the list scrolls sideways when they do
not fit); give it a filter
bar of the child's filters with `relations.<name>.filters: true` (a group's
sales by product, then by campaign of that product through `options.dependsOn`; a
picker may depend on the record's own key too, so a group's campaign filter
lists that group's campaigns with `dependsOn: { field: "group", param: "group"
}`; a page param named like a child filter, `?tab=sales&campaign=7`, starts the
list filtered, and a link writes it with `to: { resource: "customer-groups", id:
"{group.id}", tab: "sales", filters: { campaign: "{campaign_id}" } }`) and a
search box with `relations.<name>.search: true` (the child list's own search
param, for a searchable child; a whole child list, `listing.paginated: false`,
is searched in the browser over the rows it loaded; bad: a custom section only
to search members); `relations.<name>.inline: true` edits the child's cells in
place, as the main list does, and saves each change through the child's update
route, also one outside the child's own paths (`writes: { update: { operation:
"products.link", partial: true } }` on the child posts to
`/products/{product}`), then reloads the list; an empty related
list is left out unless `relations.<name>.showEmpty: true`, which keeps it with
the child resource's `empty` copy or its own `relations.<name>.empty: { title,
description }` (these settings also reach a list inferred from another
resource's belongs-to field, named `<resource>_<field>`) (a member read in `display.sections` takes
`showEmpty` and its own `empty: { title, description }`); a list the record
page infers from another resource's belongs-to field is named after that resource
(`partners: { relations: { blocks: { hidden: true } } }`). Lists a record page
borrows from the record it points at (a guide page showing its product's attempts)
hide under the page's own resource:
`guides: { relations: { attempts: { hidden: true } } }`. Only a bare record
borrows (no lists of its own, up to two of the parent's): a record that hides
one of its own lists (`sources: { relations: { revisions: { hidden: true } } }`),
adds `display.sections.<resource>.add` or `reads`, or opens on a custom page
passing `RecordLayout` a `header` borrows none (bad: hiding each borrowed
list in turn after moving the record's own lists into custom sections). The "Nested …" list a
record page infers from a field that points at its own resource hides the same
way, under the resource's own name: `attempts: { relations: { attempts: {
hidden: true } } }`. A related list asks
for the parent value its key holds: a belongs-to field with `relation.key: "id"`
on a parent whose `idField` is `slug` filters by the parent's `id`, and so does a
nested route whose path parameter is keyed by `id`; a list whose API declares no
filter on the key shows no inferred list. A related list whose child resource lives
under the parent's path (`/groups/{group}/campaigns`) always reads through the
relation's `operationId` with the parent's id in the path, leaving out a sort or
filter the route does not declare. Rows of a nested related list run
two-id operations (`/groups/{group}/campaigns/{campaign}`) with the parent id from
the route and the row's own id, a child without a record page offers its update
operation as Edit in a prefilled dialog, and its nested lists
(`/groups/{group}/campaigns/{campaign}/people`) open from the row menu as a table,
with the row's param read from the record it embeds (`{product}` from
`product_summary.slug`) or from `relations.<name>.param: "product_summary.slug"`.
`display.fields.<child>.<field>.opens: "<relation>"` opens that nested list from
the field's cell ("3 members", an outline button), its dialog showing the
columns `relations.<name>.columns` names, and `display.fields.<child>.<name>.actions`
shows row actions as buttons there too (Revoke in a grants read). If
a child operation was attached to the parent, move it with `resource:
"<child resource>"`. `display.remember` keeps each list's last filters with a Reset.

**Add a section above a generated list, don't rebuild the page.**
`display.lists.<resource>.before` puts your node (or a function of `{ resource,
query, setQuery }`) above the list's table, under its filters and banner. Good:
the pending candidate queue above the discovery run history, which keeps its
filters, sort and pages. Bad: a custom page that redraws the run table. On a
custom page, `<TableView resource query? onOpen? empty? />` is the same table
with sorting and server pages; never page or sort a resource with `DataTable`.

**Page with links when people share list pages.** `display.lists.clients:
{ pager: "links" }` writes Previous and Next as links beside "21–40 of 45", and
`resources.clients.url: { page: "page" }` keeps the old admin's `?page=2`
addresses working (page 1 has no param). Bad: a custom footer.

**Let logs load more instead of paging.** A cursor-paged log (requests,
events) on a record tab takes `display.lists.requests: { paging: "more", end:
"End of the log" }`: Load more appends, the end is said, a failed page keeps
the rows with Try again. An action that adds a child (issue a key, adjust a
balance) is placed `["list"]` on the child resource; the related list on the
parent's tab shows it and runs it with the parent's id. Bad: a custom tab
rebuilt only to get a button or a Load more.

**Open a free-form payload under its row with `rowDetails`.** An audit or
event list whose entries carry a JSON payload takes
`display.lists.audit: { rowDetails: { fields: ["payload", "ip"] } }`: rows
with something to show get a Details chevron that opens the payload as
`a.b` / `a[0].x` rows plus the sibling fields. Bad: a JSON column people
have to read in a table cell.

**Tone rows by a rule with `display.lists.<resource>.rowTones`.** `[{ when:
{ field: "balance", op: "lt", value: 0 }, tone: "danger" }]` colors negative
balances in the generated list (`accent`, `highlight`, `positive`, `warning`,
`danger`, `muted`; the first match wins). `accent` draws a bar at the row's
start, for the one live or current row (the published revision); `muted` dims
every cell, dates and sublines included (revoked keys); `fill: true`
tints the row background instead of the text. Bad: a custom page that redraws the list only to
color a few rows.

**Open rows of a list-only resource where they live.** `display.lists.<resource>.open:
{ to: { resource: "users", id: "{user.id}", tab: "billing" } }` (any field
`link` target) opens a row there instead of its peek. Bad: a custom list page
only to change where rows open.

**Flag the views that need work.** A saved view with `attention: true` shows its
count in a warning tone while it is above zero, and a plain count at zero; give
it `empty: { title, description }` for when the queue is clear. Good:
`{ id: "review", name: "Needs review", attention: true, query, empty: { title:
"All reviewed" } }`. Bad: the same plain count on every tab, or a custom tab bar.

**Name the columns a view must show.** A saved view's `columns` are kept at
desktop widths (a viewport of 1280px or more), and the table scrolls sideways
before it drops one; narrower tables still hide the least important columns
first and list them in Display. A named column stays even when every row is
empty or zero (a `videos_count` of 0). Without `columns`, the table picks and
hides columns on its own at every width, mostly empty ones included.

**Ranked and grouped rows.** `display.cutoff` numbers counted rows and draws a
line after the Nth; `display.rows` opens a row into its nested list in tables, in
related lists on record pages and in relation pickers (with the list's own item
fields as columns unless `resource` names a resource), where only the nested items can be picked.

**Refresh while work runs.** `refresh: { every: 30, while: rule }` reloads lists
and records while a row is still processing; the toolbar shows Refresh and the
update time. `every` goes down to 1 second, and `otherwise: 60` keeps a slower
cadence when no row matches the rule (3 s while a render runs, a minute when
idle). Bad: a 1 s cadence without `while`.

**Reorder through the API.** `reorder: { strategy, operation }` with `move`,
`positions` or `tree-rebuild` adds a drag handle to each row and Move up and Move
down to the row menu. Rows drop among their siblings; the keyboard picks a row up
with Space and moves it with the arrows, and screen readers hear each position.
Nested `children` trees import as parent rows.

## Boards

`lifecycle.allowedFrom: "available_moves[]"` takes the moves each record allows;
the board greys out other columns and the record page offers only those steps;
`lifecycle.confirm` asks first. `display.board.<res>.columns` adds a column
summary (`{ label, when }`), a multi-key `sort` and `fold` for old cards.

## Actions

A GET that answers with a file (CSV, PDF: a non-JSON success response) is a
download: on a list it sends the list's current `eq` filters as its same-named
query params and saves the file under the server's `Content-Disposition` name.
Good: a server CSV export of every filtered row. Bad: a custom page with a link.
It is the list's only Export: Admigo has no client-side export, so a list
without such an operation shows none. Add the endpoint to the API when people
need a file.

Operation overrides shape each action without code:
`input` (`$record.x`, `$form.x`, `$me.id`, `$page.x` from `RecordLayout
actionInput`) fills inputs unseen (a list such as
`["$record.draft.version", "$record.published.version", "0"]` sends its first
present value), same-named record
values prefill the form (a value that is not one of an enum's choices, or is
empty, leaves the field's `default`), `params` asks for a second id with a picker, `confirm`
texts are templates (`{amount}`, `{$preview.fee}` with `confirm.preview`),
`confirm.submit` names the dialog button ("Map and release") and
`confirm.pending` the button while it runs ("Queuing import…"); the same
`confirm` copy titles and describes an input form dialog (also for an
`ActionButton` of an unplaced operation), `confirm.facts: [{ label, value:
"{name}" }]` sums up the record inside the dialog (`{locale|upper}` and other filters work; `factsLayout: "stacked"` puts labels above values; `aside: "{locale|upper}"` puts a short value at the end of a fact), a field's `helpLink: {
label, href: "https://example.test/search?q={name}" }` links help for an
input (`{helpLink}` in its `description` places the link inside the sentence), `form.order` orders its fields,
`form.sections: [{ title: "Pagination", fields: [["perPage", "maxPage"]] }]` groups
them under headings with paired fields side by side (the `display.forms.<resource>.sections`
shape, which takes the same inner arrays; leave out `title` to only pair fields,
add `description` for a line under the heading, and a one-field section titled
like its field shows the title once), `form.width: "sm" | "md" | "lg"`
sizes its dialog (448, 576 or 672px; left out, paired fields open `"lg"`,
sections without pairs `"md"`, others `"sm"`; fields always span the dialog),
`result` shows the answer with Copy (and Open when it is a web URL; for a job,
the final poll answer once it finishes), `redirect` sends the browser to an OAuth
start, `errors: { "409": "Already reviewed, refresh the list" }` explains a
status (`"409:already_queued"` one server code of it; `{ message, reload: true,
reloadLabel: "Load current revision" }` offers a reload and keeps the input;
`{ message, field: "email" }` shows the message under that field instead, also
on resource create and edit forms, which read the `errors` and the
`operations.<id>.fields` form behavior (`transform`, `messages`, rules), field
`label` and `description` ("Country (optional)") and `form.errorSummary` of
their bound create or update operation;
`"{$label} search not started: {$message}"` names the variant that ran and the
server's reason) inside the open dialog, in the toast or beside an inline `ActionButton`,
`acknowledge: "I checked the citations"` asks for consent before submitting,
a validation answer with only a `message` shows that message in the
form, `disabledWhen` shows the action disabled (not hidden) with
`disabledReason` as the explanation, `form.submitWhen: "valid" | "changed"`
keeps the dialog's submit disabled until the form is complete or changed
(`{ when: <rule> }`: until that rule holds over the form values)
(`form.dirtyHint: "Unsaved changes"` words the hint once it changed), and
`variants` offers one operation as several actions with fixed inputs and their
own `visibleWhen`, `disabledWhen`, `disabledReason` and `destructive` (Make
sample: north / Unsample: north on one toggle endpoint). An operation on a
field's own URL (`PATCH /sources/{source}/enabled`) edits that field and is not
an action until its override sets `placement` or `variants` ("Disable source" /
"Enable source" with `visibleWhen` on `enabled`). The same holds for create and
update operations: `"channels.update": { variants: [{ label: "Turn on", input:
{ enabled: true }, visibleWhen: { field: "enabled", op: "eq", value: false } },
…] }` sends only `enabled`, and `"imports.store": { resource: "suppliers",
scope: "member", input: { supplier: "$record.slug" }, placement: ["detail"] }` runs
another resource's create from a supplier page. `menu: "Import catalog now"`
groups the variants (one per catalog format) behind one button instead of
eight, `menuHeading: "Document language"` heads them and a variant's `hint:
"DE"` shows its code beside the name (bad: "German (DE)" in the label), and `successLink: { label: "Open imports", href:
"/imports?supplier={$record.slug}" }` adds a link to the success notice;
`successMessage: false` (on the operation or a variant) leaves the notice out
when the closing dialog says enough (bad: `successMessage: ""`, an empty toast).
Key `display.lists`, `records`, `sections`, `forms` and `fields` by the
child resource's name (`"accounts-tokens"`), never by the relation name
(`tokens`): a relation name does nothing. In development the browser console
shows an `[admigo] display.lists.tokens: no resource 'tokens'; …` warning naming
the right resource, and `validateConfig(config, { settings: { "display.lists":
display.lists } })` reports it as `settings.unknownResource`.
An operation whose answer must be read (a new API key, a share link) takes
`result: { path: "data.key", once: true, title: "Key issued", description:
"{$answer.data.name}", warning: { title: "Copy it now. It won’t be shown
again.", body: "If it’s lost, revoke the key and issue a new one." } }`: every
way the operation runs (row, header and More menu, `ActionButton`,
`OperationForm`, `useAction`) shows the value with Copy instead of a toast,
and `once` keeps the dialog open on Escape or an outside click until Done or
the close button (bad: a custom dialog around `useEndpoint` to show the key).
Action copy (`confirm` title, body, submit and pending, `successMessage`,
`successLink`, `result` copy, delete and lifecycle confirmations) prints a
placeholder as stored: `{plan}` reads "pro". Add `|label` for the enum
label or the related record's name: `"Remove {plan|label} from
{account|label}?"` reads "Remove Pro from Acme Ltd?" (bad: a
hard-coded label map in a custom dialog). `|money` formats an amount by the
resource field of that name, exactly (`"Credit is now
{$answer.creditMicros|money}"`); an action placed on a related list looks
the name up on its own resource first, then on the record that holds the list,
so a ledger entry's answer prints the account's `creditMicros` as money, and
`{$parent.creditMicros|money}` reads the parent's field only. The rest of the
template language works there too: `"Refund{? for {$form.reason}}"`,
`{ends_at|date}`, `{nick ?? $me.name}`. A missing value leaves a blank.
A balance change must never apply twice: give the operation a `review` (texts
and exact `values` sums over the fresh record and `$form`, `checks` that send
the admin back, `notices` such as a debt warning), an `idempotencyKey: {
field, prefix }` drawn once per dialog, a `conflict: { lookup, query, where,
match }` that settles a 409 by reading the ledger, and `lockAfterAmbiguous`
fields locked after a lost answer (bad: a custom dialog with its own retry
logic). A refund typed positive and sent negative is a variant with `fields: {
deltaMicros: { transform: "negate", constraints: { minimum: 0 } } }`.
A limit from a nested list is a derived count plus a rule: `liveTokens: {
type: "integer", derive: { count: "tokens", where: { field: "revokedAt", op:
"empty" } } }`, `disabledWhen: { field: "liveTokens", op: "gte", value: 5 }`
with a `disabledReason`, and `surfaces: { record: { summary: "{liveTokens} of
5 active" } }` on the list field for the line under its section heading.
When the tokens are a related list instead (their own resource), place the
child's actions on it with `placement: ["list"]` and read the parent record as
`$parent`: `disabledWhen: { field: "$parent.liveTokens", op: "gte", value: 5
}`, `disabledReason: "{$parent.company} already has 5 active tokens"`, review
values `{ sum: ["$parent.creditMicros", "$form.deltaMicros"] }` (the parent
is read fresh before the review, and the amounts keep aligned decimals) and
`{$parent.company}` in its copy; `relations.tokens.summary: "{liveTokens} of 5
active"` writes the line under that list's heading; a change to the child's
rows reloads the parent record, so the line and a header balance follow
without `refetchAfter`. `admigo validate` checks
each `$parent.<field>` against the fields of the resource whose relation lists
the child, so a typo there is a `rule.unknownField` issue. Bad: a custom tab
that fetches the account to disable its button.
A success link can open another record's item editor:
`successLink: { label: "Open plan settings", href:
"/accounts/{$answer.accountId}?tab=plans&action=setPlan&item={$answer.plan}" }`.
Field cell actions keep the order of `display.fields.<r>.<f>.actions`.
`placement: ["menu"]` keeps a rare or risky action ("Disable source…",
destructive) in the record's More menu instead of the header button the only
detail action would become.
A button next to a value goes in that field's cell:
`display.fields.channels.enabled.actions: ["channels.update"]` with the Turn on
/ Turn off variants above shows the one the row allows beside On or Off, and
the row menu stops listing it; a variant's `visibleWhen` shows a button only
on the rows whose state offers it. In a narrow column the button moves under
the value ("$118.40" over "Record top-up") rather than cutting it. A name
that is not a field (`display.fields.requests.decision.actions: ["requests.approve"]`) gives the
buttons a trailing column of their own, "Decision"; it also follows a saved
view's `columns`, which list fields only, so leave it out of them. `header:
false` keeps that column's header for screen readers only and `icon:
"approval"` draws a check before each button label. `links: [{ label, to |
href, when }]` on such a column (or beside `actions`) writes text links that
stay on every row, so `display.fields.attempts.open: { header: false, links:
[{ label: "Chat", to: { resource: "conversations", id: "{conversation_id}" } },
{ label: "Review", to: { resource: "attempts", id: "{id}" } }] }` gives the
trailing "Chat Review" column; a link whose `when` fails or whose href is not
http(s), mailto or tel is left out. The column always fits: a long code
cell ("google/gemini-2.5-flash-preview") is cut to its usual width, with
the full value in its tooltip, before the table runs past the panel. Bad: a
second "Enabled" column for the toggle, or row links that show only on hover
when people scan for them.
`refetchAfter: [0,
3000]` reads the affected lists and records again 3 s after the action, for a
backend that settles a balance or a status a moment later. Bad: a custom page
that sets its own timer to reload after an action. Resources take `confirmDelete` copy
(`label` names the delete item and button, such as "Unblock"; `title`, `body`, `submit`),
`operations.duplicate: false`, `bulk.selectableWhen` (rows show checkboxes only
when the resource has a bulk action: one placed in `bulk`, bulk delete or a
move into a tree) and `itemOperations` on a
list field to edit embedded items on the record page and inside board cards
(the importer already wires `POST /parents/{id}/notes` as create and `DELETE
/parents/{id}/notes/{note}` as delete keyed by the item `id`; read
`admin.generated.ts` before writing them by hand; a gallery and a list of
linked records such as `tags` keep their own upload, remove and attach
controls whether or not they carry `itemOperations`)
(`catalog: { key: "plan" }` lists every enum value of the item key as a row,
Off when the record lacks it, with Enable and Edit running the keyed upsert and
Disable the keyed delete after a confirm, 404 counting as Already off;
`enumDescriptions` on `"plans[].plan"` writes a line under each name and
`display.fields.<resource>.plans.columns` picks the item columns;
`itemOperations.titles: { create: "Enable {name}", update: "Edit {name}" }` and
`itemOperations.description: "{?{description} }Changes take effect on the next
request."` word the editor, `{name}` being the key's label and `{description}`
its enumDescriptions line; an open editor sits in the URL as
`?action=<operation>&item=<key>` with the history entry replaced, so a link
from another page opens the same "Enable Basic" or "Edit Plus" dialog;
`"usages[]": { label: "Assignment" }` names its Add button and dialog "Add
assignment"; without an item label they read "Add item". Bad: a section
title as the item noun, "Add to Service assignments & activity");
an action's `items: "top_ups"` lists that field of the row under its form dialog
with the item Delete, for a list-only resource with no record page
(`itemOperations.confirmDelete: false` deletes an item without asking;
`itemOperations: { create: "stores.channels.attach", delete:
"stores.channels.detach", key: "channel", toggle: true }` lists every value of the item key's enum with a
switch that attaches or detaches it, on the record page and under a row opened
by `display.rows.stores: { children: "channels" }`, while a create path ending in
the key without `toggle` makes Add a menu of the missing values. Bad: a custom
cell with its own switches and fetch calls; and
`"top_ups[].amount": { type: "money" }` formats an item field;
`display.fields.balances.top_ups.item: { title: "{amount}", secondary:
["{kind|label}", "{credited_on}"] }` shows each entry as the amount over "Top-up
· Nov 14, 2026"). Rules read nested paths (`emails[].kind`, `subscriptions.0.expires_at` for the latest item) and compare dates with the clock
(`value: "now-120m"`, `"now+24h"`, `"now+1d"`).

## Navigation and pages

`display.badges` reads nav counts from one operation (see Custom pages in
blocks.md); `display.tabs` shows a queue resource with its own endpoint as a tab
with its count; a page with a `label` (and `icon`, `roles`) joins the navigation; `useShortcut` binds keys on a custom page (inside a `Dialog` too, arrow keys included)
and lists them in the shortcuts sheet; `RefreshButton` refreshes any resource.
