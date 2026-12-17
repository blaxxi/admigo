# Building blocks and customization layers

Every screen is made of components exported from `@admigo/ui`. They read data,
permissions, labels and mutations from the surrounding `AdmigoApp`, so they keep
the loading, empty and error states, keyboard support and accessibility of the
built-in pages. `admigo components` (or `admigo components --json`) lists each
block with an import and a usage snippet; the MCP tool `list_components` returns
the same list.

Compose the shell in `src/app/layout.tsx` and pass it as `layout`. Add your own
pages with `pages` and replace the dashboard with `home`; `home={{ component,
label: "Inbox", icon }}` renames the home row everywhere (sidebar, rail, crumbs,
⌘K) and `brand.caption` adds a short line such as "Admin" under the brand name (with a
caption the centered and picker sign-in screens show the logo, name and caption
instead of the logo alone, and `SignInScreen lockup="inline"` puts name and
caption on one line, "Northwind / Admin"; no custom `header` for that). When the
admin's start is a list rather than the dashboard, `brand.href: "/clients"`
aims the brand link and crumb there and `notFound={{ action: { label: "Open
clients", href: "/clients" } }}` the not-found button (bad: a custom
not-found route or a wrapped brand component). Keep old
addresses working with `redirects={{ "/login": "/sign-in" }}` instead of a
custom page that navigates away. Match the backend's length limits on the
sign-in form with `createAuth({ kind: "session", …, maxLength: { identifier:
255 } })`, not a custom sign-in page; the button reads "Signing in…" while the
request runs.
"Keep me signed in" on Basic, API key or token sign-in is
`createAuth({ kind: "basic", …, remember: { days: 30 } })`, not a custom checkbox: the
sign-in form draws it and keeps the ticked sign-in encrypted for those days.

```tsx
import { Header, IconRail, Main, SectionPanel, Shell } from "@admigo/ui";
import type { AdmigoLayoutProps } from "@admigo/ui";

export function Layout({ children }: AdmigoLayoutProps) {
  return (
    <Shell>
      <IconRail />
      <SectionPanel />
      <Main>
        <Header />
        {children}
      </Main>
    </Shell>
  );
}
```

## The layers, in order

Each layer is optional; take only the one you need, and stop at the first that
solves the task.

1. **Defaults.** A block with just a `resource` derives its fields, numbers and
   states from metadata. Good: `<MetricsBand resource="orders" />`.
2. **Options.** Pick the metric, field, filters, period, polarity, format,
   actions and empty state. Good: `<Metric resource="orders" metric="sum:total"
polarity="down-good" />`. Bad: rebuilding a metric widget to change its number.
3. **Slots.** Replace a part through the block's slots and render props, with
   access to the record, field and context. `Metric`, `Breakdown`, `Funnel`,
   `Leaderboard`, `Workload` and `RecordList` take `className`, `actions` and
   `empty`; `MetricsBand` takes a `{ kind: "custom", label, render }` tile in
   `metrics`; `GalleryView` and `DirectoryView` take `renderCard` (built-in galleries
   take it as `display.cards.<resource>`), `FeedView`
   takes `renderItem`, every view takes `query`, `onOpen` and `empty`, and
   `Chart` takes `tooltip`, `legend` and `axis`.
   Good: a `custom` tile that renders your own markup inside the band. Bad:
   copying the whole band to add one tile. A clickable number in custom
   markup is named by what it counts (`aria-label="Pending 22"`, the hint as
   its description); a button a screen reader announces as just "22" fails
   `name.bare-number` in `admigo check ui`.
4. **Field kinds.** A new kind of value (a rating, a priority, a SKU with a
   barcode) is registered once with `defineKind` and passed as
   `<AdmigoApp kinds={[...]} />`; it then renders in every table, card, fact,
   form, filter and ⌘K subtitle. See the field kinds rule in
   [Fields and cells](fields.md). Good: one `rating` kind used by products and
   reviews. Bad: a `renderCard` slot, a custom column and a custom form field
   that each draw the same stars.
5. **Compound parts.** Compose the exported parts (`Shell`, `Sidebar`, `IconRail`,
   `SectionPanel`, `TopBar`, `Header`, `Navigation`, `AccountMenu`, the views and
   the widgets) into your own layout and pages. Shell parts take slots: `header`,
   `children` and `footer` on `IconRail` and `Sidebar`, `start` and `end` on
   `TopBar`, `items` on `AccountMenu`, `links` on `Navigation`. A custom user
   card whose session has no email or role sets `data-name-only` and keeps the
   one-line control height, as `AccountMenu` does, so `admigo check ui` accepts
   its single line. Good: a custom
   `home` built from `Dashboard`, `DashboardRow` and widgets. Bad: a private
   re-implementation of a view that already ships.
6. **Headless hooks.** For fully custom markup on the same data, permissions and
   mutations, use `useAggregate`, `useMetric`, `useResourceView`, `useNavigation`,
   `useShell`, `useTheme`, `useWorkspace` and `useCurrentUser`. Good: a bespoke
   summary built from `useAggregate`, whose day, week and month buckets follow
   `format.timeZone`. Bad: fetching the adapter yourself and losing the shared
   loading and error states and the business-zone days.

Parts expose a stable `data-slot` name, most take `className`, they use tokens
only, and stateful ones work controlled or uncontrolled (for example `Shell`
`collapsed`/`defaultCollapsed`/`onCollapsedChange`, and `Dashboard` `period`,
`presets` and `compare` or `value`/`onPeriodChange`). Field and cell rendering follows field metadata, so
change a field's `type`, `format` or labels in `src/admin.config.ts` first; reach
for a field kind only when no built-in rendering fits. Dashboards have no widget
registry: `home` is your own component built from the widgets, and the metrics
band takes `custom` tiles. Extend through these layers; do not add one-off
variants of a block.

## Rules

**Use Admigo charts for any chart; never hand-roll one.**
`Chart` draws bar, line, area and stacked bar charts, `Sparkline` a small trend.
Both take plain rows (`data`, `x`, `series`) from any source, an operation read
with `useEndpoint` included, or a resource metric (`resource`, `metric`, `time`)
that follows the dashboard period. They bring hover and keyboard tooltips with
the comparison value, axis dates formatted by bucket (day, week, month), value
ticks that fit the data, theme chart colors, the phone layout, reduced motion and
loading, empty and error states. Change them through options (`kind`, `bucket`,
`format`, `compare` on a series, `references` for a dashed limit or target
line, `domain` for a value range the axis always covers, `tooltipTitle` to word
the hovered point's title, such as "Nov 2 · UTC" from `format.date(point.date,
{ style: "day" })`) and slots (`tooltip`, `legend`, `axis`, `empty`,
`className`). Good: `references={[{ value: 500,
label: "Daily limit", tone: "warning" }]}`. Bad: a second series of constant
values to fake a limit line.

**Give every record its mark with `EntityMark`; never draw initials or a dot
yourself.** Tables, chips, pickers, ⌘K and record headers pick the mark from
metadata: people (an email field, an avatar, or a name with a phone or a
picture flag) get an avatar with initials from their display name (`name`,
`full_name`, `display_name`, or first plus last name) even when the title is an
email; named things (a title field ending in `name`, such as providers,
airlines or sources) get a square monogram; records with their own color keep
the dot. A logo is the resource's `imageField`. A site icon replaces the
monogram when `display.favicons` is on and the record names its site: a
`website`/`homepage`/`domain`/`url` field, or `display.records.<resource>.face.site`
as a field name or `(record) => domain`. Good: `<EntityMark resource="providers"
record={row} size={24} />` on a custom page. Bad: a hand-made circle with the
first letter, or a hue dot beside a provider name.

**Show numbers from your own data with the insight widgets; never hand-roll a
KPI tile.** `Metric` without `resource` takes `label`, `value` (`undefined` is
loading, `null` reads "Unknown", or "—" with `missing` as its reason for a
ratio without a base), `previous`, `format` (`number`, `money`,
`percent`, `duration` or a function; with `currency` and `scale="minor"` for
amounts in cents; a money amount under one shows two significant digits,
"$0.0069", and `digits={4}` fixes the decimals), `delta` (`percent`, `points`,
`absolute`), `polarity`, `thresholds`, `secondary`, `hint`, `href`, `trend`,
`status`, `onRetry`, `icon` (a tile before the label), `linkLabel` (a visible
"Open queue" line under a linked tile), `versusLabel` ("vs {value} before")
and `delta={{ mode, digits: 0, fromZero: "absolute" | "hide", arrow: true }}` for whole
percents, "+3" instead of "New" and an ↑/↓ arrow before the change;
`delta={{ withoutPrevious: "Nothing last month to compare with" }}` writes that
caption instead of a percent when the previous value is `null` or 0
(`arrow: "diagonal", sign: "always"` for "↗ +67%" / "↘ −14%"). Good: `<Metric label="Refunds" value={8} previous={5}
polarity="down-good" />`. Bad: a `<div>` with a big number and a hand-colored
"▲ 12%". When one metric shows up in several widgets (a tile and a table row),
give it one polarity: `Dashboard polarity={{ backlog: "down-good" }}` (or
`display.polarity`) with `name` on `Metric` and `Funnel` steps and
`metric: (row) => key` on `DataTable` columns; never set opposite polarities
by hand. Money an endpoint sends in minor units takes `scale="minor"` on every
value widget (`Chart`, `Funnel`, `Breakdown`, `Leaderboard`, `DataTable`
columns too). Bad: `value={cents / 100}`.
`Funnel` takes `steps={[{ label, value, previous, href }]}`, `Breakdown`
`items={[{ label, value, href, color }]}` and `Leaderboard` `items={[{ label,
value, detail, previous, href, image, status }]}` (with `valueLabel`,
`detailLabel`, `detailFormat`; `status: { label: "Suspended", tone: "warning" }`
puts a badge after the name; `description="By usage this week"` adds a line
under the title) for rows from an endpoint. Good: a checkout funnel whose steps
come from three tables. Bad: a list of `<div>` bars with percentages computed
by hand.
`DataTable` shows rows from an endpoint (`label`, `rows`, `columns` with
`format`, `previous`, `href`, `total`, `onOpen`; `totals`, `pageSize`, `sort`). Good: a
"View daily data" dialog with `<DataTable heading={false} pageSize={10} />`.
Server pages: `useEndpoint(id, { paged: { perPage: 20, lastPage: "meta.last_page" } })`
and `<DataTable {...state.paging} />` (or `page`, `pageCount`/`total`,
`onPageChange` by hand); never page a server list client-side. `pager={{
label: "pages", previous: "Previous chunks", next: "Next chunks" }}` reads
"Previous chunks · 2 / 7 · Next chunks". A row that
opens a dialog: column `onOpen: (row) => setOpen(row)` with a controlled
`Dialog open`.
Bad: a hand-written `<table>` with `toFixed` cells and no empty state.
Report tables keep to the same block: `format: "share"` with `tones` for a
coverage bar, `secondary` for "part / whole" (it shows under a `previous`
change too), `bar: true` on a `number` column for counts drawn with a bar
sized to the column's largest value, `group: true` for rows that share a
first value, `rowTone` for the chosen row. Good: a coverage matrix of share
cells with red below 50 % and amber below 85 %. Bad: a custom cell that draws a
`<div>` bar or colors text by hand. Statuses, times and records in endpoint rows take
`format: "status"` (with `statuses: { value: { label, tone } }`),
`format: "relative"` (`relativeStyle: "strict"` for "7 days ago" instead of
"last week", `relativeSuffix: false` for "6 days") and `format: "record"` with `resource` (an id, or an
embedded record such as `{ slug, name, cover_url }` shown with its picture
without loading it); `resource` with
`field` renders a column exactly like that resource field. A dense matrix takes
`density="compact"` and `borders="cells"`; a column people do not need on a
phone takes `hideBelow: "sm"`; a list that reads without headers
takes `columnHeaders={false}` (kept for screen readers). Bad: a `format` function that
hand-builds a status pill or a "3 hours ago" string.
`Tabs` (`items` with `count` and optional `href` for hub strips) and
`SegmentedControl` (`options` with a `title` tooltip) replace hand-made tab
bars and button groups. Good: `<SegmentedControl label="Chart"
options={[{ value: "day", label: "Per day" }, { value: "total", label:
"Running total" }]} />`. Bad: two `<button>`s with an `active` class and no
`aria-pressed`.
A resource widget whose backend cannot aggregate (no aggregate endpoint, no
totals) reads "Not available from this data source"; switch it to values from
an endpoint. `RecordList` filters on the server; never filter its rows again
in the page. Give it `columns={[...field names]}` when the page needs its own
columns (an entry may be `{ id, label, render }` for a widget-only value)
and `pageSize={25}` when the list runs long and pages in place (a record
tab's "Handbooks" list 25 at a time; bad: a `limit` of 200);
never rebuild a recent-records table with `DataTable`. Panels of a record's
children read as `variant="rows"` with `secondary` (a template; enum values
show their labels), `trailing`, `count` and `footer={{ label }}`, never a
hand-made `<ul>` of links.

**One period per dashboard; never build your own period picker.**
`Dashboard` owns the period: `period` is the default preset, `presets` limits
the offer (`today`, `yesterday`, `7d`, `30d`, `90d`, `365d`, `month`,
`last_month`, `year`, `all`, `custom`) and `compare` picks `previous`, `year` or
`none`; `remember` opens the next visit on the last period picked (never
store it yourself). The control shows once, in the page header or on the row with
`period`. Resource widgets follow it on their `time` field (`time={false}`
keeps all time); custom data reads it with `usePeriod()` (`preset`, `from`/`to`
dates and `start`/`end` UTC instants in the business zone, `days`, `label`,
`previous`, `compareLabel`) and sends those bounds to its endpoint. Good: a
Pulse page with `presets={["7d", "30d", "90d"]}` whose endpoint hook reads
`usePeriod()`. Bad: a second period select inside a row, or a fixed
`?period=30d` that ignores the control.

Good:

```tsx
const period = usePeriod();
const stats = useEndpoint("dashboard", {
  query: { from: period.start ?? "", to: period.end },
  select: readStats,
});

<DashboardRow title="Questions per day" columns={1}>
  <Chart
    kind="bar"
    label="Questions per day"
    data={stats.data?.trend}
    status={stats.status === "error" ? "error" : "ready"}
    onRetry={stats.refetch}
    x="date"
    series={[{ key: "questions", label: "Questions" }]}
  />
</DashboardRow>;
```

Bad: no hover, raw ISO dates on the axis and a caption instead of value ticks.

```tsx
<div className={styles.bars}>
  {points.map((point) => (
    <span key={point.date} style={{ height: `${(point.value / max) * 100}%` }} />
  ))}
</div>
<figcaption>{points[0]?.date} · max {max} / day</figcaption>
```

**Format numbers and dates in your copy with `useFormat()`; never by hand.**
`useFormat()` follows the app's `format`: `number`, `money(value, { currency,
digits, scale })`, `percent` (trailing zeros dropped: "0%", "4.2%";
`{ digits: 2 }` allows two decimals), `date` (`{ style: "day" }` writes "Oct 28"
without the year), `dateTime` (`{ seconds: true }` writes "10:00:05"), `relative` (`{ style: "strict" }` counts whole
units, "7 days ago" instead of "last week"; `{ suffix: false }` writes "6 days"). Amounts in cents
take `scale: "minor"`, the same as on the value widgets: `format.money(1234,
{ scale: "minor" })` reads "€12.34". Good: `` `Snapshot: ${format.date(day)}` ``
in a hint. Bad: `toLocaleString()`, `toFixed(1) + "%"` or
an ISO date pasted into a sentence.

**Use the page blocks instead of hand-made buttons, pills and JSON.** `Button`
(with `href` and `download` for a file), `Status` with a `tone`, `Hint` for a
tooltip, `Facts` for label and value rows (`title` heads them), `JsonViewer` for raw answers,
`CopyButton` for a share link, `Metric` with a text `value` for a state tile,
`RefreshButton endpoint={state} showUpdated` for "Updated {time}",
`<RefreshNotice endpoint={state} />` for "Couldn’t refresh. Showing data from
{time}." with Try again once a refresh fails over shown data (`message`
rewords it), and
`useSearchState("q")` to keep a lookup in the address. A one-line state
such as "Clear: nothing waits" is `<Status variant="note" tone="positive"
label="…" />`; a toned box with a title, a body or list and an action (a
warning, a failure to fix, "review required") is `<Callout tone="warning"
title="…" action={…}>…</Callout>`. Lay a page or section out with `Stack`
(`direction`, `gap`, `align`, `wrap`; `label` makes it a named group); side-by-side panes without rules between
them, such as a page rail, a scan and its text, are `<Stack columns="4.5rem 1.15fr
1fr" gap="lg">` (or `columns={2}` for equal columns), which stack under each other
below 1100px. `DashboardRow columns` is for dashboard rows and draws a rule between
its cells. Write its copy with `Text` (`tone`,
`size`, `mono`, `clamp`, `preWrap`) instead of styled `<div>` and `<p>`; long
hashes, ids and links wrap inside its width on their own, so they need no
`break-all` class; raw
text such as a compiled page or a transcript goes in `<Preformatted
label="Compiled page" maxHeight={320}>` (`font="sans"` for raw markdown or prose
people read rather than compare character by character). Rows people read one by one (candidates with a
quote, revisions, matches) are an `ItemList` of `{ title, href, media, meta,
description, quote, status, actions, children }` items mapped from the
endpoint rows (`metaPlacement="below"` puts the meta line under the title, as
in a revision list, and an item's `tone`, the same tones as `DataTable`
`rowTone`, marks it: `tone: row.id === liveId ? "accent" : undefined` draws the
accent bar on the live revision); keep `DataTable` for rows people sort and compare.
An entry with a free-form payload (an audit row) takes `details: <Facts
value={row.payload} items={[{ label: "ip", value: row.ip }]} />`: a Details
toggle opens the payload as `old.price` / `lines[0].sku` rows, never JSON.
Alerts an endpoint returns as one array told apart by `kind` are a
`<Queues label="Needs attention" items={data?.alerts} kinds={{ overdue: {
tone: "critical", title: "{customer} is overdue", detail: "Balance
{balance|money}.", href: "/customers/{customerId}?tab=balance", sort: {
field: "balance", dir: "asc" } } }} overflow={{ counts: data?.overflow, lines:
{ overdue: { text: "+{count} more customers overdue", href: "/customers" } } }}
scale="minor" exponent={6} />`: kind order then the sort, a count, "All
clear" when empty. Bad: a `switch` over `kind` building strings by hand. When people type a review against
something that can change underneath (a table candidate, a revision), keep
`const guard = useChangedSince(table.sha, form.formState.isDirty)`,
render `<ChangedNotice guard={guard} />` above the decision and set
`disabled={guard.changed}` on its buttons (bad: sending a decision typed
against a version the server already replaced). Bad: a
`DataTable` that squeezes a quoted excerpt into a cell at 390px. Good: `<Status
label="Probable" tone="warning" />` inside `<Hint content="…">`. Bad: a `<span>`
pill with a hand-picked color and a `title` attribute, or a `<pre>` of
`JSON.stringify`.

**Describe and anchor dashboard rows.** `Dashboard` takes `description` and
`actions`; `DashboardRow` takes `id` (linked as `/page#id`), `description`,
`actions` and `tone` (`attention`, `danger`, `positive`: the row framed as a
toned panel, the same frame as a record section's `tone`, for a "Blocked" or
"Waits for your decision" panel on a custom page). Charts take `description`, `summary` (a line such as "44 attempts ·
95.5% completed", or a function of the points), `dash` per series,
`legend="toggle"` and `legend="totals"` (each series with its total);
missing values break the line on their own. A period control over custom data
takes `intervals={false}` and `compare="none"` when the page reads neither,
and `compare={["previous"]}` when its endpoint always compares with the
previous span (no Compare with choices it cannot honor). A
few spans read best as `periodControl="segmented"` (7d, 30d, 90d), and
`rangeCaption={({ current, previous, timeZone }) => …}` words the range beside
it ("compared with …, UTC, today is partial").
Good: `<DashboardRow id="imports" title="Catalog imports" description="…">`.
Bad: a wrapper `<div id>` with a scroll effect, a caption paragraph between
rows, or a hand-styled bordered box for a warning panel.

**Feed custom pages through Admigo hooks; never hand-roll fetching or actions.**
Read any operation with `useEndpoint(operationId, { path, query, body, select,
refetchInterval })`: it gives `data`, `status` (`loading`, `error`, `ready`),
`stale` (the last data while the input switches or a switch fails),
`refetch`, pauses polling in background tabs and refetches after every save.
A list in `query` (`{ ids: [1, 2] }`) follows the mapping's
`filter.arrayParams`: `ids[]=1&ids[]=2` with `"brackets"` (Laravel),
`ids=1&ids=2` with `"repeat"`, `ids=1,2` with `"join"`, unless the spec
declares the parameter's `style` or `explode`.
Run an operation with `useAction(operationId, { confirm, success, navigate, onFinished })`
or `ActionButton`: the built-in confirm (`typeToConfirm`, `tone`), the
operation's input form, toasts, job progress and refresh. `onFinished({ ok,
answer, message })` fires when the operation, or the job it started, is over;
`OperationForm` takes it too, and a failure carries `message` and `error`
(the `AdminError` with `status` and `code`). Failures stay inline in the open
dialog or form with the operation's `errors` copy; `feedback: "inline"` puts
the outcome beside an `ActionButton` instead of a toast; `feedbackTarget={ref}`
puts it under another element (the meta row), `<ActionFeedback
feedback={action.feedback} />` shows a `useAction` outcome under a list, and
`confirm={{ title, closeOnError: true }}` closes the confirm and reports there. Gate a page command with
`ActionButton disabled disabledReason="Pick a page first" pendingLabel="Queuing…"`,
say what runs with `pendingText="Submitting review…"`, check the page's own
values on press with `validate={() => pages.length === 0 ? "Choose a page." : undefined}`
(the message shows beside the button and nothing runs; `validateAs="callout"`
shows it as a danger `Callout`), check the required
fields of your own `FormProvider` form of `FormField`s with `validateForm` (the
first invalid field gets the focus and its error; nothing runs), and gate an
inline form
with `OperationForm submitWhen="changed" dirtyHint="Unsaved changes"`. A
`Dialog` trigger that is not available yet stays visible with `disabled
disabledReason="…"`. `Button href="/orders?status=paid"` opens an admin page in
place, and `variant="link"` draws it as underlined text inside a sentence;
bad: a plain `<a>` that reloads the admin. Bad: hiding the
button, or a second `useState` busy flag. Bad: a try/catch
around `admin.invoke` to show your own error line. Bad: polling the job endpoint again in the page. Use `Dialog` for page
dialogs (`trigger="View daily data"` gives it an admin button), `toast.success(...)` for notices, `useRecordPeek().open(resource, id)`
(or `RecordList open="peek"`) to show a record, `useRecordHref()` for record
links with `tab` and `action`, `useNavigateTo()` to move to an admin page after
your own logic (`ResourceForm navigate={(source) => "/sources/" + String(source.id)}`
after a save; bad: `window.location.assign`, which reloads the admin),
`SignedImage operation="assets.grant" path="data.url"` for an image behind a
private signed URL (it asks for a new URL when one expires, and `onLoad` tells
the page once it is on screen; bad: an `<img>` with a granted URL kept in state), `ActionButton open={{ path: "data.url", label:
"Open original PDF" }}` for a link granted on demand (the button becomes the
link), and `Markdown` for markdown text (`html` for sanitized HTML, off by default; never
add a second markdown or HTML renderer). Give a page a
`label` (and `icon`; `roles` limits who sees it) so it joins the sidebar, ⌘K and breadcrumbs; place it with
its path in `display.navigation`; set nested crumbs with `usePageCrumbs([{
resource }, { resource, id }, { label }])` and the browser tab with
`usePageTitle("Review handbook revision")`. Navigation counts come from
`display.badges: [{ operation, counts: { orders: "data.to_ship", "/pulse":
["data.a", "data.b"] }, describe }]` (60 s polling by default, 99+, hidden at
zero). Good: `useEndpoint("dashboard", { query: { from: period.start } })`.
Bad: a `useAdminGet` wrapper around `admin.invoke` with its own loading,
retry, polling and a custom layout just to add a Pulse link with a count.

**Show what a list response carries beside its rows through the band.**
When a list answers with `kpis`, a `meta.funnel` or a campaign `gate` next to
its rows, name them in the core config (`listing.meta: { kpis: "kpis" }`) and
show them as `{ kind: "meta", label, value: "kpis.to_send", hint, tone }`
tiles in `display.metrics` and as a `display.banners.<resource>` rule that
returns `{ tone, title, description, action }` or `undefined`. `ListBanner`
and `useListMeta` place and read the same data on your own pages. Good: a
paused-gate warning from `meta.gate` above the campaigns list. Bad: a second
fetch of the list in a custom tile just to read its `kpis`.

**Show stage progress with the lifecycle timeline, not a custom stage bar.**
A status that walks through ordered stages gets
`display.fields.<resource>.<field>.timeline: { steps, historyField, toField,
atField, fallbacks }` (or `true`): a stepper above the record facts, dated by
the first move into each stage, falling back to record dates, dimmed when the
record left the path. `LifecycleTimeline` places it on your own page. Good: a
nine-stage order bar from `stage_history`. Bad: a hand-drawn row of dots that
ignores the history and the business time zone.

**Show a member read as a record section or a field peek, not a custom tab.**
Data that sits behind its own read of one record (a price calculator, an
order history, a report list) becomes `display.sections.<resource>.reads: [{ operation,
render: "facts" | "table" | "list", path, label }]`, and the same answer opens
lazily over a field with `display.fields.<resource>.<field>.peek: { operation,
path }`. `OperationSection` places it on your own page. A read whose operation
is a relation's list (`GET /billing/accounts/{user}/subscriptions` on a user)
renders as that related list with the child resource's field overrides, enum
labels, empty copy and server pages; set those on the child resource and give
the read only `operation`, `label` and `columns`. Good: an "Earlier
orders" table from `GET /orders/{order}/history`. Bad: a hand-made hover card that
fetches the calculator on every row render.

**Build forms in custom pages from Admigo inputs; never hand-roll one.**
`ResourceForm` creates or edits a record inline with the record form's inputs,
validation, server errors and Save (`only`, `values`, `layout="row"` or
`"cells"` for columns of your own grid,
`actions`, `onSaved`). Inside your own `react-hook-form` form, `FormField`
places one Admigo input with label, help and error: a field of a resource or
operation, or a field shape (`{ type: "integer", label: "Copies" }`). Relation
fields use the shared record picker (a tree for hierarchies) and take fixed
`filters`; a select that depends on another field gets its filters from the
watched value. `labelHidden` keeps a picker's label for screen readers only
(a picker beside a panel title) and drops "Optional" with it,
`optionalMark={false}` drops "Optional" under a visible label and
`icon={false}` leaves out the mail or link icon of an email or URL input.
`OperationForm` renders an operation's form inline, one implementation with
the `ActionButton` dialog; its fields follow `display.fields.<resource>` of the
operation's resource (`country: { kind: false }` keeps a plain input), no
resource prop needed. A `get` operation is a lookup: the form asks for
the path and query params `input` leaves open and runs without a body
(`<OperationForm operation="products.report" layout="row" submitLabel="Report" />`). Id-less settings endpoints (maintenance, banners,
sync status) are settings documents with their own page in the navigation;
place one yourself with `SettingsDocument`, poll it with `display.documents`.
The built-in record form names what changed in its Save bar;
`display.forms.<resource>` takes `describeChange`, `create: "dialog" | "page"`
(create over the list, like a form above it), `edit: "dialog" | "page"` (edit
over the record page or list instead of on its own page) and `open: "edit"`
(a row click opens that edit form, for small lists with nothing more to read,
also for a child shown as a related list without a page of its own, whose
dialog and row-menu Edit take `copy.edit` title and description templates),
`create: { render: ({ filters, values, close }) => … }` (your own create flow
in a dialog over the list, started from its filters; `?create=1` opens it), `afterSave: { to,
filters, id, path }` (`path: "/sources/{id}/revisions/{draft_revision_id}"`
or a function of the saved record opens a page of yours), `sections: [{ title, fields }]` to group fields per topic
(one section per feature) instead of by kind, `prefill: ["product_id", "title"]` to let a link such as
`/sources/new?product_id=3` fill those fields on a new record, and `copy: { create: { label,
title, description, submit, submitting, uploading, done }, edit: { title: "Edit {name}",
description, submit, submitting, uploading, done } }` (edit `title`, `description`
and `submit` are record templates on the edit page and in every edit dialog) to word the create button, form
title, intro line, submit button, upload progress line (`uploading: "Upload
{percent}% — file transfer only."`) and saved toast per resource instead of
"New …" and "Save changes".

Good:

```tsx
<FormProvider {...form}>
  <FormField name="customer_id" resource="orders" field="customer_id" />
  <FormField name="copies" field={{ type: "integer", label: "Copies" }} />
</FormProvider>
```

Bad: a bare `<select>` filled by a hand-written fetch, a flat list of a
hierarchy, and an error message that never reaches screen readers.

**Filter an endpoint's own params with `EndpointFilters`.** A custom section
fed by `useEndpoint` with its own query params (a statistics read with Period,
Year and Month) puts them in `<EndpointFilters operation="groups.statistics"
only={["period", "year", "month"]} value={params} onValueChange={setParams} />`
and passes `{ query: params }` to `useEndpoint`. Labels, enum labels and
`visibleWhen` come from `operations.<id>.fields`, so Year shows only for
`period: "year"`; hidden params leave the value, and `control: "select"` (or
`"segmented"`, `"radio"`) on a param picks its input. Head the numbers it feeds
with `<Facts title="Group statistics" items={...} />`. Bad: a SegmentedControl and
loose FormFields that sit at different heights from the list filters.

**Pick one of many with `SelectList`.** A rail of pages under review, or any
list where one item is current, is `<SelectList label="Pages" items={[{ value,
label, sublabel?, media?, marker?: { tone: "attention", label: "Needs a look" }
}]} value={page} onValueChange={setPage} orientation="vertical" />`: arrow keys,
Home and End move between items and the picked one is `aria-pressed`;
`selectOnFocus` makes those keys pick the item too (a page rail stepped
through with the keyboard). A list
field picked as a set uses `FormField` with `variant: "checklist"`. Bad: a
segmented control that overflows at 390 px, or buttons with hand-written key
handlers.

**Show and hide a section with `Disclosure`; never a native `<details>`.**
`Disclosure` takes `title`, `description`, `actions` beside the title,
`defaultOpen` or `open`/`onOpenChange`, and `remember="<key>"` to keep the
state between visits. It brings the rotating chevron, the animated height
(still under reduced motion), `aria-expanded` and the keyboard. Good:
`<Disclosure title="Input" defaultOpen remember="importer-input"
actions={<Count />}>…</Disclosure>`. Bad: `<details><summary>▼ Hide the
input</summary>…</details>` or a button that toggles `display: none`.
`admigo doctor` flags native `<details>`.

**Navigate to sub-pages with the `Tabs` hub strip; never with buttons.**
Pages that belong to one hub (a report and its coverage and templates pages)
are reached through `Tabs` with an `href` on each item: links in one strip,
the current page marked, `count` badges where a number helps. Buttons run
actions; they never change the page. Good: `<Tabs label="Product label"
items={[{ value: "build", label: "Build", href: "/label" }, { value:
"coverage", label: "Coverage by brand", href: "/label/coverage" }, { value:
"templates", label: "Templates and blind check", href: "/label/templates"
}]} value="build" />`. Bad: `<Button variant="secondary"
onClick={() => navigate("/label/coverage")}>Coverage by brand</Button>` or a
row of outline buttons that act as links.

**Line up a toolbar or inline form with `FormRow`.** Every control in it
(inputs, selects, switches, `SegmentedControl`, buttons) sits on the input box,
one height and one center line; labels sit above, a field's help moves into a
tooltip and counters show only on focus or near the field's `maxLength`. A
description with `{count}` and `{limit}` ("{count} / {limit}. Only you see this
note.") writes the count into the hint line instead of beside the label. A
wrapped row lines each line up on its own, so a button that drops to the next
line on a phone sits right under the line above. A
lookup by a read operation is `<OperationForm operation="products.report"
layout="row" submitLabel="Report" />`: it asks for the open path and query
params and needs no layout of its own. Bad: a `flex items-end` row where the
button lines up with the hint under the input, or a select taller than the
input beside it.

**Use only the guaranteed utility classes on custom pages.** An admin has no
Tailwind build of its own: a class works only when `@admigo/ui/styles.css`
ships it. Reach for `Stack`, `Text` and `DashboardRow` first; for the rest of a
layout these classes are always there, with steps 0–6 and 8 for spacing:

- `block`, `flex`, `grid`, `hidden`, `flex-col`, `flex-row`, `grid-cols-1` to
  `grid-cols-4` and `col-span-2`, `-3`, `-full`, each also with `md:` and `lg:`;
- `flex-1`, `flex-wrap`, `shrink-0`, `inline-flex`, `items-*`, `justify-*`,
  `gap-*`, `gap-x-*`, `gap-y-*`, `p-*`, `px-*`, `py-*`, `pt-*`, `pb-*`, `mt-*`,
  `mb-*`, `my-*`, `mx-auto`, `ms-auto`, `w-full`, `w-fit`, `min-w-0`,
  `max-w-sm`, `-md`, `-lg`, `-xl`, `-2xl`, `-4xl`, `-6xl`, `h-48`, `h-64`,
  `h-72`, `h-96`, `h-full`;
- `text-xs` to `text-2xl`, `font-normal` to `font-bold`, `tabular-nums`,
  `truncate`, `text-text-secondary`, `text-muted-foreground`, `text-warning`,
  `bg-card`, `bg-accent`, `bg-fill-subtle`, `border`, `rounded-lg`.

Text is 12px (`text-xs`) or larger everywhere: counts, badges, chart axes,
captions and section labels included. `text-2xs` (11px) belongs to keyboard
hints inside a `kbd` such as `Kbd`, and to the initials Admigo draws in its
16px and 20px avatars; any other text under 12px fails `scale.small-text` in
`admigo check ui`. Good: a `text-xs` caption under a value. Bad: `text-2xs`
or `text-[11px]` on a badge to squeeze it into a row.

"Utility classes" in `node_modules/@admigo/ui/README.md` lists every one.
Good: `<div className="grid gap-4 md:grid-cols-2">`. Bad: `mt-7`,
`bg-slate-100` or `xl:grid-cols-5`, which may have no effect; write your own
CSS with the theme's variables instead.

**Show an empty page or section with `EmptyState`; never a bare line of text.**
`EmptyState` takes `title`, `description`, `icon`, `tone` (`neutral`,
`success`, `warning`), `action` and `variant` (`"card"` frames it with a round
icon and a larger title, for a whole page that is all clear); it is the block
the built-in lists show, so a custom page reads the same. Good: `<EmptyState tone="success"
icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} />} title="All clear"
description="Nothing needs review right now." />`. Bad: `<p>Nothing
here</p>` or a hand-made card with an icon and two lines (use `variant="card"`).

**Show a failed page read once with `ErrorState`.** When the read a custom
page depends on fails, render `<ErrorState error={state.error}
onRetry={state.refetch} />` in place of the page: it is the block the record
pages show, worded by the failure (offline, server error, no access, not
found) with Try again where retrying can help. Good: one failure for a page
whose widgets all read one endpoint, or `<Dashboard error={state.error}
onRetry={state.refetch}>` that keeps the title and puts that failure in place
of its rows; `DataTable error={<ErrorState … />}`
for one table's own read. `variant="alert"` shows it as a red inline alert
above content that stays, and `messages={{ default: { title: "The request
failed. Please try again." }, network: { description } }}` words it your way
(per kind: `network`, `server`, `forbidden`, `notFound`, `conflict`,
`unauthorized`, `validation`, `generic`). Bad: nine widgets each saying "Try
again", the raw error message in a paragraph, or a hand-made red `<div>`.

**Give every navigation item a distinct, meaningful icon.**
Icons are inferred from the resource name and can be overridden with
`display.icons`, by name from a set (`task`, `project`, `member`,
`people`, `customer`, `order`, `product`, `category`, `payment`, `invitation`,
`comment`, `activity`, `organization`, `plan`, `usage`, `tag`, `key`, `image`,
`file`, `color`, `network`, `server`, `security`, `job`, `vehicle`, `trip`,
`incident`, `notification`, `calendar` and more) or as your own element
(`proxies: <HugeiconsIcon icon={Router01Icon} />`), like a page's `icon`. Two
items sharing an icon makes the sidebar unreadable. Good:
tasks, projects and members each get their own icon. Bad: ten resources all
showing the same database icon. `admigo doctor` flags duplicate icon overrides,
names and elements alike.

**Group navigation meaningfully; do not pile everything into one flat list.**
Set `display.navigation` to groups such as Work / Team / Billing; each group
keeps the order of its items, resources and page paths mixed. A resource or
page reached only from another screen (a list shown as a tab of another, a
settings document opened from a link) goes in `display.unlisted` instead of a
group: its route, links, tabs and ⌘K keep working. Good: a few named groups.
Bad: one "Records" group with ten-plus items, or a leftover Records group of
lists that already open as tabs elsewhere.

**Role menu first; write `display.navigation` last.**
**Let roles shape the menu before writing one.** Without `display.navigation`
the sidebar follows each resource's `role`: entities get rows, children show
inside their parent's record, monitors and stats share one Status page and
references share one Data hub. Read `resourceStructure(resources)` from
`@admigo/core` to see each role with its reason, then move a
misplaced resource in the config (`resources.<name>.role: "entity"`, or
`resources.<name>.parent: { resource: "chats", field: "chatId" }` to list it
inside its parent; add `key: "slug"` when the child holds another unique
field of the parent instead of its id). A title is not a key: a title or
name links a child only when the parent declares it unique
(`fields.title.unique: true`), and a parent whose key value repeats shows no
list rather than another record's rows. Children nest under their parent,
and the parent's record lists only its own: when the child's list cannot filter by the key,
Admigo reads its pages and matches the rows on the client (the plan names
each such list). Keep the menu to about seven rows; write
`display.navigation` only when grouping needs more than roles give. Good: a
counters list reached from Status. Bad: a sidebar row per label/value table,
or a child list that opens with no parent. Show monitors on a page of your own
with `StatusBoard` or `StatusSection`, not a hand-made tile grid. A
hand-written `display.navigation` overrides the roles for every resource it
lists, so an older menu keeps children, monitors and reference tables as
rows forever. `admigo upgrade` and `init --refresh` name such a menu
(`nav.budget`, `nav.child-in-menu`, `nav.monitor-as-table`) and offer, with a
diff, `--navigation rewrite` (keep the groups, take out what roles place
elsewhere) or `--navigation drop` (the menu follows roles); show the diff to
the user and pass the choice they make. Good: running `admigo upgrade
--navigation rewrite` on an admin whose menu predates roles. Bad: adding a
leftover child back to `display.navigation` to silence `nav.orphan-page`.

**Put sibling lists of one area under a hub.** When several lists and pages
belong to one area (a catalog with its versions and bundles, requests with
their demand queue), make one navigation item own them:
`{ label: "Products", icon, items: ["products", { path: "/products/bundles", label:
"Bundles" }, { resource: "sales-channels", label: "Sales channels" }],
views: false }`. The sidebar shows one row with the summed badge (worded by
`describe(count)`), every entry shows the entries as tabs with counts,
crumbs read Products / Bundles and ⌘K lists "Products · Bundles" (start the
trail at the hub without the brand with `document={{ rootCrumb: false }}`,
and drop the count on the last crumb with `crumbCount: false`).
Name a list in
the navigation apart from its page with `{ resource, label }` and set its
browser title with `title`; `views: false` keeps saved views out of the sidebar.
Good: four hubs with two to four tabs each. Bad: twelve sibling rows in one
group, or a hand-rolled tab strip on each page.

**Keep the account menu for account actions only.**
Theme switching belongs in the header (`ThemeSwitch`), shortcuts behind the header
`?` button, and About on the Admigo mark (`AdmigoBadge`). The account menu holds
identity and account items, then sign out, and does not repeat the email already
shown on its trigger. Good: a compact account menu with an identity header. Bad:
theme switch, keyboard shortcuts and About all stacked into the account menu.

**Label rail items and keep tooltips clear of the panel.**
An icon rail carries a short caption under each icon and highlights the active
one; rail tooltips must not cover the section panel's text. Good: a rail with
Home, Work, Team captions. Bad: unlabeled rail icons, or a tooltip covering the
first panel item.

## Verify

Run `admigo doctor` for duplicate navigation icons. Run `admigo check ui` for
clipped borders, missing transitions, rail items without icons or tooltips, and
popups that cover the header on the running app.

The checks read intent from markup, so custom blocks say what they are instead
of listing exceptions: `data-chart` on a bar that charts data (colored segments
are then judged as chart series, not loud fills), `data-scroll="sideways"` on a
strip of tiles or columns that scrolls sideways by design, and `data-slot`
`chevron`, `sort-arrow` or `tree-toggle` on a 12px disclosure or direction icon.
A two-line block such as a name over an email may be up to 48px high, a full
hairline grid draws its column dividers on every row, and a table header
underline may be one step stronger than its row separators. Fix every finding
in the markup; `--allowlist` is only for a third-party widget the checks
misread, with the reason in each entry. Good: a workload bar with `data-chart`.
Bad: an allowlist entry that hides a 12px icon in a button.

## Interface language

Several interface languages: list them in `i18n.locales` and give each a catalog in
`i18n.overrides[locale].admigo` (only English ships). The account menu then offers
a language switch and remembers the choice; `i18n.locale` is the default per host or
environment. Use `useUiLocale()` for a switch of your own.

## One build, two hosts

When one admin build serves two hosts (a second brand or a team's own domain), pick
a profile from `location.hostname` in `main.tsx`: its `basePath`, `brand`,
`document.favicon`, `i18n` (default locale and locales), navigation subset and
`pages`, and render one `AdmigoApp` from it (see the `@admigo/ui` README, "One
build, two hosts"). Keep the subset enforced with `access`/`roles` and in the
backend, and make the backend's CORS, cookie domain or sign-in redirect accept
both hosts.
