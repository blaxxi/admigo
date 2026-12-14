# Views and page shape

A page takes the shape of its data and the work people do with it, not one
template. Every list opens as a table unless the interaction is clearly
different. Set the default per resource with `display.views` and the record page
shape with `display.records` on `AdmigoApp`.

```tsx
<AdmigoApp
  admin={admin}
  display={{
    views: { tasks: "board", projects: "timeline" },
    records: { customers: "profile" },
  }}
/>
```

Views: `table`, `board`, `gallery`, `calendar`, `timeline`, `map`, `feed`,
`directory`, `lookup`, `chart`, `settings`. Record shapes: `standard`,
`document`, `profile`, `ticket`, `asset`.

Add or replace sections of a generated record page with `display.sections`
instead of rebuilding the page. `add` places a section after a field's section
(`after`), before it (`before: "output"` puts a "Question" slot above the
generated "Answer") or at the end of the main column; `replace` draws a field's section
yourself. Both get the record, its id and the resource:

```tsx
display={{
  sections: {
    products: { replace: { specs: ({ value }) => <SpecsOutline specs={value} /> } },
    sources: {
      add: [{ id: "probe", title: "Search probe", render: ({ id }) => <SearchProbe source={id} /> }],
    },
  },
}}
```

`column: "side"` on an `add` section puts it in the side column next to the
record's details. A record page (and `RecordLayout`) drops an empty side column
by itself, so the main column spans the page once header, facts and slots take
every field: never add a placeholder section or custom CSS to fill or hide it. Leave out an `add` section's `title` when the block you render
has its own heading (`RecordList`, `OperationSection`), so the heading is not
repeated. A section that only some records need gets `visibleWhen: Rule`
(never a render function that returns `null` after its heading), a heading
from the record with `title: ({ record }) => string | false`, a `description`
(fixed or `({ record }) => string`, such as "Ready for review · 2 open warnings"),
an `icon`, `tone: "attention"` for blockers and `actions` beside the heading
(a keyboard hint with `Kbd`, a button; bad: a hint drawn inside the body). A `replace` renderer that must
also speak for an empty value is `{ render, whenEmpty: true }`; one that warns
takes `tone` there too, fixed or `({ record, value }) => "danger" | undefined`
(slots take the same function form). A panel of
nested values is an `add` section with `fields: ["feedback_detail.reason", …]`,
never a render function that reads the object by hand; `{ label: "Answers",
fields: ["answers_enabled", "answers_retrieval"] }` in that list shows two
values side by side under one label, and the section's fields leave Details
(bad: the same status twice, in the section and in Details), as do the fields
`records.<resource>.header` shows, and a generated section, side card or
Details row of an object or relation whose paths a slot names (no second
"Buyer feedback" panel, no "Question" chip beside a slot showing
`question.content`). A fields slot takes
`labels: false` to show its values without their labels (a "Question" panel
holding only `question.content`), `collapsed: "Show raw context"` to fold all
its fields behind one toggle, `tone: [{ when, tone: "danger" }]` to warn by a
rule (an unhelpful rating); a slot field with `display.fields.<resource>.<field>.as:
"quote"` (`"feedback_detail.comment"`) reads as an unlabeled quote under the
other values instead of a labeled "Comment" fact. A string `description` is a template over the
record, left out when a value in it is empty (`"Outcome: {answer.outcome|humanize}"`).
A generated text section takes the same template as
`display.fields.<resource>.<field>.description`. Two columns are `column: "side"`
on the slots that belong beside the main ones. Long prose gets
`display.fields.<resource>.<field>.clamp: { chars | lines, more? }` and raw or
rarely read fields `collapsed: "Show raw context"`, never a hand-made toggle.
A translated description (`descriptions` keyed by locale) is a main-column
section in the content locale with its locale chips, so the same `clamp`
applies to it.

A list of objects reads the way people use it with
`display.fields.<resource>.<list>.as`: `"chips"` (taxonomies, with `limit` and
the rest as "+N more" in a tooltip), `"cards"` (editions or accessories with an
image and a linked title, also for a list of images that would otherwise be a
gallery; a cover whose URL fails shows the image placeholder), `"disclosure"` (citations that fold open) or
`"numbered"` (an evidence list numbered like the `[n]` markers), and `"table"`
to keep an items table. `item: { title, secondary, image, quote, meta, marker,
link, links }` are templates over the item (`"{title}"`, or an array joined with
" · " that drops empty parts; a part `{ text, when }` shows only on the
items its rule matches, such as `{ text: "No seat limit", when: { field:
"maxSeats", op: "empty" } }`, and derived item fields
`"plans[].fieldCount": { type: "integer", derive: { count:
"columns" } }` read like the item's own; over a list of strings or
numbers a `where` reads each value as `$value`, so `derive: { count:
"columns", where: { field: "$value", op: "notIn", value: ["id",
"name"] } }` counts only the optional fields for "{fieldCount} optional
fields"); `{label|label}` reads the enum labels of the
item field, set with a `"<list>[].<part>": { enumLabels }` override; `link` makes the title a link and `links: [{
label, href | to }]` adds labeled links such as "Review original source".
`limit` adds Show all; the field's `emptyText` speaks for an empty list, also
in the default items table. A `sections.<resource>.add[].fields` slot that
names such a list (`fields: ["answer.citations"]` with
`display.fields.attempts["answer.citations"].as: "numbered"`) draws it the same
way under the slot title (an empty list without it is left out). In
list cells `item.title` makes one chip per item (a meeting's candidate products as
"Brass", "Oak Nook" +1; bad: the first item's raw values), and `item.image`
(`"{thumbnail_url}"`) puts each item's picture in its chip beside the name
(bad: thumbnails without names), also when the items hold an image field that
would otherwise show as a gallery. The column is sized to the chips side by
side and, in a crowded row, wraps them onto lines with whole names (no `width`
needed; `limit` sets how many show before "+N"). A list of plain values (enum
values, `derive.flags` labels) takes `as: "chips"` for one chip per value in
list cells. Use
`ObjectList` with the same props on a custom page. Bad: a nested table of slugs,
or a hand-made citation list.

Counts of other resources for a record (guides, requests and sales of a product)
are an `add` section with `counts: [{ label, icon?, resource, filters, href?,
to? }]` instead of `render`; each row counts the records matching `filters`
(templates of the record) and links to that filtered list or to `to`. Use
`RelatedCounts` for the same list on a custom page. A count the record already
carries (a nested `price_lists` list) is `{ label, count: "price_lists" | (record)
=> number, to }` instead of `resource`. Bad: full related tables or a
custom section only to show how many there are.

Split a long record page into tabs with `display.records.<resource>.tabs`
instead of building a custom page: `[{ id, label, items?, count? }]`. Items name
field sections, `add` section ids, `reads` operation ids or related lists. The
first tab keeps the bare URL and also shows everything no tab lists; other tabs
write `?tab=<id>`, and such a link opens on that tab at the top (on a record
without tabs, `?tab=<relation>` scrolls to that related list). A tab with one related list counts its records; otherwise
give `count` as a record field path or `(record) => number`, or `count: false`
for a bare label. Preview a list on the overview with `{ relation, limit, more: {
label: "All chats", tab: "chats" } }` (it shows the relation's `columns`, or its
own `columns: [...]`), give an `add` section on the overview the same `more: {
label: "Library", tab: "library" }` to open the tab it summarizes, nest tabs inside a tab with `{ id, label,
tabs: [{ id, label, items }] }`, and page a list inside its tab with
`relations.<name>.pageSize: 10` (`moreLabel` words the full-list link,
`summary: "{liveTokens} of 5 active"` writes a line under its heading from
the parent record, `url: { page: "ledgerPage" }` keeps its page in the
address as `?ledgerPage=2` so reload and Back return to it) instead
of a custom tab section:

```tsx
display={{
  records: {
    users: {
      shape: "profile",
      tabs: [
        { id: "overview", label: "Overview" },
        { id: "billing", label: "Billing", items: ["billing.subscriptions", "billing.purchases"] },
        { id: "groups", label: "Groups", items: ["customer-groups"] },
      ],
    },
  },
}}
```

Compose the record header in the same entry instead of a custom header:
`header: ["slug", "pipeline_state", { field, when }, { field: "created_at",
prefix: "Joined" }, { field: "live_badge", as: "badge", tone: "positive" }]`
for values, status badges and toned tags (text kept verbatim) in the title line (the
record's subtitle; a derived `template` field covers nested values such as
`Revision {revision.number}`), `facts: [...]` for the ordered facts under the title
(dotted paths such as `"attempt.status"` read nested values; a path through a
belongs-to field such as `"source.product"` reads the related record when the
embedded value lacks it, and related records link to their pages; an empty
fact is left out unless its field has an `emptyText`, such as
`"attempt.feedback": { emptyText: "—" }`, which then shows instead),
`numbers: [{ label, relation } | { label, field }]` for the key numbers band,
`title: "{product.name} · {kind|label}"` for the record page heading, peek and
crumb only (list rows keep the title field; bad: a derived title field that
renames every list row), `documentTitle: "Handbook"` for the browser tab and `crumbs: (record) => [{
label: "Handbooks" }, { resource: "sources" }, { label: "Source" }]` for the
breadcrumb trail. `loading: { columns: ["4.5rem", "1.15fr", "1fr"] }` shapes the
loading placeholder like a custom record page's columns and `errorMessages: {
server: { title, description } }` words a failed read (`errorVariant: "alert"`
shows it as an inline red alert at the top instead of the centered state; bad: a hand-built
skeleton or failure box around `RecordLayout`). A custom page that reads several
endpoints lists each failed read inline with `<ErrorState variant="alert"
error={read.error} onRetry={read.refetch} messages={{ default: { title:
"Couldn't load revisions", description: read.error?.message } }} />`.
A resource link with an admin path (`/sources/{id}/revisions`) or a `to: {
resource, id?, tab?, filters? }` target opens in place, such as "Meetings" on a
group: `{ label: "Meetings", to: { resource: "meetings", filters: { group_id:
"{id}" } } }`.

Warn on a record page with `display.records.<resource>.notices`, never a
custom section that checks a flag: `[{ when, title, body?, tone?, action? }]`
shows a callout while the rule holds, with templates of the record and an
optional action button by operation id. Good: `{ when: { field:
"generation_status", op: "eq", value: "failed" }, tone: "error", title:
"Generation failed", action: "guides.generate" }`. Bad: a boolean fact
"Generation failed: Yes" people must notice on their own. Notice and header
item rules read related records too: `{ field: "id", op: "eq", valueField:
"source.published_revision_id" }` loads the source and marks the live revision.

Put a decision's actions in a bar with `display.records.<resource>.actionBar:
{ status }`, never a custom sticky footer: the first three detail actions show
as buttons beside a status template (`"{blocker_count} blockers · revision
{revision}"`), the rest in More. `actions: ["Reject", "Approve for correction
review", "Approve and publish"]` picks the buttons and their order (by
operation id, variant label or `menu` name) and `primary: "Approve and
publish"` the filled one (the last listed by default); unlisted actions go to
More and resource links stay in the header. `{ action: "Approve and publish",
shortLabel: "Publish" }` shortens a button on phones (bad: shorter labels for
every screen size). `{ action: "Suspend", tone: "danger" }` draws a button
that takes something away in the danger tone (bad: a red tone on every
action, or a custom red button beside the header). `menu: [{ label: "Processing", items: ["Reprocess page
{$page.page}", "Recompile"] }, { items: ["Disable source"] }]` orders More in
labeled groups split by separators and `copyItems: false` drops Copy link and
Copy ID (bad: a custom dropdown next to the bar). A record without a bar takes
the same `actions`, `primary`, `menu` and `copyItems` under `headerActions`:
`display.records.clients.headerActions: { actions: ["Resend invite", "Suspend",
"Activate"], copyItems: false }` puts those detail actions in the header in that
order (each keeps its `visibleWhen`), next to the resource links such as an
"Audit log" link, and drops an empty More menu (bad: a custom header with its
own buttons). `feedback: "bar"` reports a failed decision in the bar
under the status, where people look, instead of in a toast. When an outcome belongs
to a part of a custom page ("Recompile of page 2 queued." under the compiled
page), give the action a `successMessage` and pass `RecordLayout feedback={{
target: ref, actions: ["Recompile page {$page.page}…"] }}`; its success and
failure show at `ref` instead of a toast (bad: a toast for an outcome people
read next to the page they acted on). Page state an action needs goes in
`RecordLayout actionInput={{ page }}`; the action's `input` reads `$page.page`
and a variant label `"Reprocess page {$page.page}"` shows the page.
`RecordLayout actions={<ActionButton … />}` puts a custom page's own control
beside the title, before the resource links; `actionsPlacement="after-links"`
puts it after them ("All revisions" then "Get original PDF link"). Bad: a
second header drawn above the record.
The same operation on a second resource's page takes `placements: [{ resource:
"revisions", placement: ["menu"], input: { source: "$record.source.id" },
variants: [{ label: "Disable source", destructive: true, input: { enabled: "0" } }]
}]` beside its own placement (bad: a copy of the action on a custom page).
A variant's `visibleWhen` and `disabledWhen` on a record page read dotted
paths through a relation (`{ field: "source.enabled", op: "eq", value: true }`);
when the embedded object lacks the field, the related record is looked up.
An operation of a nested resource joins the bar by naming the record's
resource and filling its path params from the record and the page:
`"pages.recompile": { resource: "revisions", scope: "member", placement:
["menu"], label: "Recompile page {$page.page}…", input: { source:
"$record.source.id", revision: "$record.id", page: "$page.page" } }`.

Message children render as a conversation by default, never as a table and
never through a custom chat component. A list of objects, or a related list,
whose rows have a role, sender or author and a content, body or text renders as
a thread: the latest messages with Load earlier, multiline text, a time per
message, our side (assistant, agent, bot, system, tool) apart from the people
it answers, and tool and system messages muted. Check that the speakers sit on
the right sides; `"<resource>.<field>"` or `"<resource>.<relation>"` in
`display.threads` tunes it (`align`, `meta` for a per-message cost when the API
has one), and `"<resource>.<relation>": false` keeps a table. On a custom page,
`<Thread rows={rows} fields={fields} />` draws any message array (from
`useEndpoint`, say) the same way:

```tsx
display={{
  threads: {
    "conversations.messages": {
      align: { by: "role", end: "user" },
      badges: [{ when: { field: "general_knowledge", op: "eq", value: true }, label: "General knowledge" }],
      meta: ["attempt.model", "attempt.latency_ms"],
      link: { label: "Review attempt", to: { resource: "attempts", id: "{attempt.id}" } },
    },
    "attempts.history": { align: { by: "role", end: "user" }, pageSize: 10 },
  },
}}
```

`description` writes a line under a related thread's title ("Earlier and later
messages of the same chat"). `align` puts messages whose `by` value is in `end` at the end side in bubbles,
`badges` take `{ when, label }` templates or `{ when, field }` for a formatted
value such as a status (a status badge takes its tone from
`display.statuses["conversations.messages.attempt.status"]`, keyed by the list
field and the path), `meta` paths show formatted under the message by their
field's format (`"messages.attempt.cost_usd": { money: { scale: "decimal",
currency: "USD", fractionDigits: 4 } }`, `"messages.attempt.latency_ms": {
format: "duration", unit: "ms" }`) and a `meta` entry with braces is a template
(`"{attempt.input_tokens} in / {attempt.output_tokens} out"`), `link` adds
one link per message, and `items: "citations"` lists each answer's own
citations in its bubble as `display.fields.conversations["messages.citations"]`
draws them (`as: "numbered"`, `item` templates). Rename speakers with a nested field override
(`"messages.role": { enumLabels }`). Bad: a `sections.replace` that rebuilds the
thread to put questions on the right.

Preview what a form will do with `display.forms.<resource>.preview`: a
`render(values)` function, or `{ resource, filters }` to list the records the
unsaved values match. Do not build a custom form page only to add a preview.
Put context people check while they edit (the evidence of a guide, the source
of a translation) beside the form with `display.forms.<resource>.aside: ({
values, record }) => <SourceEvidence … />`: a sticky column at the side on
wide screens, below the form on phones (bad: a custom edit page only to put a
panel next to the form).

A page form caps short fields (amounts, numbers, dates) only once it is at
least 560px wide; on a phone every field spans the form. Pair short fields
with `display.forms.<resource>.sections` instead of narrowing them (bad: a
custom edit page or CSS override to shrink an amount input on a phone).

## Rules

**Default to the table; make a non-table view earn the default.**
People scan, compare, sort and filter records by many attributes, which a table
does best. A non-table default is right only when the work is different:
scheduling, moving work through a workflow, triaging events, browsing images,
placing things on a map. Good: orders, customers, invoices and members open as a
table. Bad: customers or members opening as a directory of cards because they
have an avatar.

**People and accounts always open as a table.**
A directory is an alternative in the view switcher, never the default for people,
contacts or accounts. Good: `members` opens as a table with a directory available
in the switcher. Bad: `display.views: { members: "directory" }`.

**Match the archetype to the work, not to the presence of a field.**
Good: workflow records with a small status set and an assignee open on a board;
dated plans on a timeline; untitled events in a feed; titled image items in a
gallery; records with coordinates on a map. Bad: a board for an event log, or a
board grouped by a high-cardinality field that produces dozens of truncated
columns. A board needs a workflow status field with few values (about eight or
fewer) on records that can actually move.

**Edit a fixed set of setting rows in place with the settings view.**
When a resource holds a few rows per scope that people tune rather than
browse (one price row per feature per brand, one prize per period), set
`display.views: { prices: "settings" }` and the scope in
`display.scopes: { prices: { field: "brand", default: "north" } }`. Every row
becomes an inline form with its own Save (and Remove when allowed), the scope
values become tabs without "All" (the last pick is remembered), and Add opens a
row prefilled with the current scope. The API creates any missing rows; an empty
scope shows a short note. Two settings resources share one tab strip on a custom
page: hold the scope in state, pass `scopeValue` and `onScopeChange` to the first
`SettingsView` and `scopeValue` with `tabs={false}` to the second. Good: retail prices per brand. Bad: a table whose
rows open one by one in an edit page to change one number each. Rows fill the width
under one header row of column labels; give a short code field (currency)
its values as an enum in the spec so it becomes a select. Bad: free text for
a currency, or a custom grid of inputs to get aligned columns.

**Show the metrics band only where it helps a decision.**
A band earns its place on resources with a status workflow, money or due dates and
at least two meaningful numbers beyond the total. It is noise on lookups, people,
comments, logs and events. Control it per resource with `display.metrics`:
`false` hides the band, `true` forces the default band, and a list of tiles picks
the numbers. A `breakdown` tile on a field without choices (make, country) shows
its twelve biggest values. A `filter` tile on a whole list (`listing.paginated:
false`) counts the loaded rows; `zero: "All funded"` (or `{ text: "All funded", tone: "success" }` for a green
badge, with `when` over the loaded rows as `$rows`, such as `{ field: "$rows",
op: "some", where: { field: "status", op: "eq", value: "ok" } }`, to say it only
when it is true) speaks for a clear count
instead of a bare 0. `display.lists.<resource>.metricsLayout: "line"` starts the
band as one summary line ("Services 11 · All funded") for a short list whose
numbers need no tiles; there a clear filter tile says its `zero` copy or is
left out. Word a line item with `line` (`{ kind: "count", line: { one: "{count}
service", other: "{count} services" } }`) and give a filter tile `tone:
"warning"` or `"error"` to show its count as a badge ("1 low", "1 failing").
`each: "channel"` repeats a filter tile for every value of an enum field, with
`{value}` and `{label}` filled in anywhere in it; `where` counts the loaded rows
a rule holds for, such as an element match over a nested list (`{ field:
"listings", op: "some", where: { all: [{ field: "channel", op: "eq", value:
"{value}" }, { field: "state", op: "eq", value: "live" }] } }`), while
`filters` (`channel` eq `{value}`) stay the list the tile opens; `hint: "{paused}
paused · {listed} listed"` with `counts: { paused: rule, listed: rule }` words
the line under the number. Bad: a custom tile per value, or a separate list
request per value.
Bad: "Services 11 · Low 1 · Failing 1" where people expect a sentence. Good: a band on orders with count, status breakdown and revenue. Bad: a
lone "1,299 comments, 824 new" band with a sparkline on a comments list.

**Compose a dashboard from rows and widgets, not a box of cards.**
Use `Dashboard`, `DashboardRow` and the widgets (`Metric`, `Breakdown`, `Funnel`,
`Leaderboard`, `Workload`, `RecordList`, `Queues`). Tiles sit on the surface and
sections split by full-bleed hairlines; no outer box and no inner cell borders.
A sentence about what the page counts goes in `Dashboard description`, not in a
row title.
Good: a sales row of three metrics above a hairline, then a leaderboard beside a
record list. Bad: every widget wrapped in its own bordered card inside another
bordered panel, or a centered max-width dashboard with wide empty side margins.

**Let each page differ in structure.**
The shell is shared, but a list, a record, a feed and a dashboard should not look
like the same template. Good: a feed with a reading pane, a timeline with a
schedule, a table with a metrics band. Bad: every resource rendered as the same
table page with the same header.

**Give the home page real numbers, or keep the default dashboard.**
An empty or placeholder home tells people nothing and hides the default
dashboard Admigo derives from your resources. Replace it only with widgets bound
to real resources and metrics. Good: `home` built from `Metric`, `Breakdown` and
`RecordList` over orders and customers. Bad: a custom home with a welcome
sentence and no data, or widgets that show zero because their metric names a
field that does not exist.

## Verify

Run `admigo check ui`; it flags boxed dashboards, cards with empty voids, rows of
cards with uneven heights, tables that do not fill their panel, and pages that
scroll sideways. Whether a view or a metrics band fits the work is a judgment the
checks cannot make; apply the rules above.

Record peek content: `display.records.<resource>.peek` is a component that replaces the peek body
(`{ resource, id, record, position, total, previous, next }`), composed from public blocks such as
`Facts`, `CopyButton`, `Status` and `Button`; bind extra keys with `useShortcut` ("ArrowRight" →
`next`). Good: a picture viewer for a gallery's cards. Bad: a custom page with its own list only to
show a bespoke preview.
