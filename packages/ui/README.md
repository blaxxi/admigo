# @admigo/ui

Admin panel your AI agent installs for any existing API. React interface and styles for Admigo.

Requires Node.js 24 or newer and React 19. Install with
`npm install @admigo/core@beta @admigo/ui@beta react@^19 react-dom@^19`.

Create an `admin` instance using the
[core documentation](https://github.com/blaxxi/admigo/blob/main/packages/core/README.md#usage),
then render it in your application:

```tsx
import { AdmigoApp } from "@admigo/ui";
import "@admigo/ui/styles.css";
import { admin } from "./admin.config";

export function AdminPage() {
  return <AdmigoApp admin={admin} basePath="/admin" />;
}
```

The package exports `AdmigoApp`, its props and message types, `createAuth`,
`createTenant`, `formatIssue`, the sign-in parts and the building blocks below.

## Embedding

The admin takes the whole page by default. To place it inside another page, such
as a live demo on a landing page, render it `embedded` in an element with a
height, route it in memory and load the scoped styles:

```tsx
import { AdmigoApp } from "@admigo/ui";
import "@admigo/ui/styles.scoped.css";

<div style={{ height: 640 }}>
  <AdmigoApp admin={admin} embedded history={{ memory: "/orders" }} />
</div>;
```

- `history`: `"browser"` (default), `"hash"`, `"memory"` (starts at home) or
  `{ memory: "/path" }`. Memory routing keeps the page address and session history
  untouched, so Back leaves the host page alone and a reload never asks a static
  host for an admin path.
- `redirects` sends old addresses to new ones, keeping the query string and
  path params: `redirects={{ "/login": "/sign-in", "/catalog/$id": "/products/$id" }}`
  keeps old links and bookmarks working.
- `embedded`: the shell, sidebar and sign-in screens fill the container instead of
  the viewport, keyboard shortcuts work only while focus is inside the admin, and
  the page title and favicon stay the host's.
- `@admigo/ui/styles.scoped.css` is the same stylesheet without the global reset:
  the reset and base styles apply only inside `.admigo` and its popups, so the
  host page keeps its own look. Design tokens stay on `:root`, so the theme file
  works unchanged.
- The color scheme still applies to the whole document (the `dark` class and
  `color-scheme` on `<html>`), so pass `colorScheme` to match the host page.

### One build, two hosts

One build can serve a second host (say `flow.example.com` beside
`admin.example.com`) with its own navigation subset, base path, language and
icons. There is no host setting: pick a profile from `location.hostname` in
`main.tsx` and render one `AdmigoApp` from it.

```tsx
import type { AdmigoAppProps } from "@admigo/ui";

type Profile = Pick<AdmigoAppProps, "basePath" | "brand" | "document" | "i18n" | "pages"> & {
  readonly navigation?: NonNullable<AdmigoAppProps["display"]>["navigation"];
};

const flow: Profile = {
  basePath: "/",
  brand: { name: "Flow" },
  document: { favicon: "/flow/favicon.svg" },
  i18n: { defaultLocale: "pl", locales: ["pl", "en"] },
  navigation: [{ label: "Flow", items: ["flow-cards", "flow-clients", "flow-documents"] }],
  pages: [{ path: "/", element: <FlowOverview /> }],
};
const main: Profile = { basePath: "/", brand: { name: "Admin" } };
const { navigation, ...profile } = location.hostname === "flow.example.com" ? flow : main;

<AdmigoApp admin={admin} auth={auth} {...profile} display={{ navigation }} />;
```

Serve the same `dist/` on both hosts (a single static deploy with both domains, or
two vhosts pointing at it); keep the SPA fallback to `index.html` on each. When a
host shows a subset, still restrict it with roles (`access`, `roles` on pages and
groups) and in the backend: a profile only shapes the interface. Sign-in with a
cookie session needs the API to accept both origins (CORS and the cookie domain);
token sign-in through a backend redirect needs the backend to send each host back to
its own `/sign-in/callback`.

### Interface language

`i18n.locales` lists the interface languages; with more than one, the account
menu offers a language switch (native names, the current one checked). The choice
is remembered in the browser and wins over `i18n.locale`, which stays the default
for a host or environment. The page `lang` follows it unless the admin is
`embedded`. Only English ships with the package: give every other language its
catalog in `i18n.overrides["pl"].admigo` (and your own strings in `.app`); keys a
catalog leaves out fall back to the default locale. `useUiLocale()` returns
`{ locale, locales, setLocale }` for a switch of your own.

```tsx
<AdmigoApp
  admin={admin}
  i18n={{
    defaultLocale: "en",
    locales: ["en", "pl"],
    locale: location.hostname.startsWith("flow.") ? "pl" : "en",
    overrides: { pl: { admigo: polish } },
  }}
/>
```

A strict Content-Security-Policy (`default-src 'self'` without `'unsafe-eval'`)
accepts the admin's build once two things hold. Switch Zod to jitless in the first
module the entry imports, before any schema is built, and keep Vite from inlining
fonts as `data:` URLs (`build.assetsInlineLimit: 0`). Admins made by `admigo init`
do both:

```ts
import { config } from "zod";

config({ jitless: true });
```

## Layout

The browser tab names the page most specific first (`#489 · Orders · Store`).
`document={{ separator, suffix, favicon, template }}` on `AdmigoApp` tunes it;
`template: "{page} · Admin — Store"` puts the page into your own wording, and
`{brand}` reads the brand name. The sign-in page follows the same template.
The breadcrumbs start with the brand (or the current tenant); `rootCrumb: false`
starts them at the list instead (`Handbooks / Sources / Source #15`), and the
brand stays in the sidebar and the browser tab. The last crumb of a list shows
the list's count; `crumbCount: false` leaves it out, so a list reads `Clients`
and a record `Clients / Acme GmbH`.

The shell is your code. Compose building blocks in `src/app/layout.tsx` and pass
the component to `AdmigoApp`; without it the sidebar layout is used. Search (⌘K),
shortcuts (?), the theme switch, the account menu and About on the Admigo mark
work in every composition.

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

<AdmigoApp admin={admin} layout={Layout} />;
```

- Sidebar with sections: `<Sidebar />` next to `<Main>`.
- Icon rail with a section panel and workspace switcher: `<IconRail />` and `<SectionPanel />`;
  each rail item has a caption under its icon, `<IconRail captions={false} />` shows icons only.
- Top bar for small admins: `<TopBar />` above `<Main>`, with a `<Header>` holding
  `<NavTrigger />`, `<Crumbs />` and `<HeaderActions />`.

Every part works with defaults and opens up in layers: slots (`Sidebar`
`header`, `footer` and `children`; `IconRail` `header`, `footer` and extra
`children`; `TopBar` `start`, `children` and `end`; `Header` children), options
(`Navigation` `section` and custom `links` with icon and badge; a link without an icon gets a link icon, and a link to another site opens in a new tab with a ↗ mark, `AccountMenu`
`items`), `className` on every part with stable `data-slot` names, a controlled
`Shell` (`collapsed`, `defaultCollapsed`, `onCollapsedChange`) and hooks for your
own parts: `useShell` (search, shortcuts, About, collapse, section),
`useNavigation`, `useTheme` and `useWorkspace`.

```tsx
<Shell>
  <Sidebar
    header={<MyLogo />}
    footer={<AccountMenu items={[{ label: "Billing", href: "/billing" }]} />}
  >
    <Navigation links={[{ label: "Help", href: "https://help.example.com", icon: <HelpIcon /> }]} />
  </Sidebar>
  <Main>
    <Header />
    {children}
  </Main>
</Shell>
```

Parts for your own bars: `Navigation`, `NavMenus`, `WorkspaceSwitcher`, `Header`,
`HeaderTools`, `SearchButton`, `ThemeSwitch`, `ShortcutsButton`, `AccountMenu` and
`AdmigoBadge`. `AccountMenu`'s card shows the user's name over their email or
role; when the session has neither, it shows the name alone as a one-line
32px row and carries `data-name-only`, which `admigo check ui` reads as a
complete card. Set the same attribute on your own user card in that case, and
size it as a one-line control. `@admigo/ui/catalog` lists every block with a usage snippet;
`admigo components` prints it.

## Theme

The look lives in your stylesheet, not in props. Import a `theme.css` after the
package styles; `admigo init` and `admigo theme` write it from a preset (Harbor,
Linen, Graphite, Field, Plum) and keep your rules outside the `admigo-theme` layer.

```css
@layer admigo, admigo-theme;
@import "@admigo/ui/fonts/inter.css";

@layer admigo-theme {
  :root {
    --admigo-accent: oklch(0.55 0.24 286);
    --admigo-font-sans: "Inter Variable", ui-sans-serif, system-ui, sans-serif;
  }
}
```

| Property                                                                       | Meaning                                                                                                                                                                                       |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--admigo-accent`, `--admigo-accent-dark`                                      | Accent color; hover, pressed, selection, the focus ring and the hue of the first chart series derive from it. The dark accent derives from the light one unless set.                          |
| `--admigo-on-accent`, `--admigo-on-accent-dark`                                | Text on accent fills.                                                                                                                                                                         |
| `--admigo-neutral-hue`, `--admigo-neutral-chroma`                              | Tint of grays: chroma 0 is neutral; hue 262 cool, 75 warm, 150 olive, 320 mauve.                                                                                                              |
| `--admigo-font-sans`, `--admigo-font-mono`                                     | Font stacks. Golos Text and JetBrains Mono are bundled; Inter, Geist, IBM Plex Sans, Manrope, Onest, Geist Mono and IBM Plex Mono load from `@admigo/ui/fonts/<name>.css` only when imported. |
| `--admigo-radius`                                                              | Base corner radius; the scale steps derive from it.                                                                                                                                           |
| `--admigo-surface-inset`, `--admigo-surface-border`, `--admigo-surface-shadow` | 0 or 1: flat hairlines (0 0 0), bordered panel (1 1 0) or elevated panel (1 0 1).                                                                                                             |
| `--admigo-sidebar-tint`, `--admigo-sidebar-invert`                             | Navigation surface: plain (0 0), tinted with the accent (1 0) or inverted dark (0 1).                                                                                                         |
| `--admigo-nav-accent`                                                          | Current navigation item: neutral fill (0) or a soft accent fill with accent text (1); tokens `chrome-active` and `chrome-active-text`.                                                        |
| `--admigo-chart-hue-3` … `--admigo-chart-hue-5`                                | Hues of the extra chart series.                                                                                                                                                               |
| `--admigo-icon-stroke`                                                         | Icon stroke width.                                                                                                                                                                            |

Light and dark are both offered with a switch in the header by default. Pin
one with `colorScheme` on `AdmigoApp`: `"light"` or `"dark"` keeps that scheme,
`"system"` follows the device. A pinned app hides the header switch and the ⌘K
theme action and ignores a stored choice. To drop only the header switch, render
`<Header themeSwitch={false} />` in your layout.

`@admigo/ui/theme` exports the presets, `updateThemeCss` and `checkThemeCss`,
which resolves a theme file in light and dark and reports contrast failures with
suggested values.

## Formats and time zone

Numbers and dates follow each user's browser. Pass `format` to `AdmigoApp` to
fix them for everyone: `locale` for numbers and money, `date` and `dateTime`
patterns such as `dd.MM.yyyy`, `hour12`, `currency`, `currencyDisplay`,
`numberGrouping` and `timeZone`. Date inputs show and read the same pattern,
month names included: with `date: "MMM d, yyyy"` a date input shows
"Nov 22, 2027" and still accepts typed digits.

```tsx
<AdmigoApp admin={admin} format={{ locale: "pl-PL", timeZone: "Europe/Warsaw" }} />
```

`timeZone` is the business zone, the one you read your payments and reports
in. Every date and time cell, fact, input, date picker, filter and chart axis
shows it, calendar, timeline, feed and chart views lay out their days and hours
in it, and dashboard periods start and end at its midnight ("Today", "This
month") while queries go out as UTC instants. When it differs from a user's own
zone, datetime column headers name it in their tooltip and the period control
says which zone its days are in.

Per-day numbers (calendar day counts, dashboard series, `MetricsBand` tiles,
`KeyNumbers` trends and `useAggregate` day, week and month buckets) follow the
same zone. When a `datetime` field is grouped, the resource reports
`capabilities().hourBuckets` and the request names both a lower bound and a
range of at most 93 days (an open range ends now), the admin asks for `hour`
buckets and adds them into days, Monday weeks and months in `timeZone`. Counts
and sums add, minimums and maximums keep the extreme, and averages divide hourly
sums by hourly counts. In a zone whose offset is not a whole hour, an hour that
straddles midnight counts toward the day holding most of it (the later day on an
exact half). Anything else (no hour buckets, a `date` field, an unbounded or
longer range, or a backend that refuses hours for that field) keeps the
backend's own day buckets.

Date and datetime list filters whose backend takes both bounds (`gte` and
`lt`) offer "is within": Today, Yesterday, This week, Last 7, 30 and 90 days,
This month, Last month, This year or a custom range of days. The rolling ranges
run through the end of today, like the dashboard period. A field override
`filterPeriods: ["today", "7d", "month"]` keeps only the presets that make sense
for that field (`today`, `yesterday`, `week`, `7d`, `30d`, `90d`, `month`,
`last_month`, `year`), in this order; Custom always stays. The choice expands to two bounds at
business-zone midnight when the list is read, so the backend needs nothing new,
and comes back as one chip. A named preset stays named in the address
(`?f.created_at.within=week`), so a saved link reads "this week" next week too;
a custom range keeps its two dates.

## Pages shaped by the data

Every list page opens as a table, except where the work is clearly different:
titled assets with a position and a status open on a map, untitled events in a
feed with a reading pane, dated plans on a timeline, workflow records with an
assignee on a board and titled image items in a gallery. The view bar switches
to every other view that fits, such as a map for places and point logs, a
directory for people, a compact list for lookups, a calendar or a chart. A
board is offered only for an editable lifecycle field (status, state, stage)
with at most eight values. Pin a view or a record layout per resource with
`display`; `display.board` only picks the field a board groups by:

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
`directory`, `lookup`, `chart`, `settings`. Record layouts: `standard`,
`document`, `profile`, `ticket`, `asset`.

`display.statuses` colors enum and boolean values by `<resource>.<field>`
(`{ shipped: { glyph: "check", hue: "green" } }`). Values without an entry read
as plain text, so `"accounts.is_sandbox": { true: { glyph: "filled", hue:
"amber" } }` badges only the sandbox rows of a flag labeled with `enumLabels`.

The `settings` view is for a fixed set of rows that people tune in place, such
as one price per feature per brand. Each row is an inline form with its own
Save, and Remove when the resource can delete. The rows fill the content width:
every field gets a column (short codes narrow, names wide, switches as wide as
the switch), one sticky header row names the columns above all rows, every
control of a row sits on one center line and Save and Remove are pinned to the
right. Where the columns do not fit, as on a phone, each row stacks with its
own labels. A short code field with a fixed set of values, such as a currency,
is a select, and a character counter shows only while the field has focus or
is close to its limit. `display.scopes` names the field
that scopes the rows and its default; its values become tabs without "All", and
the last tab picked is remembered per browser. Add opens a new row prefilled with
the current scope. Rows that must always exist are the API's job; an empty scope
shows a short note.

```tsx
<AdmigoApp
  admin={admin}
  display={{
    views: { prices: "settings" },
    scopes: { prices: { field: "brand", default: "north" } },
  }}
/>
```

Add sections to a generated record page, or draw a field's section yourself,
with `display.sections`. `add` takes `{ id, title?, render, after?, before?,
column? }` and places the section after (or `before`) the named field's
section, such as a "Question" slot `before: "output"` so it reads above the
generated "Answer", or at the end of the
main column, or in the side column next to the record's details with
`column: "side"`. When nothing is left for the side column (every field sits
in the header, the facts or a slot, and no relation, contact or metadata
shows), the page leaves it out and the main column takes the full width.
Leave `title` out when the rendered block brings its own
heading, such as a `RecordList` or an `OperationSection`; `replace` maps a
field to a render function. Both receive `{ resource, id,
record }`, and a replacement also gets `field` and `value`.

An `add` section may list `fields: ["feedback_detail.reason", "feedback_detail.comment"]`
in place of `render`: those values, dotted paths included, as facts. An entry
`{ label: "Answers", fields: ["answers_enabled", "answers_retrieval"] }` shows
several values side by side under one label, and the fields a section shows
leave the Details list.

A long field reads better clamped or folded. In `display.fields.<resource>`,
`clamp: { chars }` (or `{ lines }`) shortens its prose with "Show more" (or
your own `more` label, such as "Show full description") and "Show less", and
`collapsed: "Show raw context"` folds the field's section behind that toggle.
A translated prose field (`description` or `descriptions` keyed by locale, or
any translated long text) gets its own section in the main column, in the
content locale with chips for the others, and takes the same `clamp`:

```tsx
display={{
  fields: {
    products: { description: { clamp: { chars: 420, more: "Show full description" } } },
    answers: { context: { collapsed: "Show raw context" } },
  },
}}
```

An `add` section shows only while its `visibleWhen` rule holds on the record
(the same rules as `disabledWhen`), and its `title` may be a function of
`{ resource, id, record }` that returns the heading or `false` for none.
`description` adds a line under the heading (a function of the same context
writes it from the record, such as "Ready for review · 2 open warnings"),
`icon` sits before it and
`tone: "attention"` draws the section as a warning panel, for a blocker that
only some records have (`danger` and `positive` draw it red or green); `tone`
may also be a function of the context that returns a tone or `undefined`.
`actions` (a node or a function of the same context)
sits at the end of the heading, such as a keyboard hint made with `Kbd` or a
button. A replacement is skipped for an empty value unless it
is `{ render, whenEmpty: true }`, so it can say "Chapters appear here once
preparation finishes.", and the same object takes a `tone` (or `({ record,
value }) => tone`), so a "Passages" replacement turns `danger` while some clips
failed:

```tsx
<AdmigoApp
  admin={admin}
  display={{
    sections: {
      products: { replace: { specs: ({ value }) => <SpecsOutline specs={value} /> } },
      sources: {
        add: [
          { id: "probe", title: "Search probe", render: ({ id }) => <Probe id={id} /> },
          {
            id: "blockers",
            title: "Blocked",
            description: "Resolve these before publishing.",
            tone: "attention",
            visibleWhen: { field: "blocked", op: "eq", value: true },
            render: ({ record }) => <Blockers source={record} />,
          },
        ],
        replace: {
          chapters: { whenEmpty: true, render: ({ value }) => <Chapters value={value} /> },
        },
      },
    },
  }}
/>
```

An `add` section may list `counts` in place of `render`: a compact list of how
many records of other resources match this record, each row with an optional
icon, a skeleton while it counts, a muted zero and a link to the list filtered
the same way (or to `href`, or a `to: { resource, id, tab }` target such as a tab
of this record). `filters` are `eq` filters whose values are templates of the
record. A row of something the record already carries, such as a nested read
that is not a listable resource, takes `count` instead of `resource`: a record
path (a list counts its items, a number shows as it is) or `(record) => number`,
with `to` for its link, as in `{ label: "Price lists", count: "price_lists",
to: { resource: "products", id: "{slug}", tab: "prices" } }`. `RelatedCounts`
renders the same list on a custom page:

```tsx
display={{
  sections: {
    products: {
      add: [
        {
          id: "activity",
          title: "Content and activity",
          column: "side",
          counts: [
            { label: "Guides", icon: <HugeiconsIcon icon={Book02Icon} />, resource: "guides", filters: { product_id: "{id}" } },
            { label: "Handbooks", resource: "sources", filters: { product: "{slug}" }, to: { resource: "products", id: "{slug}", tab: "handbooks" } },
          ],
        },
      ],
    },
  },
}}

<RelatedCounts record={product} items={[{ label: "Requests", resource: "requests", filters: { product_slug: "{slug}" } }]} />
```

A `fields` slot takes `labels: false` (values without their labels, kept for
screen readers), `collapsed: "Show raw context"` (all its fields behind one
toggle) and `tone: [{ when, tone }]` (the first rule that holds tones the
panel). A field of the slot with `display.fields.<resource>.<field>.as:
"quote"` reads as an unlabeled quote under the other values (a buyer's
comment under the rating and reason), and is left out while empty. A string `description` on any slot is a template over the record and
is left out while a value in it is empty (`"Outcome: {answer.outcome|humanize}"`);
`display.fields.<resource>.<field>.description` words a generated text section
the same way. Fields a slot or `records.<resource>.header` shows leave Details,
and an object or relation whose nested paths a slot names (`question.content`)
loses its generated section, its side card and its Details row.
A related thread takes `display.threads["<resource>.<relation>"].description`
for the line under its title. A `filter` tile of a metrics band takes `zero:
"All funded"`, shown in place of a zero count, or `zero: { text: "All funded",
tone: "success" }` to show it as a tone badge in the tiles and on the line. Its
`when` rule reads the loaded rows as `$rows` and keeps the copy only while it
holds (`when: { all: [{ field: "$rows", op: "some", where: { field: "status",
op: "eq", value: "ok" } }, { not: { field: "$rows", op: "some", where: { field:
"status", op: "eq", value: "error" } } }] }`); otherwise the line leaves the
item out and the tile shows the 0. `display.lists.<resource>.metricsLayout:
"line"` (or `<MetricsBand layout="line" />`) starts the band as one summary line
("Services 11 · Low 1 · Failing 1") that people can still expand; on that line
a filter tile with nothing to show says its `zero` copy or is left out. A tile's
`line` words its item on that line as a template: `{count}` (or `{value}` for a
sum) is the formatted number, and an object picks the plural form
(`line: { one: "{count} service", other: "{count} services" }`). A filter tile
with a `tone` (`"info"`, `"success"`, `"warning"`, `"error"`, as on `meta` tiles)
shows a nonzero count as a tone badge on the line ("1 low", "1 failing") and
tints its number in the tiles.

A filter tile counts with a rule when its count is not a backend filter, such
as an element match over a nested list. `where` counts the rows the band has
loaded (the whole list for `listing.paginated: false`, otherwise the page, and
the tile says so) that the rule holds for, while `filters` stay the list the
tile opens. `hint` words the line under the number as a template of `{count}`
and the named `counts`, each a rule over the same rows. `each: "<enum field>"`
repeats the tile for every value of that field and fills `{value}` (the raw
value when it stands alone) and `{label}` anywhere in it, so one entry gives a
tile per store channel:

```tsx
const listing = (state: string) =>
  ({
    field: "listings",
    op: "some",
    where: {
      all: [
        { field: "channel", op: "eq", value: "{value}" },
        { field: "state", op: "eq", value: state },
      ],
    },
  }) as const;

<AdmigoApp
  admin={admin}
  display={{
    metrics: {
      stores: [
        {
          kind: "filter",
          each: "channel",
          label: "{label}",
          filters: [{ field: "channel", op: "eq", value: "{value}" }],
          where: listing("live"),
          hint: "{paused} paused · {listed} listed",
          counts: {
            paused: listing("paused"),
            listed: {
              field: "listings",
              op: "some",
              where: { field: "channel", op: "eq", value: "{value}" },
            },
          },
        },
      ],
    },
  }}
/>;
```

A named count called `value` or `label` would be filled by `each`, so name them
otherwise.

Group a record page into named tabs with `display.records.<resource>.tabs`.
Each tab has an `id` (written to `?tab=`, and a `?tab=` link opens the page on
that tab at the top; the first tab keeps the bare URL), a
`label`, `items` and an optional `count`. An item names a field section, an
`add` section, a `reads` operation or a related list; the first tab also shows
everything no tab lists, so nothing drops off the page. A tab with one related
list counts its records; otherwise `count` is a record field path or a function
of the record, and `count: false` leaves the tab label bare. An item may also
preview a related list: `{ relation: "orders", limit: 6, more: { label: "All
orders", tab: "orders" } }` shows its first six rows with a button that opens
the named tab, with the relation's `columns` or its own `columns: ["product",
"started_at"]`. An `add` section takes the same `more: { label: "Library", tab:
"library" }` for a summary panel on the overview that opens its full tab
(counts of a user's library), and `{ id, label, tabs: [{ id, label, items }] }` groups items
into tabs of their own inside the tab (a billing history with Subscriptions,
Purchases and Events). `shape` still picks the header, and `"profile"` keeps the
avatar and contact buttons:

```tsx
<AdmigoApp
  admin={admin}
  display={{
    records: {
      products: {
        tabs: [
          { id: "overview", label: "Overview" },
          { id: "handbooks", label: "Handbooks", items: ["handbooks"], count: "sources_count" },
          { id: "versions", label: "Price lists", items: ["products.priceLists"] },
          { id: "guides", label: "Guides", items: ["guides"] },
        ],
      },
    },
  }}
/>
```

An unknown item name stops the page with an error that names it.

`display.records.<resource>.peek` replaces the body of the record peek, the
panel a list row or gallery card opens, with your own component built from the
public blocks (a picture viewer with its facts and copy buttons, say). It gets
`{ resource, id, record, position, total, previous, next }`; the peek keeps its
header, close and open-page buttons and J/K, loads the record and shows its
loading and error states. `previous` and `next` are missing at the ends of the
list, and `useShortcut` binds more keys to them:

```tsx
function PicturePeek({ record, position, total, previous, next }: RecordPeekContentProps) {
  useShortcut("ArrowLeft", () => previous?.(), { label: "Previous picture" });
  useShortcut("ArrowRight", () => next?.(), { label: "Next picture" });
  return (
    <Stack gap="md">
      <Text tone="muted">{`${position} of ${total}`}</Text>
      <CopyButton value={String(record.path)} label="Copy path" />
      <Facts items={[{ label: "Vehicle id", value: String(record.vehicle_id) }]} />
    </Stack>
  );
}

<AdmigoApp admin={admin} display={{ records: { pictures: { peek: PicturePeek } } }} />;
```

The same entry composes the record header. `header` lists fields shown in the
title line, each as a status badge when `display.statuses` styles it and as
its value otherwise; an item may be `{ field, when }` to show only while a rule
holds, `{ field, prefix: "Joined" }` to word its value and `{ field, as:
"badge", tone: "positive" }` to show the value as a tag in that tone, its text
kept as it is (`Live: revision 2`) and enums by their labels. The line reads as the
record's subtitle (`email · Verified · Joined 3 days ago · #42`); for a value
built from nested paths (`Revision {revision.number}`) add a derived field with
a `template` and list it, and title a record from nested values the same way
with `titleField`. `facts` lists the facts under the title in order (the fields it leaves
out move to the details); a dotted path such as `"attempt.status"` reads a
field of an embedded object, record or variant with that field's label and
enum labels. A field holding a flat object of plain values and no declared
sub-fields (`characteristics: { "Primary finish": "Solid oak", Capacity: 48210 }`)
shows as label and value rows on the record page and in its peek, with labels
from its keys; an object holding nested objects or lists keeps the JSON viewer. A fact or section field with an empty value is left out unless
its field has an `emptyText` (a dotted override such as
`"attempt.feedback": { emptyText: "—" }` for a nested one), which it then shows. A path through a belongs-to field reads the related record when
the embedded value does not carry it, so `header: ["source.status"]` or
`facts: ["source.product"]` on a revision shows its source's status badge and product
without a custom section. A related record shown as a fact or header value
links to its record page. `numbers` replaces the key numbers band with your own
tiles: `{ label, relation }` counts a related list and `{ label, field }` shows
a record value, dotted paths included, through the field's formatter (enum
labels, status badges, money). `title: "{product.name} · {kind|label}"` titles the
record page, its peek and its crumb with a template over the record (or a
function of it) while list rows keep the resource's title field; empty parts
drop out and an empty result falls back to the usual title. `documentTitle`
names the browser tab
(`"Handbook"`, or a function of the record) instead of the record title, and
`crumbs: (record) => [{ label: "Handbooks" }, { resource: "sources" }, { label:
"Source" }]` sets the whole breadcrumb trail with the same crumbs as
`usePageCrumbs`, the last one being the page. While the record loads, the page
shows a placeholder with its title, facts, tabs and rail; `loading: { columns:
["4.5rem", "1.15fr", "1fr"] }` lays the placeholder body out in the page's own
columns instead (a page rail, a scan and a review panel), one column on phones.
When the read fails, `errorMessages` words it like `ErrorState` `messages`:
`{ server: { title: "Couldn't load this handbook", description: "Try again in
a minute." } }`, by kind or under `default`, and `errorVariant: "alert"` shows it
as an inline red alert with Retry at the top of the page instead of the centered
page state:

```tsx
<AdmigoApp
  admin={admin}
  display={{
    records: {
      products: {
        header: [
          "slug",
          "readiness",
          { field: "base_product", when: { field: "is_accessory", op: "eq", value: true } },
        ],
        facts: ["seats", "assembly_time", "weight", "catalog_rating"],
      },
      users: {
        numbers: [
          { label: "Plan", field: "billing.plan" },
          { label: "Groups", relation: "customer-groups" },
        ],
      },
    },
  }}
/>
```

`display.forms.<resource>.aside: ({ values, record }) => node` puts context
beside the create or edit form, such as the evidence a guide cites: a sticky
340px column at the side from 1100px, below the form on smaller screens; it
follows the unsaved values and gets the record being edited (`undefined` on
create).

A form can preview its unsaved values with `display.forms.<resource>.preview`:
either `render(values)` for your own preview (a notification as it will be sent)
or `{ resource, filters: (values) => filters }` for the records the values
would match (group members by the group's rules). The preview shows below the
form fields, follows each change and hides while the form has errors or the
function returns nothing:

```tsx
display={{
  forms: {
    user_groups: {
      preview: {
        title: "Members",
        resource: "users",
        filters: (values) =>
          values.country ? [{ field: "country", op: "eq", value: values.country }] : undefined,
      },
    },
  },
}}
```

Forms follow the field rules as people type: `visibleWhen` hides a field (and a
section whose fields are all hidden), `disabledWhen` locks it, `descriptionWhen`
swaps its help text, `placeholderWhen` its placeholder and `constraintsWhen`
tightens its bounds; `requiredWhen` makes it required and drops its Optional
mark while the rule holds. These rules can also read the option chosen in a
`oneOf` group as `$choice.<group label>`, so `placeholderWhen: [{ when: {
field: "$choice.Input method", op: "eq", value: "Publisher URL" }, text: "Select
publisher registry" }]` words the registry picker per input method (relation
pickers and closed selects show the placeholder instead of "Choose…", and an
optional select whose value is empty, `null` or `""`, shows its `emptyText`) and `requiredWhen` with the
same rule requires it as soon as that method is chosen; `admigo validate`
accepts `$choice` paths. Rules can read the
record a relation field picked through `$picked.<field>.<path>`, and
`display.forms.<resource>.notices` shows alerts while a rule holds:

```tsx
display={{
  forms: {
    sources: {
      notices: [
        {
          when: { field: "$picked.registry_id.blocked", op: "eq", value: true },
          title: "This registry is blocked",
          body: "Add a legal basis to use it.",
          tone: "warning",
          blocksSubmit: true,
        },
      ],
    },
  },
}}
```

`blocksSubmit` keeps Save disabled while the notice shows. The picked record is
the row the picker chose; when the target has no single-record read (a list-only
resource) or the relation is keyed by `relation.key`, a value set earlier is
found by listing the target, filtered by the key when that field filters.

Set `display.forms.<resource>.autosave` to `true` to save each changed field of
an edit form as soon as it loses focus, with a partial update; a refused value
goes back to the saved one and shows the server's message.

`display.forms.<resource>.create` picks where New creates: `"dialog"` over the
list with every field (the list stays in place) or `"page"`; by default forms of up
to three fields open in a dialog and larger ones on their own page. The create
and edit dialogs lay the form out as the page does: `layout: "steps"` tabs,
declared `sections` under their headings, `oneOf` choices and notices.

`display.forms.<resource>.sections` groups fields under your own headings, in
order, after the automatic sections of the remaining fields:
`sections: [{ title: "Rush", fields: ["rush_price", "rush_label"] }]`. An
inner array lays its fields side by side on one line, stacked on a phone:
`fields: [["rush_price", "rush_label"], "notes"]`. Leave out `title` to only
pair fields (`{ fields: [["starts_on", "ends_on"]] }`): it draws no heading,
and no divider from an untitled section before it; and add `description: "Applied from the next billing
period."` to show a line under the heading that also describes the section to
screen readers. A section that holds one field labeled like the section
itself hides that field's visible label; the label stays the input's
accessible name. Operation forms take the same shape in `form.sections`.
A page form sizes each field to what it holds (amounts, numbers and dates
short, emails medium, text wide) once the form is at least 560px wide; a
narrower form, as on a phone, runs every field across its width.

Resource routes use kebab-case slugs of the resource names, so `activity_log`
lives at `/activity-log` and the raw name redirects there. Set
`display.slugs`, for example `{ activity_log: "events" }`, to pick your own.

### Record notices

`display.records.<resource>.notices` shows a callout on the record page and
peek while a rule holds on the record, the record counterpart of list
`display.banners`:

```tsx
display={{
  records: {
    guides: {
      notices: [
        {
          when: { field: "generation_status", op: "eq", value: "failed" },
          tone: "error",
          title: "Generation failed",
          body: "{generation_error}",
          action: "guides.generate",
        },
        { when: { field: "deleted_at", op: "notEmpty" }, tone: "info", title: "Deleted {deleted_at}" },
      ],
    },
  },
}}
```

A notice with `from: "created"` reads its rule from the answer of the create
that opened the record instead, once: `{ from: "created", when: { field:
"welcomeSent", op: "eq", value: false }, title: "The welcome message
wasn't sent", action: "resendWelcome", actionLabel: "Send again" }` shows after a
create whose answer says the side effect failed, and not again on reload.
`actionLabel` names the notice button.

`title` and `body` are templates of the record (a notice whose title cannot be
filled is left out), `tone` is `info`, `success`, `warning` (the default) or
`error`, and `action` names the operation of one of the record's actions,
which shows as a button in the notice with the action's confirm, form and
permissions. Each notice carries `data-slot="record-notice"` and `data-tone`.

A notice's `when`, like the `when` of a header item, can read a related
record the record only points at: `{ field: "id", op: "eq", valueField:
"source.published_revision_id" }` loads the revision's source and holds while
this revision is the live one, so a "Live" badge or notice needs no custom
section.

### Record action bar

`display.records.<resource>.actionBar` moves a record page's actions from the
header into a bar along the bottom of the page that stays in view while the
record scrolls, for records people decide on (approve, reject, publish):

```tsx
display={{
  records: {
    reviews: {
      actionBar: { status: "{blocker_count} blockers before publishing · revision {revision}" },
    },
  },
}}
```

`status` is a template of the record or `(record) => ReactNode`, shown at the
start of the bar. The record's first three detail actions show as buttons
(the first as the primary one, at the end), the rest stay in the More menu
with Edit, copy and delete. `actions` picks the buttons and their order instead,
each by operation id, variant label or `menu` name, and `primary` names the
filled one (the last listed by default): `actionBar: { actions: ["Reject",
"Approve for correction review", "Approve and publish"], primary: "Approve and
publish" }`. An entry written `{ action: "Approve and publish", shortLabel:
"Publish" }` shows the short label on phones, so the decisions fit one row,
and `{ action: "Suspend", tone: "danger" }` draws a button that takes something
away in the danger tone (the primary one keeps its fill unless it has a tone).
`menu: [{ label: "Processing", items: ["Reprocess page {$page.page}", "Recompile"] },
{ items: ["Disable source"] }]` orders the More menu in groups, each under its
label and after a separator, with the actions it does not list at the end, and
`copyItems: false` leaves out Copy link and Copy ID.
Without a bar, `headerActions` takes the same `actions`, `primary`, `menu` and
`copyItems` for the record header: `headerActions: { actions: ["Resend invite",
"Suspend", "Activate"], copyItems: false }` shows those detail actions as
header buttons in that order (each still follows its `visibleWhen`, so
"Resend invite" shows only while the invite is pending, and only one of
Suspend and Activate shows), beside the resource links ("Audit log"), and the
More menu is left out when nothing remains in it. With an `actionBar`, the bar
wins.
`feedback: "bar"` shows why a bar action failed inside the bar, under the
status, with the reload button its `errors` copy offers, instead of in its
confirm dialog or a toast; an input form keeps its errors next to its fields.
`RecordLayout feedback={{ target: ref, actions: ["Recompile page {$page.page}…"] }}`
shows the outcome of the named record actions (operation id, label or variant
label, from the header, the bar or the More menu) inside the element `ref`
points at, as an `ActionFeedback` line: the success (its `successMessage`, such
as "Recompile of page {$page.page} queued.") instead of a toast, and a failure
once no dialog shows it. Without `actions` every record action reports there.
Resource links stay in the header. A custom page that holds state
the actions need, such as the page of a document people look at, passes it as
`RecordLayout actionInput={{ page }}`; an action's `input` reads it as
`$page.page`, and a label such as `"Reprocess page {$page.page}"` fills it in:

```tsx
<RecordLayout resource="reviews" id={id} actionInput={{ page }} header={<PagePicker />} />
```

`actions` puts a page's own control beside the record title, before the
record's links and actions (and in the header while the actions sit in the
bar), such as a button that fetches a signed link; `actionsPlacement="after-links"`
puts it after the resource links instead:

```tsx
<RecordLayout
  resource="reviews"
  id={id}
  actions={
    <ActionButton
      operation="assets.grant"
      input={{ path: { asset } }}
      open={{ path: "data.url", label: "Open original PDF" }}
    />
  }
/>
```

An operation of a nested resource, such as recompiling one page of a revision
(`/sources/{source}/revisions/{revision}/pages/{page}/recompile`), joins the
record's actions when its override names the record's resource; `input` fills
each path param from the record or the page, so nothing is asked by hand:

```ts
operations: {
  "pages.recompile": {
    resource: "revisions",
    scope: "member",
    placement: ["menu"],
    label: "Recompile page {$page.page}…",
    input: { source: "$record.source.id", revision: "$record.id", page: "$page.page" },
  },
}
```

### Message threads

A list of objects that reads like messages (a role, sender or author and a
content, body or text, with a time or a position) shows as a conversation on
the record page: each message in order with its speaker, time, full text and
photos, grouped by day across days. A related list whose records read like
messages shows the same way instead of a table: its latest messages, with Load
earlier above them for older pages (whether the API lists oldest or newest
first). When the speaker is an enum, our side (`assistant`, `agent`, `bot`,
`system`, `tool` and the like) sits at the end and the people it answers at the
start, and `system` and `tool` messages read muted (`data-quiet`).
`display.threads` tunes a thread, keyed by `<resource>.<field>` for such a list
or by `<resource>.<relation>` for a related list; `"<resource>.<relation>":
false` keeps the table:

```tsx
display={{
  threads: {
    "conversations.messages": {
      align: { by: "role", end: "user" },
      badges: [
        { when: { field: "general_knowledge", op: "eq", value: true }, label: "General knowledge" },
        { when: { field: "photo_count", op: "gt", value: 0 }, label: "{photo_count} photos" },
        { when: { field: "attempt.status", op: "neq", value: "completed" }, field: "attempt.status" },
      ],
      meta: ["attempt.model", "attempt.latency_ms", "attempt.cost_usd"],
      link: { label: "Review attempt", to: { resource: "attempts", id: "{attempt.id}" } },
    },
    "attempts.history": { align: { by: "role", end: "user" }, pageSize: 10 },
  },
}}
```

`align` sets messages apart in bubbles: those whose `by` path holds an `end`
value (one or a list) sit at the end side, the rest at the start. `badges` mark
a message while their `when` rule holds, with a `label` template or the
formatted value at a `field` path; a status value takes its tone from
`display.statuses` keyed by the list field and the path
(`"conversations.messages.attempt.status"`, or `"attempts.status"` for a related
thread). `meta` lists paths shown in one line under the message, each written
by its field's format (a nested override such as `"messages.attempt.cost_usd":
{ money: { scale: "decimal", currency: "USD", fractionDigits: 4 } }` or
`"messages.attempt.latency_ms": { format: "duration", unit: "ms" }`), empty ones
left out; an entry with braces is a template over the message
(`"{attempt.input_tokens} in / {attempt.output_tokens} out"`), left out while a
value in it is empty, and `link` (`href` or `to`, with
an optional `when`) adds a link to that line. `items: "citations"` lists a
list field of each message inside its bubble, drawn the way
`display.fields.<resource>.<list>.<items>` says (`"messages.citations": { as:
"numbered", item: { title: "{title}", quote: "{excerpt}" } }`). `pageSize` sets
how many messages a related thread loads at a time (20 by default). Speaker names come from the speaker field's `enumLabels`; rename nested
values with a dotted field override such as `"messages.role"`. Every part
carries a `data-slot` (`message-thread`, `thread-entry` with `data-side`,
`thread-bubble`, `thread-badge`, `thread-meta`, `thread-link`,
`related-thread`, `thread-earlier`).

`Thread` draws any message array the same way on a custom page, such as rows
read with `useEndpoint`: `<Thread rows={rows} fields={fields} />` finds the
speaker, body and time in `fields` (or in a resource's fields with
`resource="messages"`), and takes `align`, `meta`, `badges`, `link`, `plan`
and `className`. `messagePlan(fields)` returns the parts it found, or nothing
when the fields do not read like messages.

```tsx
const messages = useEndpoint("chats.messages", { path: { id }, select: readMessages });
<Thread rows={messages.data ?? []} fields={MESSAGE_FIELDS} meta={["costUsd"]} />;
```

### Status pages

`StatusBoard` is the Status page: a section for every monitor and stats
resource, or the ones `resources` names. `StatusSection` shows one resource the
same way on any page, with its own `title`, `description` (`false` hides the
resource description), `limit`, `heading={false}` to drop its title row (the
title still names the region) and `renderRow(row, def)` for rows of your own.
A board with a `title` over a single resource shows that resource's
description under the title and no second heading:

```tsx
<AdmigoApp
  admin={admin}
  pages={[
    {
      path: "/health",
      label: "Health",
      element: (
        <StatusBoard title="Health" resources={["data-providers", "sources"]}>
          <StatusSection resource="cars" title="Fleet" description={false} />
        </StatusBoard>
      ),
    },
  ]}
/>
```

### Background jobs

An action whose answer is a job (`{ id, status, progress | url }`, alone or under
`job`, `data` or `operation`) shows a progress notification and keeps the action
disabled while the job runs, polling the operation that matches the job's `url`.
Running jobs are kept for the browser tab: after a reload, or when the admin is
opened again in that tab, their progress notifications come back and polling
resumes until each job finishes or fails. A finished job's `message` shows under the
done notification, and an action with `result` (`result: { path:
"job.result.url" }`) shows that value of the final poll answer with Copy, so a
job that prepares a link hands it over when it is ready.

### Operation results

An operation with `result` shows its answer in a dialog with Copy (and Open
for a web address) instead of a done toast, whichever way it runs: a row,
header or More menu action, `ActionButton`, `OperationForm` or `useAction`.
`path` picks the value from the answer, `title` and `description` word the
dialog (templates over `$answer` and `$record`), `copy: false` drops Copy and
`done` renames the close button. For a value shown only once, such as a new
API key, `once: true` adds a warning (`warning: { title, body }`, "Copy it
now. It won’t be shown again." by default) and keeps the dialog open on
Escape or an outside click until Done or the close button. `ActionButton` and
`useAction` take `result` as an option too (`result={false}` turns it off).

```ts
operations: {
  "keys.issue": { result: { path: "data.key", once: true, title: "Key issued" } },
}
```

## Views and record layouts

The views and the record layout behind the built-in pages are exported. Each
takes a resource name and reads data, permissions and saves from the admin, so
it keeps the loading, empty and error states, keyboard support and inline edits
of the built-in pages. Add your own pages with `pages`:

```tsx
import { AdmigoApp, DirectoryView, FeedView, RecordLayout } from "@admigo/ui";

function TeamPage() {
  return (
    <>
      <DirectoryView resource="memberships" />
      <FeedView resource="activity_log" />
    </>
  );
}

<AdmigoApp admin={admin} pages={[{ path: "/team", element: <TeamPage /> }]} />;
```

| Component       | Props                                                                                               | What it does                                                                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `GalleryView`   | `resource`, `query?`, `onOpen?`, `fields?`, `renderCard?`                                           | Image cards with selection, bulk actions and quick title and status edits.                                                                      |
| `DirectoryView` | `resource`, `query?`, `onOpen?`                                                                     | People cards with role change and mail or call links.                                                                                           |
| `FeedView`      | `resource`, `query?`, `onOpen?`                                                                     | Event list with a reading pane, J and K, read marks and replies.                                                                                |
| `LookupView`    | `resource`, `query?`                                                                                | Compact list to add, rename, recolor and delete inline.                                                                                         |
| `ScheduleView`  | `resource`, `mode?`, `query?`, `onOpen?`                                                            | Month calendar or timeline; drag or use the keyboard to reschedule.                                                                             |
| `ChartView`     | `resource`, `query?`, `onOpen?`                                                                     | Series totals, stacked bars per period and the rows below.                                                                                      |
| `TableView`     | `resource`, `query?`, `onOpen?`, `activeId?`, `empty?`                                              | The list table: column fit, sorting, inline edits and server pages, with its own state.                                                         |
| `SettingsView`  | `resource`, `scope?`, `fields?`, `query?`, `scopeValue?`, `onScopeChange?`, `tabs?`                 | Setting rows as inline forms with Save, scope tabs and Add; a page can own the scope and share it between views.                                |
| `RecordLayout`  | `resource`, `id`, `shape?`, `header?`, `actionInput?`, `actions?`, `actionsPlacement?`, `feedback?` | The record page for one record, laid out by its shape; `actions` sit beside the title; `feedback` shows action outcomes in the page's own spot. |

### Gallery cards

A built-in gallery takes its cards from `display.cards.<resource>`, so the
list keeps its toolbar, filter chips, views, pager and peek. Without code,
pick the cover, the badges over it and the facts under the title of the
default card:

```tsx
<AdmigoApp
  admin={admin}
  display={{
    cards: {
      pictures: {
        image: "thumb_url",
        badges: ["source", "warnings"],
        facts: ["years", "editions"],
      },
    },
  }}
/>
```

For bespoke content pass a function instead. It gets the same slot as
`GalleryView`'s `renderCard`: `record`, `id`, `index` (its place among the loaded cards, 0 for the first), `title`, the cover `image`, the
default `facts`, `value(field)` (the field rendered as its cell, with its
format, enum labels and `emptyText`), `open`, `save`, `selected` and
`select`:

```tsx
display={{
  cards: {
    pictures: (card) => (
      <button type="button" onClick={card.open} className="flex flex-col gap-1 text-start">
        <img src={card.image} alt="" className="aspect-4/3 object-contain" />
        <span className="font-medium">{card.title}</span>
        <span className="text-xs text-text-secondary">{card.value("years")}</span>
      </button>
    ),
  },
}}
```

### Lifecycle timeline

A status that moves through ordered stages (an order from placed to delivered, a
card from intake to packing to delivery) can show as a stepper above the record's
facts: every stage in order, filled up to the current one, each dated by the
first move into it. Set `display.fields.<resource>.<field>.timeline` to `true`
for the field's own order, or to `steps` (the values to show, in order),
`historyField` (a list on the record with one entry per move), `toField` and
`atField` (the keys of the value moved to and its time, `to` and `created_at`
by default) and `fallbacks` (a record date per stage for moves the history
lacks; the date's tooltip names the field it came from). A record whose status
is off the steps, such as canceled, shows the bar dimmed:

```tsx
<AdmigoApp
  admin={admin}
  display={{
    fields: {
      orders: {
        stage: {
          timeline: {
            steps: ["placed", "confirmed", "paid", "shipped", "delivered"],
            historyField: "stage_history",
            fallbacks: { confirmed: "dispatch_date", delivered: "delivered_at" },
          },
        },
      },
    },
  }}
/>
```

Place it yourself with `<LifecycleTimeline resource="orders" id={orderId} />`, or
pass `field` and `timeline` to show another field.

### Sections from a member read

Some record data lives behind its own read, such as a price calculator, a
product's sales history or a list of reports for one record. `display.sections`
adds record sections fed by such an operation: `operation`, `render` (`facts`
for an object, `table` for rows, `list` for items), `path` into the answer and
`label`, listed as `display.sections.<resource>.reads` next to the `add` and
`replace` slots above. The record's id fills the operation's path parameter, the section loads
after the record and reloads after every save. A read with nothing in it is left out; `showEmpty: true`
keeps its section with an empty state, worded by `empty: { title, description }`. A field's `peek` shows the same
section in a hover card on that field in tables, cards and facts, loaded only
when it opens; a tap or Enter opens it too:

```tsx
<AdmigoApp
  admin={admin}
  display={{
    sections: {
      orders: {
        reads: [
          {
            operation: "orders.calculate",
            render: "table",
            path: "data.breakdown",
            label: "Price",
          },
          {
            operation: "orders.history",
            render: "table",
            path: "data.sales",
            label: "Earlier orders",
          },
        ],
      },
    },
    fields: {
      orders: { amount: { peek: { operation: "orders.calculate", path: "data.totals" } } },
    },
  }}
/>
```

Fields, labels and value kinds come from the answer: money-like keys show as
money, ISO dates as dates and `_id` keys as links to their records. The same
section goes on your own pages with
`<OperationSection resource="orders" id={orderId} operation="orders.history" render="table" path="data.sales" />`.

When the operation is the list of a relation (the related list of this or
another resource that shares the record's id, such as a user's billing
subscriptions under `GET /billing/accounts/{user}/subscriptions`), the read
shows as that related list instead: the child resource's labels, enum labels,
formats, links, derived fields and empty copy, sortable columns, and server
pages ("Page 2 of 13") once it holds more rows than "View all" loads. `label`
names it, `columns` picks the child's columns and `showEmpty` keeps it when
empty; `render` and `path` are not needed. The relation then leaves the
record's default related lists, so it shows once, where the read puts it.

Rows of a related list under a nested route (`/products/{product}/price-lists`) run
their row actions with both ids: the parent's from the route and the row's own,
so `POST /users/{user}/grants/{grant}/revoke` needs no picker. A child resource
without a record page of its own still edits in place: its update operation
(`PATCH /products/{product}/price-lists/{priceList}`) shows as Edit in the row menu and
opens a dialog prefilled from the row. The lists nested under such a row
(`GET /groups/{group}/products/{product}/people`) show in the same menu under their
relation's label and open in a dialog as a table of that resource. A row keyed
by a record it embeds (`product_summary`, no id of its own) fills the list's path
param from that record (`{product}` from `product_summary.slug` when the param is "The
product slug"); `relations.<name>.param: "product_summary.slug"` names the row field
when the name does not tell. The child's `placement: ["list"]` actions that
take the parent show in the related list's header and read the parent record
as `$parent` in `visibleWhen`, `disabledWhen` (with its `disabledReason` in a
tooltip on the disabled button), copy templates and review values; a review
reads the parent fresh first. Any change to the child's rows (these actions,
row actions, edits and deletes) reloads the parent record and its related
lists, so a header balance or a summary such as "2 of 5 active" follows at
once. In their copy `|money` formats a name the
child resource lacks by the parent's field, so `successMessage: "Credit is
now {$answer.creditMicros|money}"` prints the answered credit as the
parent's money field. `relations.<name>.summary: "{liveTokens} of 5
active"` writes a line under the heading, a template over the parent record.

A record page with nothing below its facts (a plan or a membership, with no
related lists of its own) shows up to two lists of the record it points at
instead ("Tasks · Lucia Moreno"). It does so only for such a bare record: a
record that hides one of its own lists (`relations.revisions.hidden: true` on
a list the record would otherwise show), adds sections or reads of its own
(`display.sections.<resource>.add` or `reads`), or opens on a page of your own
that passes `RecordLayout` a `header` shows what its author placed and borrows
nothing. A borrowed list hides under the page's own resource
(`guides: { relations: { attempts: { hidden: true } } }`), which leaves the
other borrowed lists in place.

A page or a navigation group may name the roles that see it; other signed-in users get the not-found page and do not see the group. Resource and field roles come from `access` in the config (see `@admigo/core` "Roles").

```tsx
<AdmigoApp
  admin={admin}
  pages={[{ path: "/flow", element: <FlowOverview />, label: "Flow", roles: ["admin", "flow"] }]}
  display={{ navigation: [{ label: "Settings", items: ["flow-settings"], roles: ["admin"] }] }}
/>
```

### Site favicons

Site favicons are opt-in. With `display.favicons` set, a value that names a
site shows the site's favicon instead of the colored dot, in cells, chips,
filter options, board columns and legends: a `url` field, a `website`, `url`,
`domain`, `platform`, `source` or `provider` field whose values are URLs or
domains, and a platform word such as `example` (read as `example.com`; generic
words such as `web`, `ios` or `import` are left alone). The icon is 12px, loads
lazily without a referrer, is cached by the browser and falls back to the dot
when it fails. Name the domain of any field yourself, switch a field off, or
pick the provider:

```tsx
<AdmigoApp
  admin={admin}
  display={{
    favicons: "google",
    fields: {
      products: { vendor: { site: { domain: (value) => `${String(value)}.example` } } },
      orders: { source: { site: false } },
    },
  }}
/>
```

`"google"` asks Google's public s2 favicon service, which receives each domain
shown; `(domain) => url` uses a host you control; unset or `false` loads nothing
and keeps the dot. `<SiteIcon domain="example.com" />` shows the same icon on a
custom page.

### Record marks

Every record wears one mark on every surface: tables, chips, pickers, ⌘K and the
record header. People get an avatar (initials from `name`, `full_name`,
`display_name` or first plus last name, even when the title is an email); named
things such as providers or sources get a square monogram; records with their
own color keep a dot. `imageField` sets a picture or logo. With
`display.favicons` on, a record that names its site (a `website`, `homepage`,
`domain` or `url` field, or `face.site`) shows that site's icon, with the
monogram as the fallback:

```tsx
<AdmigoApp
  admin={admin}
  display={{
    favicons: "google",
    records: { "lcc-scraper": { face: { site: (row) => siteOf(String(row.name)) } } },
  }}
/>
```

`<EntityMark resource="lcc-scraper" record={row} size={24} />` places the same
mark on a custom page.

## Lists, boards and navigation

`display` tunes lists per resource; operation and resource overrides in the
config tune actions (see the core README):

```tsx
<AdmigoApp
  admin={admin}
  display={{
    remember: { orders: true },
    board: {
      cards: {
        field: "stage",
        columns: {
          summary: { label: "overdue", when: { field: "overdue", op: "eq", value: true } },
          sort: [{ field: "due_on", dir: "asc" }],
          fold: { when: { field: "stale", op: "eq", value: true } },
        },
      },
    },
    cutoff: { bestsellers: { after: 10, label: "Published above this line" } },
    rows: { deposits: { children: "payments", resource: "payments" } },
    badges: [
      { operation: "stats.counters", interval: 30_000, counts: { reviews: "data.reviews" } },
    ],
  }}
  pages={[{ path: "/queue", element: <Queue />, label: "Review queue" }]}
/>
```

- `fields.<resource>.<field>.actions: ["channels.update"]` shows the row
  actions of those operations as small buttons inside that field's cell (Turn
  on beside Off, Approve beside Pending) instead of the row menu; each button
  follows its variant's `visibleWhen`, so a toggle names the move the value
  allows (and a button only some states offer shows only on those rows). When
  the value and its buttons do not fit side by side, the buttons move under
  the value ("$118.40" over "Record top-up") instead of cutting it. A
  name that is not a field of the resource, such as `fields.requests.decision:
{ actions: ["requests.approve"] }`, adds a column of its own at the end of
  the table ("Decision") holding only those buttons, also after the fields a
  saved view's `columns` lists (they name fields only). Both work in related
  lists and member reads shown as related lists too, where a two-id operation
  (`POST /accounts/{user}/grants/{grant}/revoke`) takes the parent's id from
  the route and the row's own. `header: false` keeps the column's header for
  screen readers only (a trailing "Decision" column whose buttons say what
  they do), and `icon` puts one of the resource icon names before each button
  label (`icon: "approval"` draws a check mark beside Approve). `links: [{
label, to | href, when }]` puts text links in the same cell, on every row
  (a trailing "Chat Review" column with `header: false`); a link whose rule
  fails or whose href is not a safe web, mail or phone address is left out.
  The column keeps its links whole: when the table would run past the panel,
  a long code column (a model or identifier) is cut to its usual width
  first, with the full value in its tooltip.
- `fields.<resource>.<field>.opens: "<relation>"` makes that field's cell in a
  related list a button that opens the row's nested list of that relation in a
  dialog ("3 members" opens `GET /groups/{group}/campaigns/{campaign}/people`).
  The cell reads as an outline button sized to its text, and the dialog shows
  the columns `relations.<name>.columns` names on the row's resource, booleans
  included.
- A derived field of a related list's rows reads the record page's own record
  as `$parent` (`derive: { lookup: { ids: "candidate_ids", from:
"$parent.candidates", key: "id", label: "product_summary.name" } }` names a
  meeting answer's chosen products from the meeting's candidates), and so does a
  field's `link` (`to: { resource: "groups", id: "{$parent.id}", tab:
"campaigns", filters: { campaign: "{active_campaign.id}" } }`). The cell, the
  row's edit dialog and its `copy.edit` templates read the same row, also when
  the list is keyed by another parent field (price lists under a product's `id`
  while the product page is keyed by `slug`).
- A related list edits its cells in place with `relations.<name>.inline: true`
  in the core config, the same way the main list does (double-click, Enter or
  typing on a cell; a select saves as soon as an option is picked), and saves
  through the child's update route, then reloads the list. The child's
  `writes.update` may name an operation outside its own paths, so rows listed
  under `GET /stores/{store}/products` save with `POST /products/{product}`.
  A field's `disabledWhen` and `disabledReason` read the record page's record
  as `$parent` there too: `disabledWhen: { field: "$parent.catalog_id", op:
"empty" }` with `disabledReason: "Link the store to a catalog first"` locks the
  cells of a store that has no catalog. A locked cell with no value shows the
  reason in its place, in muted text, instead of `emptyText`; a locked cell
  with a value keeps it, with the reason as its tooltip, read with the cell
  by screen readers. A field whose `options` are
  `{ kind: "meta", path: "listings", labelField: "title" }` names its values and
  fills its inline select from the `listings` array of the same list response,
  in the main list and in related lists alike. `relations.<name>.search: true`
  on a whole child list (`listing.paginated: false`) adds a search box labeled
  "Search products" that narrows the loaded rows in the browser.
- `fields.<resource>.<field>.pinnedFilter: true` keeps that field's filter in
  the bar while it has no value (Pick a value), so a list always offers its
  main filters; Clear empties it and keeps it there.
- `fields.<resource>.<field>.filterBounds: { gte: "Sold from", lte: "Sold
through" }` offers a date field's lower and upper bound as two named filters
  instead of one "is within" filter, and refuses an upper bound before the
  lower one ("Sold through must be on or after Sold from."); a link whose
  bounds come reversed shows that message in place of the list and asks the
  backend nothing.
- `listing.sortOptions` (see the core README) turns the Sort menu into the
  backend's named orders, such as Most requested and Most recent, with no
  direction choice.
- `remember` keeps each list's last filters, sort and search per browser with a
  Reset (`true` also keeps each dashboard's last period); `?view=<id>` opens a saved view and `?status=pending` a filter, also under the filter's backend name (`?state=pending` for `filterParams: { eq: "state" }`).
- `board.<resource>.columns` counts cards matching a rule, sorts them with empty
  values last and folds old ones behind "N older cards"; cards can't be dropped
  where the record's `allowedFrom` moves don't lead. A list field with
  `itemOperations` (a card's tasks, an order's payments) shows its first three
  items on the card with Edit, Delete and Add, so people work items from the
  board without opening the record; the rest of the card still opens and drags.
  A gallery, and a list named after another resource (a product's `tags`),
  stays a picture or chips on the card and is edited on the record page.
  Add and its dialog are named after one item, never after the section:
  `"usages[]": { label: "Assignment" }` reads "Add assignment", and items
  without a label of their own read "Add item".
  An action whose override sets `items: "<list field>"` lists that field of
  the row under its form dialog with the items' Edit and Delete, so a
  list-only resource (no record page) still manages its entries, such as the
  recorded top-ups under Record top-up. The buttons there carry their labels,
  and `display.fields.<resource>.<list>.item: { title: "{amount}", secondary:
["{kind|label}", "{credited_on}"] }` shows each entry as a title over a muted
  line, both worded by the item fields' overrides.
  When the create operation takes the item key in its path
  (`POST /stores/{store}/channels/{channel}`), Add opens a menu of the key
  values the record lacks. `itemOperations.toggle: true` shows every value of
  the key enum as a row with a switch, the item's own values beside it ("Off"
  when absent): turning it on runs create with the value in the path, turning
  it off runs delete (add `confirmDelete: false` to skip the question), each
  with a toast, and every switch of that record waits while one change runs.
  The record page shows the switches in the field's section, and a list row
  opened through `rows.<resource>.children` shows them under the row:
  `display.rows.stores = { children: "channels" }`.
- A list field with `catalog: { key: "plan" }` reads as a table with one row
  per enum value of the item key: the value's label with its
  `enumDescriptions` line, an Off badge where the record has no item, the item
  columns (`display.fields.<resource>.<list>.columns`, the first three by
  default) and the `item.secondary` line. Enable (off) and Edit run the item
  update with the key from the row, prefilled from the item or the form
  defaults; Disable asks "Disable Plus?" (the delete operation's `confirm`
  `title`, `body` and `submit` are templates over the item with `{name}` and
  filters, such as `"Turn off {plan|label}?"`) and runs the item delete, and a 404 answer reads as Already
  off. Item forms read `$path.<param>` in rules, so a field group shows only
  for some keys. The editor is titled "Enable Basic" or "Edit Plus";
  `itemOperations.titles: { create, update }` and
  `itemOperations.description` are templates over the item with `{name}`
  (the key's label) and `{description}` (its `enumDescriptions` line), so
  `description: "{?{description} }Updates apply right away."`
  writes the line under the title. On a record page an open item editor is
  in the URL (`?action=<operation>&item=<key>`, replacing the history entry,
  dropped when it closes), and the same link opens it, worded the same.
- `cutoff` numbers the counted rows and draws a line after the Nth; `rows` opens
  a row into its nested list, and relation pickers of that resource list each
  row with its nested items below it: only the items are picked, and the picked
  item shows as a record of `rows.<resource>.resource`.
- A resource with `reorder` (core) gets a drag handle beside each row's actions
  and Move up and Move down in its menu. A dropped row stays where it landed
  while the API saves; `move` endpoints are stepped once per place, `positions`
  and `tree-rebuild` get the whole new order. Space picks a row up from the
  handle, the arrow keys move it and Space drops it, with spoken positions.
- `badges` reads nav counts from an operation for resources and pages; a page
  with a `label` (and `icon`, `roles`) joins the navigation; `tabs` shows other lists, such as a queue read from its own
  endpoint, as tabs with their counts.
- Field and resource links (core `link`, `links`) open admin pages in place:
  `to: { resource, id?, tab?, filters? }` becomes the record, its `?tab=` or the
  list filtered by the row's values, a `label` shows a text link in place of the
  value, and resource links with `placement: ["row"]` sit at the end of each
  row beside its actions. Links to other sites open in a new tab with a ↗ mark.
  A link with `variant: "button"` shows on the record page as an outline
  button, and `icon` takes one of the resource icon names (`"calendar"`,
  `"comment"`, `"people"`, the names `display.icons` accepts).
- `navigation` groups keep the order of their `items`, resources and page paths
  mixed. Resources and pages left out of every group go to Records and after
  Home; `unlisted: ["package-type-groups", "/archive"]` keeps them out of the
  sidebar and top bar while their routes, links, tabs and ⌘K search still
  work. The empty ⌘K lists Home, the pages after it and every navigation entry
  in sidebar order, leaving the unlisted ones out until they are typed.
- Without `navigation`, the sidebar is built from each resource's `role`
  (see `role` in the core README): entities get their own rows,
  children stay out of the menu and show inside their parent's record (the
  parent's related list, peek and record page), monitors and stats fold into
  one Status page at `/status`, and two or more references share one Data hub
  with a tab each. The rest are grouped by what they are (Work, Team,
  Billing); in a menu of more than nine entries a group that would hold a
  single entry joins Records instead. Set `resources.<name>.role` in the config to move one: `role:
"entity"` gives a stats list its own row again, `role: "reference"` sends a
  list to Data. With `navigation` set, only the resources it leaves out are
  folded this way, into Records.
- A monitor or stats resource never opens as a table: its list page and the
  Status page show it as a `StatusSection`, one tile per label/value row ("Trips
  with a car" over "0 of 34" with a meter), one line per monitored item with its
  state, a meter for a count beside its cap (`callsToday` with `dailyCap` reads
  "12 of 450") and its other values wrapped below, so nothing is cut off on a
  phone.
- A navigation item can be an object: `{ resource: "orders", label: "Checkout",
title: "All checkouts", views: false }` names the sidebar row, crumb and ⌘K
  entry apart from the resource label, sets the browser title of its list and
  keeps its saved views out of the sidebar (they stay list tabs); pages take
  `{ path, label, title }`. A hub owns several lists and pages under one row:
  `{ label: "Requests", icon, items: ["product-requests", { resource:
"content-requests", label: "Content demand" }, { path: "/requests/stats",
label: "Stats" }], views: false }`. The row opens its first entry, sums the
  entries' `badges` (`describe(count)` words the sum) and stays current on every entry; each entry's list or page shows
  the entries as tabs with their badge counts, crumbs read Hub / Entry / record,
  the browser title follows them, and ⌘K lists "Requests · Content demand". A hub
  with one entry shows no tabs and names it by the hub.
- `icons` names an icon for a resource (`color`, `image`, `network`, `server`,
  `security`, `task`, `order` and the rest of the set, also inferred from the
  resource name) or takes your own element:
  `icons: { proxies: <HugeiconsIcon icon={Router01Icon} /> }`.
- Choice filters show counts, named groups and Not set; sensitive fields show
  dots with a Show button; list fields of ids use the record picker. A count
  of 100,000 or more reads compact (541.2T) with the exact value in its
  tooltip and accessible name, in option menus, count badges and breakdown
  legends alike; the option label keeps its text and the count truncates
  first, beside its own check mark slot.
- A filter chip's menu offers only what the field's filter ops can express:
  Negate when the inverse op is supported (`eq` and `neq`, `in` and `notIn`,
  `lt` and `gte` …) and Duplicate when the field has more than one op, so an
  `eq`-only backend param shows neither.
- A list field's `pick` sources (core `FieldDef.pick`) add buttons under the
  list: pick a group and add all its members, or search an operation and tick
  results (Select all, Clear, "3 found · 1 selected"). Values already in the
  list are skipped. `picks.<operationId>.option(row)` renders your own result
  card in place of the title, description and image.
- Row selection (the checkbox column, Select all rows, Space on a row, the
  gallery card checkbox) shows only when the resource has a bulk action: an
  operation placed in `bulk`, delete with bulk support, or a move into a tree
  relation. A list without one (orders refunded one at a time) has no
  checkboxes. A `GalleryView` given `onSelectedChange` keeps its checkboxes
  for your own use.
- Export follows the API. A GET on the resource that answers with a file
  (a server CSV) is the list's Export button and downloads every row for the
  filter. Without one the toolbar has no Export: Admigo has no client-side
  export.

`RefreshButton` reloads a resource and refreshes it on its own while its refresh
rule holds (`refresh: { every: 3, while: rule, otherwise: 60 }` polls every 3 s
while a row is busy and every minute otherwise); `useShortcut(keys, handler, { label })` binds keys on a custom page
and lists them in the shortcuts sheet. Bound inside a `Dialog` or a sheet, it
listens while focus is in that dialog, arrow keys included (a picture viewer's
←/→), and leaves keys to a text field or control that uses them:

```tsx
import { RefreshButton, useShortcut } from "@admigo/ui";

function Editor() {
  useShortcut("Mod+Enter", save, { label: "Save the draft" });
  return <RefreshButton resource="jobs" />;
}
```

## Sign-in

`createAuth` takes one sign-in method or a list of them. A list offers every
method on the sign-in page: password, API key and any number of OpenID Connect
providers, each button with the provider's mark. `forgot` links to your
password recovery page, and `maxLength: { identifier, password }` caps what can
be typed into the fields to match the backend's limits. While the request runs
the button reads "Signing in…":

```tsx
const auth = createAuth([
  { kind: "session", preset: "sanctum", baseUrl: API, forgot: `${API}/forgot-password` },
  { kind: "oidc", issuer: GOOGLE, clientId: "admin", provider: "Google" },
]);
```

A preset's own routes (`/login`, `/logout` and `/sanctum/csrf-cookie` for
`sanctum`, `/api/auth/*` for `betterAuth`) are the framework's routes, so they
are sent to the origin of `baseUrl` even when `baseUrl` has a path such as
`/api`. Paths you set yourself, `me` included, stay under `baseUrl`.

HTTP Basic, API key, token and OIDC sign-in keep the credentials for the tab
(`storage: "session"`, the default) or in memory (`storage: "memory"`). The tab
copy sits in `sessionStorage`, so it survives a reload but script injected into
the admin (XSS) can read it; `"memory"` keeps it out of web storage, and the
user signs in again after a reload (for OIDC that is a redirect the provider
passes straight through while its own session lasts). `remember: { days }` adds a "Keep me
signed in" checkbox under the password (or the key): left unticked, nothing
changes; ticked, the sign-in survives new tabs and restarts for that many days,
counted from sign-in and checked on every read. Signing out or a 401 answer
forgets it at once. `auth.credentials` is `"include"` only for session and
gateway sign-in, which need the backend's cookies; every other mechanism sends
data requests with `"same-origin"`, so a token app can call a cross-origin API
that answers CORS with `*`:

```tsx
const auth = createAuth({
  kind: "basic",
  baseUrl: API,
  me: "/me",
  storage: "session",
  remember: { days: 30 },
});
```

A kept sign-in never sits in `localStorage` or `sessionStorage`: it is
encrypted with a non-extractable AES-GCM key and both live in this browser's
IndexedDB, so the password cannot be read off the disk or out of web storage.
It still lives in the browser, though, and script injected into the admin
(XSS) can use it while it lasts; keep the lifetime short, and when the backend
can issue a cookie session, sign in with `kind: "session"` and its own
`remember` field instead, so the browser holds an HttpOnly cookie rather than
the password. Token sign-in takes `remember: { days, field }`, where `field`
also sends the choice to the login endpoint; a plain string still only names
that field.

`me` names the current-user endpoint and the `path` to the user in its answer.
The user's name is read from `name`, `full_name`, `display_name`, `username`,
`login` or `email`, on that object or on the one object inside it that has one
(`{ authenticated: true, admin: { login: "editor" } }` reads "editor"); `map`
takes over for any other shape.

Signing out of a session waits for the server to end it. When the logout
endpoint fails, the admin stays signed in and says so with a Try again button,
so a server session never outlives a silent local sign-out; a 401 answer (the
session is already gone) signs out, and an expired CSRF token is renewed once.

When the backend runs the OAuth flow itself and hands back a bearer token on a
URL of the admin (`?token=`), give token sign-in a `redirect`. Each provider
becomes a button that opens `start` on the API; the backend redirects to the
admin's `/sign-in/callback?token=…`, the token is kept and sign-in returns where
it started. `query` adds parameters to the start URL (`{callbackUrl}` is filled
in), `token` names the parameter that carries the token, and `login` stays
optional so password sign-in can be off:

```tsx
const auth = createAuth({
  kind: "token",
  baseUrl: API,
  redirect: { start: "/auth/social/{provider}", providers: ["google"] },
  logout: "/auth/logout",
  me: { url: "/profile/me", path: "data" },
});
```

When a gateway in front of the host signs people in (an identity-aware proxy),
give the admin `kind: "gateway"`. There is no sign-in page and no in-app sign-out:
`me` reads the signed-in user from an endpoint behind the gateway, and the first
401 from any request replaces the whole app with one notice and a Reload button,
since only a reload through the gateway signs in again (parallel 401s show it
once). `ended` sets the notice's `title` and `description`, `label` adds a line
under the email in the account menu, and `signOutUrl` adds a Sign out item that
is a plain link to the gateway's logout. In development, sign the proxied
requests from `src/app/dev-proxy.ts`:

```tsx
const auth = createAuth({
  kind: "gateway",
  baseUrl: API,
  me: "/admin/session",
  label: "Signed in via the company gateway",
  ended: { title: "Your gateway session ended", description: "Reload the page to sign in again." },
});
```

The sign-in page is a component in your app, chosen at install and written to
`src/app/sign-in.tsx`. `SignInScreen` has five layouts: `centered`, `split`
(a brand panel with a short line and an optional screenshot), `backdrop` (a
full-screen image behind the card), `picker` (every method first, then the
chosen one) and `bare` (nothing but the form: no logo, heading or name, and the
tab reads "Sign in"). `SignInPanel heading={false}` leaves out the heading in
your own composition:

```tsx
import { SignInScreen } from "@admigo/ui";

export function SignIn() {
  return (
    <SignInScreen
      layout="split"
      tagline="Everything your team runs, in one place."
      image={{ src: "/sign-in.png", dark: "/sign-in-dark.png", alt: "" }}
    />
  );
}

<AdmigoApp admin={admin} auth={auth} signIn={SignIn} />;
```

Every layout takes the same options and slots: `title` and `description`
replace the heading copy, `header` and `footer` replace the logo and add legal
links, `fields` adds inputs to the password form (their values are sent with
the credentials), and `renderProvider` draws each provider button. `split`
also takes `panel` for the whole brand panel and `backdrop` takes `background`.
`lockup="inline"` writes the brand name and its caption on one line beside the
logo ("Lumen / Admin") instead of the caption under the name.
`className` lands on the root and every part carries a `data-slot`:

```tsx
<SignInScreen
  layout="backdrop"
  background={<OpsMap />}
  footer={<a href="/terms">Terms of use</a>}
  fields={<WorkspaceSelect name="workspace" />}
  renderProvider={(button) => <MyButton {...button} />}
/>
```

For markup of your own, compose `SignInHeading`, `SignInMethods` and
`SignInProviderMark`, or go headless with `useSignIn`, which returns the
methods, the pending method, a ready failure message and `password`, `apiKey`
and `redirect` actions:

```tsx
function SignIn() {
  const signIn = useSignIn();
  return signIn.providers.map((option) => (
    <button key={option.provider} onClick={() => void signIn.redirect(option)}>
      <SignInProviderMark provider={option.provider} /> {option.provider}
    </button>
  ));
}
```

`SignInPanel` is the heading and the methods without a frame. Methods appear in
the order given to `createAuth`. `@admigo/ui/catalog` lists the layouts with the
file each one writes.

Multi-tenant APIs pass a tenant to both the adapter scope and the app. The app
lists the tenant resource, opens the remembered or first tenant and offers a
switcher in the sidebar; switching drops cached data from the previous tenant:

```tsx
const tenant = createTenant({ resource: "organizations" });
const adapter = createPostgrestAdapter(config, {
  scope: { kind: "filter", field: "organization_id", value: tenant.value },
});
<AdmigoApp admin={admin} tenant={tenant} />;
```

## Building blocks

The screens are made of components you can place in your own pages. They read
data, permissions and labels from the surrounding `AdmigoApp`.

`MetricsBand` is the row of numbers above every list: the record count with a
daily trend, a breakdown by the status field (click a segment to filter), the
main money or number field with the change against the previous 30 days, and
one tile for the resource's domain, such as overdue work. It follows the
filters and search you pass. When the backend cannot aggregate, a tile counts
the loaded page and says so.

```tsx
import { KeyNumbers, MetricsBand } from "@admigo/ui";

<MetricsBand resource="orders" filters={[{ field: "status", op: "eq", value: "paid" }]} />;
<MetricsBand
  resource="tasks"
  metrics={[
    { kind: "breakdown", field: "priority" },
    { kind: "value", metric: "sum:estimate", label: "Points, 30 days" },
  ]}
/>;
<KeyNumbers resource="customers" id={customerId} />;
```

Set `display.metrics` on `AdmigoApp` to change, force (`true`) or turn off
(`false`) the band of a resource everywhere. `KeyNumbers` shows the count, money total, last
activity and weekly trend of a record's related lists.

Some lists answer with more than rows: KPI counts beside them (`{ rows, kpis }`),
a funnel in `meta`, or a gate that pauses a campaign. Name those objects in the
core config with `listing.meta`, then show them as `meta` tiles in the band and
as a banner above the list. A tile reads a dot path into the meta (or a
function of it), takes an optional `hint` line and a `tone` (`info`,
`success`, `warning`, `error`, fixed or a function of the value), and stays out
when the response lacks the value. `display.banners` gives each resource a rule
from the meta to a banner (`tone`, `title`, `description`, `action`) or
`undefined` for none:

```tsx
const config = resolveConfig(generated, {
  resources: { documents: { listing: { meta: { kpis: "kpis", gate: "meta.gate" } } } },
});

<AdmigoApp
  admin={admin}
  display={{
    metrics: {
      documents: [
        { kind: "meta", label: "To send", value: "kpis.to_send", hint: (meta) => sentLine(meta) },
        {
          kind: "meta",
          label: "Lost",
          value: "kpis.lost",
          tone: (lost) => (lost > 0 ? "error" : undefined),
        },
      ],
    },
    banners: {
      documents: (meta) =>
        isPaused(meta)
          ? { tone: "warning", title: "Sending is paused", description: reason(meta) }
          : undefined,
    },
  }}
/>;
```

The tiles and the banner follow the list's filters and search, and share its
request. Place them yourself with `<ListBanner resource="documents" />` (or a
`banner` rule of its own) and `MetricsBand`, or read the meta with
`useListMeta(resource, { filters, search })`, which returns `meta`, `status`
and `refetch`.

A list page may carry a section of your own above its table, such as a queue
of candidates waiting for review over the run history. `display.lists.<resource>.before`
is a node or a function of `{ resource, query, setQuery }`, so the section can
follow or change the list's filters; it scrolls on its own past half the page:

```tsx
<AdmigoApp
  admin={admin}
  display={{ lists: { "discovery-runs": { before: () => <CandidateQueue /> } } }}
/>
```

`display.lists.<resource>.rowTones` tones the rows a rule matches, the same
tones `DataTable` takes from `rowTone`: `rowTones: [{ when: { field: "balance",
op: "lt", value: 0 }, tone: "danger" }]` (`accent`, `highlight`, `positive`,
`warning`, `danger`, `muted`); the first matching rule wins. `accent` draws an
accent bar at the start of the row, for the one live or current row such as
the published revision. `muted` dims every cell below its resting color, dates
and sublines included, for rows that stay listed but are done, such as revoked
keys. `fill: true` on a rule tints the row's background in
its tone and keeps the text color, for rows that need attention, such as a low
balance.

A resource list pages with arrow buttons beside "21–40 of 45";
`display.lists.<resource>.pager: "links"` writes Previous and Next as real links
to those pages (open in a new tab, copy the address), and a resource's
`url: { page: "page" }` (core override) names the page param in the list URL
(`?page=2`; page 1 leaves it out) so links from an older admin keep working.
A list of a resource that pages by cursor appends its next page behind Load
more. `display.lists.<resource>.paging: "more"` makes its related lists (a
record's tab) do the same instead of Previous and Next, says "End of the list"
once nothing is left (`end: "End of the log"` rewords it) and, when the next
page fails, keeps the rows with "Couldn’t load more" and Try again. A related
list shows the child resource's `list`-placed actions that take the parent (its
id in the path, or the filter that scopes the list), runs them for that parent
and stays shown with them while it is still empty. A page number past the
last page says "No orders on this page" with Go to the first page.

`display.lists.<resource>.rowDetails: { fields: ["payload", "ip"] }` puts a
chevron before the first cell of every row that has something in those
fields. It opens a full-width row underneath with the fields as label and
value rows, like `Facts value`: an object field's keys read `old.price`,
array items `lines[0].sku`, empty lists and objects "—", and any other
field by its name. The chevron is a button named "Details of {row}" with
`aria-expanded`; on a phone the same toggle sits on the stacked row. Hide a
raw JSON field from the columns when its details row shows it.

`display.lists.<resource>.open` sends a row somewhere else than its own peek or
page, with the same targets as a field `link`: `open: { to: { resource:
"users", id: "{user.id}", tab: "billing" } }` opens a billing account row on
its user's Billing tab, which suits a list-only resource whose rows have no
page of their own. The row keeps its link for a new tab.

### Dashboards and home pages

Pass your own page as `home` to replace the generated dashboard. Compose it
from `Dashboard` (page frame, `title`, an optional `description` line under
it and the shared period), `DashboardRow`
(a hairline row; `columns` takes a number of equal columns or a CSS grid
template, `period` puts the period control on that row) and the widgets:

| Widget        | Shows                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `Metric`      | a total for the period with the change against the previous one; `variant` `trend` (chart), `number` or `today` (today against yesterday) |
| `Chart`       | a bar, line, area or stacked bar chart of a resource metric or of your own rows                                                           |
| `Sparkline`   | a small trend of a metric, rows or numbers                                                                                                |
| `Breakdown`   | records per status or enum value as one bar with counts                                                                                   |
| `Funnel`      | how many records reached each step of a status flow and how many left it                                                                  |
| `Leaderboard` | top records by a field (`sort`) or related records by a sum or count (`by`), with images                                                  |
| `Workload`    | open records per person, overdue part highlighted                                                                                         |
| `RecordList`  | records as a compact table, a `due` list grouped by date or a `feed`                                                                      |
| `Queues`      | saved views with their counts, or alerts from your own data (`items` with `kinds`, below)                                                 |

```tsx
import { Dashboard, DashboardRow, Funnel, Leaderboard, Metric, RecordList } from "@admigo/ui";

function StoreHome() {
  return (
    <Dashboard title="Store" period="90d">
      <DashboardRow title="Sales" columns={3} period>
        <Metric resource="orders" metric="sum:total" label="Gross volume" />
        <Metric resource="orders" metric="sum:refunded" polarity="down-good" />
        <Funnel resource="orders" steps={["pending", "paid", "shipped"]} />
      </DashboardRow>
      <DashboardRow columns="minmax(0, 1fr) minmax(0, 1fr)">
        <Leaderboard resource="products" sort="revenue" label="Top products" />
        <RecordList resource="orders" variant="feed" label="Latest orders" />
      </DashboardRow>
    </Dashboard>
  );
}

<AdmigoApp admin={admin} home={StoreHome} />;
```

`Queues` with `kinds` lists alerts an endpoint returns as an array of objects
told apart by `kind` (`kindField` names another field). Each kind gives a
`title` and `detail` (templates over the alert, or a function of it), a
`tone` (`critical` or `warning`: icon, color and a spoken "Critical:" or
"Warning:" prefix), an `href` template (left out for alerts with nowhere to
go) and a `sort` inside the kind. Rows follow the order of `kinds`, then that
sort, exactly for integer-string amounts. The header counts the rows, an
empty list says "All clear" (`empty` rewords it), and `overflow` adds "+N
more" lines from a counts object, linked when the line has an `href`.
Templates take `|money` (in `currency`, `scale` and `exponent`), `|number`,
`|percent`, `|duration` (milliseconds) and `|date`.

```tsx
<Queues
  label="Needs attention"
  items={dashboard.data?.alerts}
  scale="minor"
  exponent={6}
  kinds={{
    overdue: {
      tone: "critical",
      title: "{customer} is overdue",
      detail: "Balance {balance|money}. Orders are on hold.",
      href: "/customers/{customerId}?tab=balance",
      sort: { field: "balance", dir: "asc" },
    },
    slow: { tone: "warning", title: "Slow responses", detail: "Most took under {p95|duration}." },
  }}
  overflow={{
    counts: dashboard.data?.alertsOverflow,
    lines: { overdue: { text: "+{count} more customers overdue", href: "/customers" } },
  }}
/>
```

`Dashboard` takes `actions` (buttons such as a refresh beside the period
control). `DashboardRow` takes an
`id` (an anchor: `/stats#imports` or a `#imports` link scrolls only the
page content to that row and keeps the header in place), a
`description` under its title that screen readers hear with the row, and
`actions` on the row's title line (a platform switch, a link to the full list).
`tone` (`attention`, `danger`, `positive`) frames the row as a toned panel, the
same frame a record section's `tone` draws, for a panel that needs a decision
(`<DashboardRow title="Blocked" description={`${count} pages need a look`}
tone="attention">`).
`intervals={false}` leaves the Interval setting out of the period control and
`compare="none"` the comparison, for pages whose own data reads neither;
`compare={["previous"]}` lists the comparisons the page can honor (the first
is the default): a single one is applied without offering a choice, and a URL
asking for another falls back to it. The
range in the control follows the app's fixed date format.
`periodControl="segmented"` shows the presets as a segmented control (`7d`,
`30d`, `90d`, with the full name as the tooltip) instead of a menu, for pages
that offer a few spans only. `rangeCaption={({ current, previous, timeZone })
=> …}` words the range beside it, such as "Oct 24 – Nov 22 compared with Sep
24 – Oct 23 · UTC · today is partial".

`home` also takes `{ component, label, icon }` to rename the home row and give
it your own icon: `home={{ component: Inbox, label: "Inbox", icon: <HugeiconsIcon
icon={InboxIcon} /> }}` names it in the sidebar, icon rail, top bar, crumbs, ⌘K
and the browser title; leave `component` out to keep the dashboard. A short line
under the brand name, such as "Admin", is `brand={{ name: "Lumen", caption:
"Admin" }}`: it shows in the sidebar, top bar, sign-in lockup (the centered and
picker sign-in screens then show the logo with the name and caption instead of the
logo alone) and session screens,
and in the rail's tooltip. `brand.href` sends the brand link (the sidebar
brand and the brand crumb) to another admin page than home, such as
`brand={{ name: "Lumen", href: "/clients" }}`, and `notFound={{ action: {
label: "Open clients", href: "/clients" } }}` words and aims the button of the
page-not-found screen.

Every widget loads its own data through the adapter and shows loading, empty
and error states. When the data source cannot answer, for example a REST API
without an aggregate endpoint asked for a breakdown, the widget stays in place
and reads "Not available from this data source"; feed it values from your own
endpoint instead (see below). The generated dashboard leaves such widgets out.
`RecordList` sends its `filters`, `sort` and `limit` to the backend, so a
filtered list shows the matching records, not a filtered first page. The
table picks its own columns from the resource; `columns={["brand", "email",
"sku", "amount", "status", "created_at"]}` shows exactly those fields in that
order, formatted like the list, with the first one linking to the record.
A column may also be `{ id, label, render: (row) => node, align? }`, computed
for this widget only, such as "Answers" from a nested count. `pageSize={25}`
pages the list in place on the server, 25 rows at a time, with the same pager
as related lists (in place of `limit`), so a record tab can hold a long list
with widget-only columns.
`variant="rows"` draws two-line rows instead: the record's title linking to
it, a `secondary` line from a template (the core template language: enum and
yes/no values read as their labels and dates in the app format, so
`"{document_type} · {locale|upper}"` reads "Handbook · EN"), and a
`trailing` field at the end, such as the status. `count` puts the total next
to the heading, `footer={{ label: "Open in Guides" }}` moves the list link
under the rows with its own words, and `heading={false}` keeps the label for
screen readers only when the section around it already has a heading:

```tsx
<RecordList
  resource="guides"
  variant="rows"
  label="Guides"
  filters={[{ field: "product", op: "eq", value: product.slug }]}
  secondary="{kind} · {locale}"
  trailing="status"
  count
  footer={{ label: "Open in Guides" }}
/>
```

#### The period

One period drives the whole page. The control appears once: in the page header
when something on the page follows the period, or on the row that sets
`period`. Beside it the range reads "Oct 1 – 17, 2026 · vs Sep 1 – 17, 2026".

- `period`: the default preset. `presets` limits the choice and its order:
  `today`, `yesterday`, `week` (this week, from Monday), `7d`, `30d`, `90d`,
  `365d`, `month` (this month),
  `last_month`, `year` (this year), `all` and `custom` (From and To dates,
  shown only when picked). Without `presets` every one is offered; the default
  is `30d`.
- `compare`: `previous` (default), `year` (the same dates a year earlier) or
  `none`. All time has no comparison. A running day, month or year compares
  with the same elapsed span of the one before (1–17 Oct with 1–17 Sep), a
  finished one with the whole one before, rolling ranges and custom dates with
  the equally long span right before them.
- Days start at midnight in the business zone (`format.timeZone`); requests
  carry the range as UTC instants, or as dates for date fields, and a range
  that runs to now leaves its end open. Long ranges and All time chart by week
  or month.
- The choice lives in the address (`period`, `from`, `to`, `compare`), so links
  keep it; pass `value` and `onPeriodChange` to own it instead.
- `remember` keeps the last period picked per browser: the next visit without
  a period in the address opens on it, a link that names one still wins, and
  picking the default clears it. `display.remember: true` turns it on for
  every dashboard.

`Metric`, `Chart`, `Sparkline`, `Breakdown`, `Funnel`, `Leaderboard` (with
`by`) and the metrics band inside a dashboard follow the period on their time
field: `time`, or the resource's event date. Pass `time={false}` to keep a
block on all time. Your own blocks read the same period with `usePeriod()`:

```tsx
import { Dashboard, DashboardRow, useEndpoint, usePeriod } from "@admigo/ui";

function Questions() {
  const period = usePeriod();
  const stats = useEndpoint("dashboard", {
    query: { from: period.start ?? "", to: period.end },
    select: readTotals,
  });
  return (
    <p>
      {stats.data?.total} questions · {period.label} {period.compareLabel}
    </p>
  );
}

<Dashboard title="Pulse" period="30d" presets={["7d", "30d", "90d"]}>
  <DashboardRow title="Questions">
    <Questions />
  </DashboardRow>
</Dashboard>;
```

`usePeriod()` returns `preset`, `compare`, `from` and `to` (calendar dates in
the business zone, `from` is `null` for All time), `start` and `end` (UTC
instants; `end` is now while the range is running, `open` says so), `days`,
`label`, `timeZone`, `today` and, when there is a comparison, `previous` (the
same shape) and `compareLabel` ("vs Sep 1 – 17, 2026"). Outside a `Dashboard`
it reports the last 30 days.

### Charts

`Chart` draws a bar, line, area or stacked bar chart and `Sparkline` a small
trend. Use them for every chart in your pages instead of drawing bars yourself:
they carry a hover crosshair and tooltip with the comparison value, keyboard
reading (arrow keys, Home, End) with a screen reader summary, axis dates
formatted by bucket (day, week or month, in the user's locale), value ticks that
fit the data (whole numbers for counts), the theme's chart colors, the phone
layout, reduced motion and loading, empty and error states.

Feed them plain rows from any source, such as an operation of your API read
with `useEndpoint`:

```tsx
import { Chart, Dashboard, DashboardRow, useEndpoint } from "@admigo/ui";

function Home() {
  const stats = useEndpoint("dashboard", { query: { period: "30d" }, select: readDashboard });
  return (
    <Dashboard title="Rules">
      <DashboardRow title="Questions per day" columns={1}>
        <Chart
          kind="bar"
          label="Questions per day"
          data={stats.data?.trend}
          status={stats.status === "error" ? "error" : "ready"}
          onRetry={stats.refetch}
          x="date"
          series={[{ key: "questions", label: "Questions", compare: "questions_before" }]}
        />
      </DashboardRow>
    </Dashboard>
  );
}
```

`data` left `undefined` shows the loading state, an empty array the empty
state. `x` names the date or category field; ISO dates such as `2026-10-19`
become `Oct 19`, and the bucket is read from their spacing (pass `bucket` to
fix it). Each series takes a `key`, a `label`, an optional `compare` key shown
as a dashed line and in the tooltip, an optional `color` and `dash: true` to draw
the series itself dashed (a second platform beside the first). A missing value
(`null`, `undefined` or no number) breaks a line instead of dropping it to zero
and reads "No data" in the tooltip; series with fewer than 12 points mark each
point with a dot, and a lone point between gaps keeps its dot at any length.
The value axis is as wide as its widest tick label, so "500" under "1K" or
"100%" never clips. A count that is zero everywhere keeps a 0–1 axis instead of an
invented scale, and `format: "percent"` never forces whole-number ticks.

Or chart a resource metric over the dashboard period, with the previous period
for comparison:

```tsx
<Chart resource="orders" metric="sum:total" label="Gross volume" />
<Sparkline resource="customers" time="created_at" label="Sign-ups" />
<Sparkline kind="bar" label="Questions" data={[3, 5, 2, 8]} />
```

Options: `kind`, `bucket`, `format` (`number`, `money`, `percent`, `duration`
or a function, for the tooltip and the short value axis such as `€1.2K`),
`currency`, `scale` (`minor` for cents), `compareLabel`,
`references` (dashed lines such as a daily limit, `{ value, label, tone }` with
`tone` `neutral`, `warning` or `danger`; the value axis always reaches them) and
`domain` (a range the value axis always covers, such as `[0, 100]`),
`description` (one line under the title that screen readers hear with the chart)
`summary` (a line above the plot, such as "44 attempts · 95.5% completed",
as a node or a function of the points; screen readers hear it with the chart),
`legend="toggle"` (each series in the legend becomes a button that hides
and shows it) and `legend="totals"` (each series with its total, "Completed
42").
Slots: `title` and `actions` head the chart like the other widgets (a segmented
control such as "Per day / Running total" fits in `actions`; on a phone the
actions wrap under the title instead of cutting it), `tooltip` renders the hovered point, `tooltipTitle` words only its title and
keeps the default card (``(point) => `${format.date(point.date ?? "", { style: "day" })} · UTC` ``
for "Nov 2 · UTC"), `legend` the series list (or
`false`), `axis.x` and `axis.y` format or hide each axis, `empty` replaces the
empty state, and `className` sizes the root (`data-slot="chart"`, with
`chart-plot`, `chart-legend`, `chart-tooltip` and `chart-x-axis` parts).

```tsx
<Chart
  kind="line"
  data={rows}
  x="day"
  series={["signups", "trials"]}
  tooltip={(point) => `${point.label}: ${point.values[0]?.text}`}
  axis={{ y: (value) => `${value} people` }}
  className="h-72"
/>
```

### Numbers from your own data

The insight widgets also take plain values, for numbers that come from an
operation of your API rather than a resource. They keep the look, states and
accessibility of the resource versions.

`Metric` without `resource` shows one number:

```tsx
<Metric
  label="Revenue"
  value={stats.data?.revenue}
  previous={stats.data?.revenueBefore}
  format="money"
  secondary="+ €120"
  hint="Paid orders, refunds excluded"
  href="/orders"
  trend={stats.data?.daily}
  status={stats.status === "error" ? "error" : "ready"}
  onRetry={stats.refetch}
/>
<Metric label="Refunds" value={8} previous={5} polarity="down-good" />
<Metric label="Checkout to paid" value={0.32} previous={0.3} format="percent" delta="points" />
<Metric label="Failed requests" value={0.06} format="percent" thresholds={{ warning: 0.02, danger: 0.05 }} />
```

- `icon` puts a small tile before the label; with `href`, `linkLabel` adds a
  visible link line such as "Open queue" under the tile.
- `delta` also takes `{ mode, digits, fromZero, arrow }`: `digits: 0` writes
  whole percents, `fromZero` says what a change from 0 shows: `"new"` (the
  default), `"absolute"` ("+3") or `"hide"`, and `arrow: true` leads the change
  with an up or down arrow in place of its sign (`Delta arrow` on its own);
  `arrow: "diagonal"` draws it slanted (↗ ↘) and `sign: "always"` keeps the
  sign beside it ("↗ +67%", "↘ −14%"). `versusLabel: "vs {value} before"`
  words the previous value. `withoutPrevious: "Nothing last month to compare
with"` replaces the change with that caption when `previous` is `null` or 0.
  A text `value` such as "No measurements" shows a state in place of a number;
  `format={(ms) => format.duration(ms, { precise: true })}` with `useFormat()`
  writes "5.2s".
- `value` left `undefined` shows the loading state; `null` reads "Unknown"
  (or "—" with `missing` as its tooltip and screen-reader reason, for a ratio
  without a base such as a conversion with no checkouts),
  never 0.
- `format`: `number`, `money` (with `currency` for another one), `percent` (a
  share, 0.32 is 32%), `duration` (milliseconds) or a function. The same
  `format` names and `currency` work in every block below and in `Chart`.
- `scale="minor"` reads money values in the currency's minor units, the way an
  API stores cents (`15988` is €159.88), like a field's `money.scale`. It
  covers the value, the previous value, the change, ticks and tooltips, and
  works on `Metric`, `Chart`, `Sparkline`, `Funnel`, `Breakdown`,
  `Leaderboard` and each `DataTable` column; never divide by 100 in the page.
  Resource widgets read the field's own `money.scale`. `exponent={6}` next to
  `scale="minor"` reads micro-units (`"125437500"` is $125.44); values,
  previous values and `DataTable` cells may be integer strings, and changes,
  totals and money column sorting use exact arithmetic. Amounts under one
  cent keep every digit (`$0.0042`) instead of reading `$0.00`.
- A money `Metric` under one shows two significant digits (`$0.0069` for
  0.0068554072), with the exact amount in its tooltip; `digits={4}` fixes the
  decimals (`$0.0540`). Metrics band tiles and the record header round the
  same way from the field's `money.fractionDigits`; record details keep
  every digit.
- `previous` adds the change and "vs $1,200.00". `delta` is `percent`
  (default; "New" when the previous value is 0), `points` (percentage points
  between two shares), `absolute` or `false`. `polarity="down-good"` paints a
  rise red, for refunds or failures.
- `name` ties the tile to one polarity source shared by every widget showing
  the same metric: `<Dashboard polarity={{ backlog: "down-good" }}>` (or
  `display.polarity` for the whole admin), then `<Metric name="backlog" />`, a
  `DataTable` column's `metric: (row) => row.key`, a `Funnel` step's `name` and
  a metrics band tile's `name` all read it, so the same change never turns red
  in one place and green in another. An explicit `polarity` still wins.
- `tone` (`neutral`, `success`, `warning`, `danger`) or `thresholds` (`warning`
  and `danger` levels, `below: true` when low values are bad) color the value
  and say so to screen readers.
- `secondary` adds a line under the value, `hint` a caption, `trend` a
  sparkline of numbers, `href` links the whole tile.
- `value` may be text ("Maker", "Exact") for a tile that names a state rather
  than counting one; it shows as is, without a change line.

`Funnel`, `Breakdown` and `Leaderboard` take their rows the same way, for
steps that come from different tables or a ranking your API computes:

```tsx
<Funnel
  label="Report funnel"
  steps={[
    { label: "Opened checkout", value: 1000, previous: 800 },
    { label: "Sent to Stripe", value: 250, previous: 240 },
    { label: "Paid", value: 50, previous: 60, href: "/orders?status=paid" },
  ]}
/>
<Breakdown label="Seller of record" items={[{ label: "Stripe", value: 30 }, { label: "Self", value: 10 }]} />
<Leaderboard
  label="Countries"
  items={countries.map((row) => ({ label: row.name, value: row.paid, detail: row.revenue, image: row.flag }))}
  valueLabel="Paid orders"
  detailLabel="Revenue"
  detailFormat="money"
/>
```

A funnel step shows its share of the step before and its change against
`previous`; the footer reads the overall conversion ("Paid of Opened checkout
5.0%") with its change in percentage points. A breakdown item takes `href` and
`color`; a leaderboard item `detail`, `previous`, `href`, `image` and
`status` (`{ label: "Suspended", tone: "warning" }`, a badge after the name),
ranked with a bar relative to the top value. All three take `format`, `status` and
`onRetry`; `undefined` rows show the loading state. `Leaderboard` also takes
`description`, a line under the title that says how it ranks
(`description="By usage this week"`), in both its value and resource forms.

`DataTable` shows any rows as a table, such as "Sales by brand" or the daily
numbers behind a chart in a `Dialog`:

```tsx
<DataTable
  label="Sales by brand"
  rows={stats.data?.brands}
  totals
  pageSize={10}
  columns={[
    { key: "brand", label: "Brand", format: "link", href: (row) => `/orders?brand=${row.id}` },
    { key: "orders", label: "Paid orders", format: "number", previous: "orders_before" },
    { key: "revenue", label: "Revenue", format: "money", currency: "EUR" },
    { key: "conversion", label: "Conv.", format: "percent", total: false },
    { key: "since", label: "Since", format: "date" },
  ]}
/>
```

Column `format` is `text`, `number`, `money`, `percent`, `duration`, `date`,
`datetime`, `relative` (as "3 hours ago" with the full time on hover;
`relativeStyle: "strict"` counts whole units, "7 days ago" instead of "last
week", and `relativeSuffix: false` drops "ago", "6 days"),
`status` (a status tag: `statuses: { needs_review: { label: "Needs review",
tone: "warning" } }`, otherwise the value in words on a neutral tag), `record`
(with `resource`: the record with that id, or an embedded record object, as
the shared chip, its picture and name), `delta` (a change ratio, colored by `polarity`), `link` or a function of
the value and row. A column's `hideBelow: "sm"` (or `"md"`, `"lg"`) leaves it
out on narrower screens, cells and total included. `resource` with `field` renders the value exactly as that
resource field renders in its own list (status colors, enum labels, formats). `previous` names the field with the previous
value: the cell adds the change (`delta`: `percent`, `points`, `absolute`) and
"vs 20" on the same line as the value, so the row stays on its label's
baseline; `metric: (row) => key` colors each row's change from the shared
polarity of that metric. Numbers align to the end. `totals` (or a label such as `"All brands"`)
adds a totals row when there are two rows or more: number, money and duration
columns are summed, `total: false` leaves a column blank and a function
computes it. Headers sort the rows (`sortable: false` per column, `sort` for
the first order), `pageSize` pages long tables, and `rows` left `undefined`,
an empty array, `status="error"` with `onRetry` and `empty` give the states;
`error={<ErrorState error={state.error} onRetry={state.refetch} />}` words a
failure by its kind in place of the short "Couldn’t load this right now".
On a phone the table scrolls inside its frame. `heading={false}` keeps the
label for screen readers only, for a table inside a dialog, and
`columnHeaders={false}` does the same for the header row of a list that reads
without one, such as an inbox.

Rows that come one server page at a time take `page` (from 1),
`onPageChange` and `pageCount` or `total` with `pageSize`: the pager reads
"Page 2 of 7" or "21–40 of 133" and stops at the last page. `pager={{ label:
"pages", previous: "Previous revisions", next: "Next revisions" }}` words it
your way: worded buttons at both ends and "2 / 7" between them (`label:
"range"` keeps "21–40 of 133").
`useEndpoint(id, { paged })` keeps the page and sends it, so its `paging`
spreads straight onto the table. A column with `onOpen(row)` draws its value
as a link-style button, for a row that opens a `Dialog` instead of a page:

```tsx
const runs = useEndpoint("runs.index", {
  paged: { perPage: 20, lastPage: "meta.last_page" },
  select: (raw) => readRuns(raw),
});
const [open, setOpen] = useState<Run>();

<DataTable
  label="Runs"
  rows={runs.data}
  status={runs.status}
  {...runs.paging}
  columns={[
    { key: "title", label: "Run", onOpen: setOpen },
    { key: "started_at", label: "Started", format: "datetime" },
  ]}
/>;
```

For report tables: `format: "share"` draws a ratio as a bar with its percent
(with `previous`, its change and "vs 81.7%" read as percents too, and
`secondary` stays as the line below),
`bar: true` on a `number` column draws each count beside a bar sized to the
column's largest value (a "Parcels" column people compare at a glance),
`tones: { warning, danger, below }` colors a value past its thresholds (by size
for changes, `below: true` when low is bad), `secondary: (row) => …` adds a muted
second line ("412 / 448"), `emptyText` replaces the "—" of a missing value,
`group: true` leaves a value out when the row above repeats it so rows read as
one group, and `formatFor: (row) => format` picks a format per row. `rowTone:
(row) => "highlight" | "positive" | "warning" | "danger" | "muted"` marks a
whole row, such as the chosen candidate. `density="compact"` shortens rows for dense grids and
`borders="cells"` rules every cell, for a matrix people read across.

`Tabs` switches between parts of a page, with counts, and `SegmentedControl`
picks one of a few options, such as "Per day / Running total" over a chart.
The active tab's underline runs from the first letter of its label to the last
digit of its count. A strip wider than its space scrolls sideways and keeps the
selected tab in view, also when a page opens on a later tab and its counts
arrive after the first paint:

```tsx
<Tabs label="Users" items={[{ value: "all", label: "All", count: 1204 }, { value: "groups", label: "Groups", count: 12 }]}>
  {(tab) => (tab === "all" ? <UserTable /> : <GroupTable />)}
</Tabs>
<Tabs
  label="Users hub"
  value="groups"
  items={[
    { value: "users", label: "Users", href: "/users" },
    { value: "groups", label: "Groups", count: 12, href: "/groups" },
  ]}
/>
<SegmentedControl
  label="Chart"
  value={mode}
  onValueChange={setMode}
  options={[{ value: "day", label: "Per day" }, { value: "total", label: "Running total" }]}
/>
```

Both work controlled (`value`, `onValueChange`) or uncontrolled
(`defaultValue`). Tabs with `href` render as a navigation strip of links, for
hub pages that span several routes; `value` marks the current one. A segmented
option's `title` is its tooltip ("Last 7 days" for "7D"). Arrow keys move
between tabs and options.

`useCurrentUser()` returns the signed-in user, for filters such as "my tasks".

### Forms

`ResourceForm` places the record form inline: the same inputs, validation,
server errors and conflict handling as the built-in create and edit pages.
Without `id` it creates a record, prefilled from `values` (the other fields
keep their defaults); with `id` it edits
one, loaded by id or taken from `record`. `only` picks the fields, `layout="row"`
lays them out in one line with Save at the end (`showLabels={false}` keeps the
labels for screen readers only, for rows under a labeled first row),
`layout="cells"` places each field in a column of the surrounding CSS grid
(the form is a subgrid, labels stay for screen readers, so a header row above
labels the columns once), `actions` adds buttons next to Save, `onSaved`
receives the saved record, and `navigate` (a path, or a function of the saved
record) opens another admin page after the save, such as the new record.

```tsx
import { ResourceForm } from "@admigo/ui";

<ResourceForm resource="customers" id={customerId} only={["name", "email"]} />;
<ResourceForm resource="tags" values={{ name: "Seasonal" }} onSaved={(tag) => select(tag)} />;
```

`FormField` places one Admigo input, with its label, help and error, inside
your own `react-hook-form` form (render it under `FormProvider`). Name a field
of a resource or an operation to get its input and validation, or describe a
field shape yourself. A relation field opens the shared record picker, a tree
for hierarchies, and takes fixed `filters`. An option source's `dependsOn`
reads the surrounding form's values, so a select scoped by another
`FormField` of the same form (the revisions of the picked source, paged with
Previous and Next) loads once that field has a value, and an `operation`
source's fixed `query` (`{ ready_for_print: 1 }`) is sent with every
options request. `disabledWhen` greys out and `hiddenWhen` leaves out the
options whose row matches, on every page of a paged select too, and both may
compare the row with the form's values through `$form.<field>`
(`hiddenWhen: { field: "id", op: "eq", valueField: "$form.source_id" }`).
`labelHidden` keeps the label for screen readers only (a picker in a panel
heading) and drops the "Optional" note with it, `optionalMark={false}` drops
that note under a visible label, and `icon={false}`
leaves out the leading mail or link icon of an email or URL input:

```tsx
import { FormField } from "@admigo/ui";
import { FormProvider, useForm } from "react-hook-form";

function PrepareBook() {
  const form = useForm({ defaultValues: { source_id: null, copies: 1 } });
  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(prepare)}>
        <FormField
          name="source_id"
          resource="books"
          field="source_id"
          filters={[{ field: "ready", op: "eq", value: true }]}
        />
        <FormField name="copies" field={{ type: "integer", label: "Copies", required: true }} />
      </form>
    </FormProvider>
  );
}
```

`FormRow` lines up a toolbar or inline form: every control in it (inputs,
selects, switches, `SegmentedControl`, buttons) sits on the input box, one
control height and one center line, whether or not it has a label. Labels sit
above that line, a field's help moves into an info tooltip beside its label,
and errors and counters sit outside it. When the row wraps on a narrow screen,
each line lines up on its own: a button alone on the next line sits right
under the line above, not a label's height lower. `ResourceForm` and
`OperationForm` with `layout="row"`, and `EndpointFilters`, use the same row:

```tsx
<FormProvider {...form}>
  <FormRow label="Product label">
    <FormField name="sku" operation="labels.build" />
    <SegmentedControl label="Style" options={styles} value={style} onValueChange={setStyle} />
    <Button type="submit">Build</Button>
  </FormRow>
</FormProvider>
```

`SelectList` is a controlled list to pick one item from, such as a rail of
pages under review: each item has a `label`, an optional `sublabel`, a `media`
slot (a thumbnail) and a `marker: { tone, label }` dot with a spoken label;
`orientation` is `"vertical"` (default) or `"horizontal"`, and arrow keys,
Home and End move between items. With `selectOnFocus` they also pick the item
they move to, for a page rail people step through with the keyboard:

```tsx
<SelectList
  label="Pages"
  items={pages.map((p) => ({ value: p.id, label: `Page ${p.number}` }))}
  value={current}
  onValueChange={setCurrent}
/>
```

`FieldChecklist` is a controlled multi-select over a catalog of fields, such
as the response fields a plan returns: each option has a `label`, its `value`
(shown as a key when it differs), a `description` and `requires`, whose values
are selected with it and locked ("Required by another selected field").
`included` writes the "Always included" line, and the block adds search over
names, keys and descriptions, "{n} optional fields selected", Clear selection,
an empty-selection note (`empty` rewords it) and No matching fields with Clear
search. As a kind input it reads the options from `values`, the form's record
values with `$record` and `$path`, so they follow the item being edited:

```tsx
const columns = defineKind<readonly string[]>({
  name: "column-list",
  match: (field) => field.name === "columns",
  parse: (value) =>
    Array.isArray(value) ? value.filter((item) => typeof item === "string") : undefined,
  text: (value) => value.join(", "),
  input: ({ id, label, value, values, onChange }) => (
    <FieldChecklist
      id={id}
      label={label}
      value={value ?? []}
      onChange={onChange}
      options={fieldsFor(values.$path?.plan)}
      included="id, title, price"
    />
  ),
});
```

`EndpointFilters` edits the query params of an operation as one row of the
same inputs, for a custom section that reads it with `useEndpoint`. Labels,
enum labels, `visibleWhen` and `control` (`"select"` instead of a segmented
control) come from the operation's `fields` override, and a param that is
hidden or empty leaves the value:

```tsx
const [params, setParams] = useState({ period: "all" });
const stats = useEndpoint("groups.statistics", { path: { group }, query: params });

<EndpointFilters
  operation="groups.statistics"
  only={["period", "year", "month"]}
  value={params}
  onValueChange={setParams}
/>;
```

Object fields and lists of objects are edited inside the same forms. An object
shows its parts as a labeled group; a list of short parts (phones, links) is a
row per item; a list whose items hold long text or lists of their own (guide
sections, teaching steps, questions) is a numbered card per item that
collapses to its first line, moves up and down by button or drag, and adds or
removes items within `constraints.minItems` and `maxItems`. `format:
"multiline"` writes a text part in a text area, `format: "line"` keeps any
text field on one line whatever its `maxLength`, `control` picks how a field is
chosen (`"select"`, `"segmented"` or `"radio"` for an enum, `"checkbox"` for a
boolean instead of a switch; a segmented control that does not fit its width
turns into a select, so long labels stay readable on a phone), dotted overrides
(`"content.steps.say"`) tune one part, and a server error at
`content.steps.2.title` marks that input and opens its card. `initial` starts a
field from another record path or a template per kind (see the core README).
A part with `options` inside an item reads its choices from the record the
form works on, so `"content.steps.citation_ids": { options: { kind: "record",
path: "available_citations", labelField: "title", preselect: "first" },
picker: { label: "{title} · page {pages}" } }` gives every step a checkbox grid
of the guide's citations and starts a new step on the first one. A chosen value
the record no longer offers stays in the value, marked "c9 is no longer
available" with a button that removes it; `picker.unavailable: { text: "{label}
is no longer available in the current sources.", remove: "Remove unavailable
evidence", from: { path: "draft_revision.citations", labelField: "title" } }`
names it by its saved row and words the notice and the button. `imageField` and `descriptionField` on
the source give each option a thumbnail and a muted detail line, in checkbox
grids and selects alike. Once an option label runs past 32 characters
("Walnut Sideboard — English handbook · page 12") the grid lists one option
per line with the whole label; shorter labels cut in a narrow column keep the
full text in their tooltip.

Item parts follow their own rules. A part marked `readOnly` (`"content.sections.key":
{ readOnly: true, default: "extra" }`) stays out of the editor and in the value,
and a new item starts with its `default`. `visibleWhen` and `disabledWhen` on a
part read the item it belongs to, so `"content.sections.note": { visibleWhen: {
field: "key", op: "eq", value: "extra" } }` shows the note only on extra
sections. `removableWhen` on the list keeps Remove for the items its rule
matches (`"content.sections": { removableWhen: { field: "key", op: "eq", value:
"extra" } }` protects the base sections), and `format: "lines"` edits a list of
strings in a text area, one item per line, dropping blank lines.

A file field with `file: { accept, maxBytes }` offers only those types in the
file picker and stops a file of another type or over the size with "Choose a
PDF file" or "Choose a file up to 50 MB". While a create or edit sends a file,
the Save bar shows how much is uploaded ("Uploading 42%") with a progress bar.

The built-in record form names what changed in its Save bar ("Changed: Status,
Amount"). Set `display.forms` per resource to word that summary yourself with
`describeChange`, which gets each changed field with its label and the values
before and after, or to pick where Save goes with `afterSave`: `"record"`,
`"list"` or another resource, with `filters` built from the saved record, or
`id` to open one of its records. `path` opens any page instead: a template
filled from the saved record (`"/sources/{id}/revisions/{draft_revision_id}"`,
values URL-encoded) or a function returning a path; when a value is missing or
the function returns `undefined`, Save goes where `to` says, or to the record.
A create from the list's dialog or sheet follows `afterSave` too, and stays
on the list without it.

```tsx
<AdmigoApp
  admin={admin}
  display={{
    forms: {
      orders: {
        describeChange: (changes) => changes.map((change) => change.label).join(" · "),
        afterSave: {
          to: "list",
          filters: (order) => [{ field: "user_id", op: "eq", value: order.user_id }],
        },
      },
    },
  }}
/>
```

`prefill` lists the fields a link may fill on a new record:
`/sources/new?product_id=3&title=Handbook` opens the create page with those
values when `prefill: ["product_id", "title"]`. Values are read as their field
type (numbers, booleans, enum values, relation ids); unlisted or malformed
ones are ignored, the fields the link leaves out keep their defaults, and a
duplicate (`?from=`) takes them over its copied values.

`layout: "steps"` turns the form's `sections` into numbered tabs ("1.
Document", "2. File"). Every step stays mounted, so values and validation
cover the whole form, and a failed Save, on the client or from the server,
opens the step that holds the first error. `oneOf` adds a choice the form
keeps to itself: `[{ label: "Input method", options: [{ label: "PDF upload",
fields: ["file"] }, { label: "Publisher URL", fields: ["url"] }] }]` shows the
fields of the chosen option only, clears the other option's values when the
choice changes, requires the chosen fields and never sends the choice. A form
opens on the option whose fields already hold a value. The choice is a
segmented control for a few options; `control: "select"` (or `"radio"`) on
the group picks another input.

A form marks its optional fields with "Optional" when most of its fields are
required; `optionalMark: false` on `display.forms.<resource>` never shows the
mark. An optional field's input shows its `emptyText` as the placeholder;
`placeholder: false` on the field leaves the input empty while lists and
records still read `emptyText`.
A failed submit lists the failing fields under "Fix 2 fields to continue:"
when two or more fail; a single failing field shows only its own message and
takes the focus. `copy.invalid` on `display.forms.<resource>` words that line
for a resource form ("Review the highlighted fields."), and an operation's
`errors["422"]` words it for the operation's form; worded copy shows even for
one failing field. The operation's `form.errorSummary:
"server"` shows that summary only once the server refused the fields (a
422), leaving checks in the browser to the messages under each field; a
resource's create and edit forms (page and dialog) follow it from their bound
create or update operation. A
field's `messages` (core) words its own checks by code.
`submitWhen: "valid"` on `display.forms.<resource>` keeps Save (or Create)
disabled until the form is valid, and `"changed"` until something changed, on
the create and edit pages and dialogs, as `form.submitWhen` does for operation
forms. `submitWhen: { when: <rule> }` enables it once that rule holds instead,
in the same rules language as `visibleWhen` and notices, and leaves the other
fields to the checks on submit: `{ when: { all: [{ field: "product_id", op:
"notEmpty" }, { field: "price_list_id", op: "notEmpty" }] } }` lets "Add source"
start once the product and price list are chosen, while a missing title or file
is reported when it is pressed.

```tsx
<AdmigoApp
  admin={admin}
  display={{
    forms: {
      sources: {
        layout: "steps",
        sections: [
          { title: "Document", fields: ["product_id", "title"] },
          { title: "File", fields: ["file", "url"] },
        ],
        oneOf: [
          {
            label: "Input method",
            options: [
              { label: "PDF upload", fields: ["file"] },
              { label: "Publisher URL", fields: ["url"] },
            ],
          },
        ],
      },
    },
  }}
/>
```

`copy` words the create and edit flow of one resource in place of the generic
"New order" and "Save changes". `create` takes `label` (the list's create
button and ⌘K), `title` (the page heading, breadcrumb and create dialog),
`description` (a line above the fields), `submit`, `submitting` (the button
while it saves), `uploading` (a line next to the upload bar while a file is
sent, a template with `{percent}`: `"Upload {percent}% — file transfer only.
Processing shows in the list."`) and `done` (the toast after it saves). `edit` takes the same
keys but `label`; its `title`, `description` and `submit` are templates filled
from the record (`"Edit {name}"`, `"Prices for {product_name}"`, `"Save {name}"`)
the same way on the edit page and in every edit dialog (opened from the record
page, a list row or a related list); a title or submit whose value is missing
falls back to the default, and such a description is left out.

`edit: "dialog"` edits a record in a dialog over the page it was opened from
(the record page's Edit button, the row Edit action and the E shortcut) instead
of the edit page, titled and described by `copy.edit`. `open: "edit"` makes a
row click open that form, for small lists whose records have nothing to read
beyond their fields (publishers, tags). It works in related lists too: a child
without a record page of its own (price lists listed on a product) opens its edit
dialog from a row or title click instead of a missing page, and that dialog and
the row menu's Edit take `copy.edit` (`title: "Edit {title}"`, a `description`
template such as `"{product_name}"` over a field derived from `{$parent.name}`).

Every form that edits an existing record (the edit page, the edit dialog and
`ResourceForm` with an `id`) keeps Save disabled until a value changes, and
`copy.edit.done` words the toast after a save (`done: "Saved"`).

`create: { render }` puts a flow of your own behind the list's create button
(and ⌘K's), in a dialog over the list worded by `copy.create`: `render`
receives the list's `filters`, `values` (its equality filters as field values,
such as the product the list is filtered to) and `close`. `?create=1` on the
list's address opens it, as it opens the built-in create dialog; that dialog
also starts from the list's equality filters, and the fields the filters leave
out keep their defaults.

```tsx
forms: {
  "print-books": {
    create: { render: ({ values, close }) => <PrepareBook product={values.product} onDone={close} /> },
    copy: { create: { label: "Prepare book", title: "Prepare a print book" } },
  },
}
```

```tsx
<AdmigoApp
  admin={admin}
  display={{
    forms: {
      sources: {
        create: "dialog",
        copy: {
          create: {
            label: "Add source",
            title: "Add official source",
            description: "Select compatible rules and record verified provenance.",
            submit: "Add source",
            submitting: "Adding source…",
            done: "Source added",
          },
          edit: { title: "Edit {title}", submit: "Save source", done: "Source saved" },
        },
      },
    },
  }}
/>
```

### Custom pages

`pages` adds your own routes inside the shell. A page with a `label` (and an
optional `icon` element) joins the sidebar, the top bar menus, ⌘K, the
breadcrumbs and the document title; it sits after Home, or inside a group when
`display.navigation` lists its path among the group's items. Paths may take
params (`/sources/$source/revisions/$revision`); read them with
`useRouteParams()`. Pages with params stay out of the navigation.

The blocks below work against any operation of your API, not only resources:

| Block                      | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useEndpoint(id, opts)`    | reads an operation: `{ data, status, error, stale, fetching, updatedAt, refetch }`. `path`, `query`, `body`, `enabled`, `select` (types `data`), `refetchInterval` (ms, `false`, or a function of the data), `initial` (an answer already in hand, such as an action's result, shown without fetching it again). `paged: { param?, perPage?, perPageParam?, lastPage?, total? }` sends the page (`page`, `per_page` by default), reads the page count or total from the answer by path and returns `paging` for `DataTable`; the page goes back to 1 when the other input changes. Keeps the last data marked `stale` while the input changes or a switch fails, pauses polling in background tabs and refetches after every save, action or finished job.                                                                                                                                                                                                                                                |
| `RefreshButton`            | `endpoint={state}` (or a list) refetches what the page reads; `showUpdated` writes "Updated {time}" beside it; `every` names the polling interval in its tooltip. `RefreshNotice endpoint={state}` (or a list) stays hidden until a refresh fails while earlier data is shown, then says "Couldn’t refresh. Showing data from {time}." (`message` rewords it; `{time}` is when that data came) with Try again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `useFormat()`              | formats like the rest of the admin, following `format` on `AdmigoApp`: `number(value, { digits })`, `money(value, { currency, digits, scale, exponent, sign })`, `percent`, `duration(ms, { precise: true, spaced: true })`, `date` (`date(value, { style: "day" })` writes "Oct 28" without the year), `dateTime`, `relative` (`relative(value, { style: "strict" })` counts whole units: "7 days ago", "1 month ago"; `{ suffix: false }` drops "ago": "6 days"), plus `locale`, `currency` and `timeZone`. `scale: "minor"` reads the amount in the currency's minor unit, like `scale: "minor"` on `Metric`, `Chart` and `DataTable` columns: `money(1234, { scale: "minor" })` is "€12.34", `money("125437500", { scale: "minor", exponent: 6 })` is "$125.44", `digits: "exact"` writes "$125.4375", `sign: "always"` writes "+$1.00" and "−$0.002", and an amount under one cent keeps its digits ("$0.0042"). Use it for numbers and dates inside hints and sentences; never format them by hand. |
| `useSearchState(name)`     | `[value, set]` kept in the address (`?q=…`), so a reload or a shared link keeps the page's lookup; `set(undefined)` removes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Button`                   | `variant` (`primary`, `secondary`, `ghost`, `danger`, or `link` for underlined text inside a sentence), `size`, `icon`, `pending`, `disabled`, `onClick`; with `href` (and `download`, `target`) it is a link that looks the same, and an admin path (`href="/orders?status=paid"`) opens in place through the router.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `Status`, `Hint`, `Kbd`    | `Status` is a tag with a `tone` (`neutral`, `info`, `positive`, `warning`, `danger`) and the shared glyph for values the page computes, `variant="note"` a whole line of text beside a toned icon (`icon` replaces the glyph); `Hint content` explains any element on hover and keyboard focus. `Kbd` draws a key cap for a keyboard hint (`Pages <Kbd>J</Kbd> <Kbd>K</Kbd>`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `Callout`                  | a toned note box: `title`, `tone` (`info`, `positive`, `warning`, `danger`), body as `children` (text or a list), `action` and `icon`; danger reads as an alert, the rest as a status. Record notices and list banners use it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ChangedNotice`            | `useChangedSince(identity, dirty)` remembers what the person started from once they begin typing (`dirty`) and returns `{ changed, accept }`; `changed` turns true when `identity` (a version, checksum or key of what they review) moves on underneath. `<ChangedNotice guard={guard} />` then shows a warning callout, "This changed since you started", with Continue with the current version (`accept`, then `onAccept`); `title`, `children` and `actionLabel` reword it. Hold the decision buttons with `disabled={guard.changed}` so a review typed against an older table is not sent.                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Stack`, `Text`            | layout and copy without CSS: `Stack` lines its children up in a `direction` (`column`, `row`) with a token `gap` (`none`, `xs`, `sm`, `md`, `lg`), `align`, `justify` and `wrap`, a `label` names it as a group for screen readers, or side by side in `columns` (a count of equal columns or grid tracks such as `"4.5rem 1.15fr 1fr"`, the same as `DashboardRow columns` but without rules between them, one under another below 1100px); `Text` writes copy with a `tone` (`default`, `strong`, `muted`, `subtle`, `info`, `positive`, `warning`, `danger`), `size` (`xs`, `sm`, `md`), `weight`, `mono`, `clamp` (lines, with an ellipsis) and `preWrap` (keeps line breaks); a word or token too long for its line wraps instead of running past the edge, and `mono` text such as a hash or an id breaks at any character.                                                                                                                                                                         |
| `Preformatted`             | raw text (a compiled page, a transcript, a log) in monospace on a tinted surface with its line breaks; `label` names it for screen readers, `maxHeight` (px) scrolls it inside that height and `font="sans"` sets raw markdown or prose in the interface font.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ItemList`                 | rows from any endpoint as a list of items people read rather than compare: `items: [{ id, title, href, media, meta, description, quote, status, actions, children, tone }]` (a picture or favicon, a meta line above the title, or below it with `metaPlacement="below"` for revision rows, a two-line description, a quoted excerpt, a status beside the title, buttons, and any extra block such as `Facts`; `tone` takes the `DataTable` `rowTone` tones, `accent` drawing a bar at the start of the live row), `details` (any block, such as `Facts value={row.payload}`, shown under the row behind a Details toggle; `detailsLabel` rewords it), `label` for screen readers and `empty` (text or your own block). `items={undefined}` shows loading rows. Use `DataTable` when people sort and compare columns.                                                                                                                                                                                     |
| `FieldValue`               | one field value rendered the way the lists render it: `resource`, `field`, `value` and the `record` it belongs to (for tones, secondary lines and links). Statuses take their `display.statuses` color, enums their labels (a short `surfaces.list.enumLabels` label shows the full one on hover), relations the record by name, dates their `format`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `Facts`                    | label and value rows (`items: [{ label, value, hint, aside }]`, `aside` at the end of the value), like record facts; an empty value reads Unknown, a tag or badge value keeps its own width, `title` heads them like a section, and `layout="stacked"` puts each label above its value. `value={payload}` adds an object as rows before `items`: nested keys read `old.price`, array items `lines[0].sku`, lists of plain values join with commas and empty values read "—".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `JsonViewer`, `CopyButton` | read-only JSON with folding for raw answers; a copy-to-clipboard button with its confirmation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `useAction(id, opts)`      | runs an operation: `{ run(input?), pending, error, feedback }`. `confirm` (text or `{ title, body, confirmLabel, pendingLabel, typeToConfirm, tone }`; without it the operation's configured `confirm` copy applies), `success` (toast text, a function of the result, or `false`), `navigate` (a path or a function of the result), `result` (the [result dialog](#operation-results) settings, the operation's own by default, `false` for none), `feedback: "inline"` (keeps the outcome as `feedback` instead of a toast, shown by `ActionButton` beside itself), `onFinished` (called once the operation is over with `{ ok, answer, message, error }`, `error` the failed call's `AdminError`: right away for a plain answer, after the job for an accepted job, with its final poll answer and message). Opens the operation's input form when it takes inputs and `run` gets no `body`; same dialogs, toasts, job progress and refresh as built-in actions.                                       |
| `ActionButton`             | a button for `useAction`: `operation`, `input`, `label`, `pendingLabel` (its label while running), `pendingText` (a status line beside it while running, "Submitting review…"), `validate` (checks the page's own values on press: a returned message shows as an alert beside the button and the run is skipped; `validateAs="callout"` shows it as a danger `Callout` instead, at `feedbackTarget` when given), `validateForm` (inside your own `FormProvider`, checks its `FormField`s first, required ones included, focuses the first invalid one and skips the run), `disabled` with `disabledReason` (a tooltip), `icon`, `variant`, `size`, `feedbackTarget` (a ref to the element that shows the outcome), `open` (`{ path, label }`: once the operation answers with a URL at `path`, the button becomes a link with `label` that opens it in a new tab, for signed links granted on demand) and the `useAction` options.                                                                       |
| `ActionFeedback`           | the outcome of a `useAction` with `feedback: "inline"`: `feedback` (its `feedback`), `className`; a status line for a success, an alert with the reload button the operation's `errors` copy offers for a failure.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `Dialog`                   | `title`, `description`, `children`, `footer`, `size`; opens from `trigger` (text for a button, or your element) or `open`/`onOpenChange`; `disabled` with `disabledReason` keeps the trigger visible but disabled, with the reason as a tooltip. Like every dialog of the admin (action forms, confirmations, editors), it never grows past the viewport: the body scrolls while the title, the close button and the footer stay in view.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `Disclosure`               | a section people show and hide: `title`, `description`, `actions` beside the title, `defaultOpen` or `open`/`onOpenChange`, `remember` (a key that keeps the state between visits). Rotating chevron, animated height, `aria-expanded` and keyboard built in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `Progress`                 | how far something is: `value`, `max` and an accessible `label` draw a short meter with `done/total` in tabular numbers, positive once complete (`tone` overrides, `tone="neutral"` stays gray); `text` words the count instead ("3 / 8 clips ready", also read out by screen readers) and `layout="stacked"` puts it above a bar that fills the width; `showLabel={false}` drops the count and lets the bar fill its container (the count stays in the meter's spoken value). Fields with `format: "progress"` render through it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `EmptyState`               | what a page or section shows when it has nothing: `title`, `description`, `icon` (shown in a small tile), `tone` (`neutral`, `success`, `warning`), `action` (a button or link) and `variant` (`"card"` frames it in a card with a round icon and a larger title, for a page that is all clear). The built-in lists, views and related lists show this same block; pass it as `empty` to `DataTable`, `RecordList` or a view for a section of your own.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ErrorState`               | what a page shows when the read it depends on failed: `error` (an `AdminError` or anything thrown), `onRetry` (adds Try again where retrying can help), `level` (heading level, 2 by default) and `className`. It words the failure by kind (offline, server error, no access, not found, changed meanwhile) like the built-in record pages do; render it once in place of the page rather than in each widget. `variant="alert"` draws it as a red inline alert (title, optional line, Try again at its end) for a failure above content that stays, and `messages` words it your way, `{ default: { title, description }, server: { … } }` by kind (`network`, `server`, `forbidden`, `notFound`, `conflict`, `unauthorized`, `validation`, `generic`); a custom title on the alert drops the built-in line. `Dashboard` takes the same `error` and `onRetry` and shows it in place of its rows under its title.                                                                                        |
| `toast`                    | `toast.success(text, { description })`, `error`, `warning`, `info` in the app's toaster.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `useRecordPeek()`          | `open(resource, id)` and `close()`: the record peek over the page, or the record page on a phone. `RecordList open="peek"` opens its rows this way.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `usePageCrumbs(crumbs)`    | sets the breadcrumbs: `{ label, to? }`, `{ resource }` (its list) or `{ resource, id }` (a record shown by its title). The last crumb is the page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `usePageTitle(title)`      | names the browser tab with your words (`"Review handbook revision"`) in place of the crumb trail; the brand and the `document` template still apply.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `useRecordHref()`          | `(resource, id, { tab, action, item, query })` builds a record link under the base path. `tab` opens a related tab (or scrolls to that section), `action` opens the record with that operation's dialog, and `item` with `action` opens a nested item's operation (`itemOperations`) for the item of that key; a key the record lacks opens only the item `create`. A linked action always asks first (dialog or confirmation), whatever its confirm settings, and both params leave the URL when it opens.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `useNavigateTo()`          | `navigateTo(href)` opens an admin path (`"/orders?customer=42"`, or a `useRecordHref` link) without reloading the page, and a full `https://` URL in place. For custom pages that move on after their own logic.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `SignedImage`              | `<SignedImage operation="assets.grant" input={{ path: { asset: id } }} path="data.url" alt width height />` shows an image behind a private signed URL the operation grants: a placeholder in the image's ratio while it loads, one new grant when the image fails (an expired URL), then Refresh image. `onLoad` runs once the image has loaded, for a page that waits for it (a review that opens only once the page scan is on screen).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `Markdown`                 | GitHub-flavored markdown in the admin's typography; raw HTML is left out and script links never run. `html` renders sanitized HTML too (off by default); `citations` turns `[1]`-style markers into superscript numbers (`data-slot="citation-marker"`). Images never load from another host by default: `images` is `"same-origin"` (the default: same-origin and inline data images show, any other image shows as its alt text, host and an Open image link), `{ allow: ["cdn.example.com"] }` (also those hosts), `"link"` (every image as a link), `"block"` (alt text only) or `"inline"` for trusted text on your own pages. Links open only `http`, `https` and `mailto` addresses, with `rel="noopener noreferrer nofollow"`; other schemes stay plain text. Markdown and HTML fields, their editor preview and record sections render through it.                                                                                                                                               |

`display.badges` puts counts from an operation on navigation items. Each source
names the operation, an optional `query`, an `interval` (60 s by default,
`false` to refresh only after saves) and `counts` from a resource name or page
path to a dot path, a list of paths to add up, or a function of the data.
Counts over 99 read "99+", zero hides the badge, and `describe` words the
tooltip and screen reader text.

A full page fed by one endpoint, with the period, numbers, a chart, a table,
an action and a badge:

```tsx
import {
  ActionButton,
  AdmigoApp,
  Chart,
  Dashboard,
  DashboardRow,
  Dialog,
  RecordList,
  Sparkline,
  useEndpoint,
  usePeriod,
  useRecordHref,
} from "@admigo/ui";
import { ChartLineData01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

interface Pulse {
  readonly questions: number;
  readonly trend: readonly { readonly date: string; readonly questions: number }[];
}

function PulseNumbers() {
  const period = usePeriod();
  const pulse = useEndpoint("dashboard", {
    query: { from: period.start ?? "", to: period.end },
    select: readPulse,
    refetchInterval: 60_000,
  });
  const href = useRecordHref();
  return (
    <>
      <DashboardRow title="Questions" columns={2} period>
        <Sparkline
          label={`${pulse.data?.questions ?? 0} questions`}
          data={pulse.data?.trend}
          x="date"
          y="questions"
        />
        <Chart
          kind="bar"
          label="Questions per day"
          data={pulse.data?.trend}
          status={pulse.status === "error" ? "error" : "ready"}
          onRetry={pulse.refetch}
          x="date"
          series={[{ key: "questions", label: "Questions" }]}
        />
      </DashboardRow>
      <DashboardRow title="Waiting" columns={1}>
        <RecordList
          resource="orders"
          filters={[{ field: "status", op: "eq", value: "paid" }]}
          open="peek"
        />
      </DashboardRow>
      <footer className="flex gap-2">
        <ActionButton
          operation="reports.rebuild"
          confirm="Rebuild the report?"
          success="Report queued"
        />
        <Dialog title="Daily data" trigger={<button type="button">View daily data</button>}>
          <DailyTable rows={pulse.data?.trend} />
        </Dialog>
        <a href={href("orders", 42, { action: "orders.refund" })}>Refund the last order</a>
      </footer>
    </>
  );
}

<AdmigoApp
  admin={admin}
  pages={[
    {
      path: "/pulse",
      label: "Pulse",
      icon: <HugeiconsIcon icon={ChartLineData01Icon} />,
      element: (
        <Dashboard title="Pulse" period="30d" presets={["7d", "30d", "90d"]}>
          <PulseNumbers />
        </Dashboard>
      ),
    },
  ]}
  display={{
    navigation: [{ label: "Insights", items: ["/pulse", "orders"] }],
    badges: [
      {
        operation: "navigation-badges",
        counts: { orders: ["data.to_ship", "data.held"], "/pulse": "data.alerts" },
        describe: { orders: (count) => `${count} orders to ship` },
      },
    ],
  }}
/>;
```

`OperationForm` renders an operation's form inline, the same inputs, runtime
rules, validation and server errors as the dialog `ActionButton` opens (both
are one implementation). The fields of an operation bound to a resource (its
`resource`, from the importer or `operations.<id>.resource`) follow that
resource's field display settings, so `display.fields.clients.country.kind:
false` keeps a plain input in a Details section that renders the update
operation, as on the edit form. Pass `input` for path and query parameters, `values`
to prefill the body and `record` for the record the form works on (what
`{ kind: "record" }` options and `$record` paths read); it toasts the result, takes the `success` and `navigate`
options of `useAction`, names its button with `submitLabel` and, while it
runs, `pendingLabel`, keeps it disabled until the form is `"valid"` or
`"changed"` with `submitWhen` (the operation's `form.submitWhen` by default;
`"changed"` also names the changed fields, or says `dirtyHint` instead, such as
"Unsaved changes", which the operation's `form.dirtyHint` sets too), and calls `onDone` with the answer. `onFinished`
reports the end of a background job the form started (`ok`, the final poll
`answer` and the job's `message`), so a page can show the link a job prepared
without polling it again.

A read (`get`) operation runs as a lookup: the form asks for its path and query
parameters that `input` leaves open, with each parameter's own limits, and
sends them in the URL without a body, so a report by SKU needs no hand layout:

```tsx
<OperationForm operation="products.report" layout="row" submitLabel="Report" onDone={setReport} />
```

A placed action shows disabled while its `disabledWhen` rule holds, with
`disabledReason` (a template over the record) as a tooltip on the button or a
line under the menu item; each of `variants` may set its own `disabledWhen`,
`disabledReason` and `destructive`, so "Disable" asks first and "Enable"
runs at once.

An operation's `confirm` copy (`title`, `body`, `submit`, `pending`) titles,
describes and names its form dialog too, whether a built-in action or an
`ActionButton` opens it, placed or not, and `form.order` sets the order of its
fields. `form.sections` groups them under headings, with the shape of
`display.forms.<resource>.sections`, in the dialog and in `OperationForm`: an
inner array puts its fields side by side on one line (stacked on a phone), so
`sections: [{ title: "Pagination", fields: [["perPage", "maxPage"]] }, { title:
"History access", fields: [["historyFrom", "historyDays"]] }]` reads as two
headed groups of paired inputs. Inside a dialog every field and its hint span
the dialog's content width, short ones (amounts, numbers, dates) too; pair
short fields this way rather than narrowing them. `form.width` sizes the
dialog: `"sm"` (448px), `"md"` (576px) or `"lg"` (672px), always inside the
screen on a phone. Left out, a form with paired fields opens `"lg"`, one with
sections but no pairs `"md"`, and any other `"sm"`. `confirm.facts: [{ label: "Request", value: "{name} · {kind}" }]` sums
up the record in a muted box at the top of the dialog, the values templates
over the record with filters and formats (`{locale|upper}`, enum labels,
dates); `confirm.factsLayout: "stacked"` puts each label above its value, and a
fact's `aside: "{locale|upper}"` shows a short unlabeled value at the end of
the fact ("Concordia" with "EN" beside it). A
field's `helpLink: { label: "Search Northwind", href:
"https://northwind.example/search?q={name}" }` adds a link after its
description that opens in a new tab, filled from the record the form works on
and the typed values; `{helpLink}` in the description places it inside the
sentence ("{helpLink} and paste the number from its URL."). A field with a
`maxLength` counts its typed (trimmed) text beside its label; `{count}` and
`{limit}` in its description move that count into the hint line instead
(`description: "{count} / {limit}. Visible to admins only."` reads "12 / 500.
Visible to admins only."). While the field shows an error, the error takes
the hint's place, and the input's `aria-describedby` points at the error.

A failure while a form or confirm dialog is open stays in it: the dialog keeps
the typed values and shows an alert with the operation's `errors` copy for the
status and server code (`"409:already_queued"`), or else the server's message.
A copy with `reload: true` adds "Load current version" (or its `reloadLabel`,
"Load current revision"), which reads the record again and keeps the input, so
a stale `expected_version` is sent fresh. With no dialog open the failure is a
toast naming the action, with the server's message beneath it and the same
reload button when the copy offers one; with `feedback: "inline"` it is an
alert beside the `ActionButton` with that button. `confirm: { closeOnError:
true }` closes the confirm on a failure and reports it the same way instead.
`ActionButton feedbackTarget={ref}` shows the outcome inside another element,
such as under the meta row, and `onReload` runs after the reload, for a page
that keeps state of its own. With `useAction`, render `<ActionFeedback
feedback={action.feedback} />` wherever the outcome belongs, under a list for
example.

An operation's `acknowledge: "I checked the citations"` adds a consent checkbox
to its confirm and form dialogs that keeps the submit disabled until checked;
`{ label, resetOn: ["content_version"] }` clears it again when one of those
record fields changes. An `OperationForm` starts fresh when its `input` moves
to another record, so a reason typed for one candidate is never sent for the
next.

```tsx
<OperationForm
  operation="users.grants.store"
  input={{ path: { user: userId } }}
  layout="row"
  onDone={() => grants.refetch()}
/>
```

#### Utility classes

The stylesheet is already built, so a page can only use the Tailwind classes it
ships. These are guaranteed, in both `styles.css` and `styles.scoped.css`; a
class joins a name with a step (`mt-4`, `md:grid-cols-2`). Any other class may
disappear in a release: write your own CSS for it, with the theme's variables.

| Use         | Prefixes    | Classes                                                                                      | Steps                                                                                                                                    |
| ----------- | ----------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Display     | `md:` `lg:` | `block` `flex` `grid` `hidden` `flex-col` `flex-row`                                         |                                                                                                                                          |
| Columns     | `md:` `lg:` | `grid-cols`                                                                                  | `1` `2` `3` `4`                                                                                                                          |
| Spans       | `md:` `lg:` | `col-span`                                                                                   | `2` `3` `full`                                                                                                                           |
| Flex        |             | `flex-1` `flex-wrap` `shrink-0` `inline-flex`                                                |                                                                                                                                          |
| Alignment   |             | `items`                                                                                      | `start` `center` `end` `baseline`                                                                                                        |
| Alignment   |             | `justify`                                                                                    | `start` `center` `end` `between`                                                                                                         |
| Spacing     |             | `gap` `gap-x` `gap-y` `p` `px` `py` `pt` `pb` `mt` `mb` `my`                                 | `0` `1` `2` `3` `4` `5` `6` `8`                                                                                                          |
| Pushing     |             | `mx-auto` `ms-auto`                                                                          |                                                                                                                                          |
| Width       |             | `w-full` `w-fit` `min-w-0`                                                                   |                                                                                                                                          |
| Width       |             | `max-w`                                                                                      | `sm` `md` `lg` `xl` `2xl` `4xl` `6xl` `full`                                                                                             |
| Height      |             | `h`                                                                                          | `48` `64` `72` `96` `full`                                                                                                               |
| Text size   |             | `text`                                                                                       | `2xs` `xs` `sm` `base` `lg` `title` `xl` `2xl`                                                                                           |
| Text align  |             | `text`                                                                                       | `start` `center` `end`                                                                                                                   |
| Text weight |             | `font`                                                                                       | `normal` `medium` `semibold` `bold` `mono`                                                                                               |
| Text        |             | `tabular-nums` `truncate` `whitespace-nowrap`                                                |                                                                                                                                          |
| Text color  |             | `text`                                                                                       | `text-strong` `text` `text-secondary` `text-tertiary` `foreground` `muted-foreground` `primary` `success` `warning` `destructive` `info` |
| Surface     |             | `bg`                                                                                         | `background` `canvas` `card` `popover` `fill-subtle` `fill` `muted` `accent` `primary`                                                   |
| Border      |             | `border` `border-t` `border-b` `border-border` `border-border-subtle` `border-border-strong` |                                                                                                                                          |
| Corners     |             | `rounded`                                                                                    | `sm` `md` `lg` `full`                                                                                                                    |
| Pictures    |             | `aspect-4/3` `aspect-square` `aspect-video` `object-contain` `object-cover`                  |                                                                                                                                          |
| Overflow    |             | `overflow-hidden` `overflow-x-auto`                                                          |                                                                                                                                          |

### Settings documents

An id-less settings endpoint (`GET` and `PUT /maintenance`, triggers such as
`POST /system/sync/run`) is imported as a settings document and gets its own page
in the navigation: one form over the document, its triggers as buttons, and
the form loaded again after saving. Required query parameters of the read, such
as `?edition&locale`, become a key bar above the form, locked while the form has
unsaved changes, with Discard next to Save. Nested arrays of the document are
edited in place. Poll a status document with `display.documents`, or place the
page yourself with `SettingsDocument`:

```tsx
<AdmigoApp admin={admin} display={{ documents: { "system-tax-sync": { poll: 30_000 } } }} />;

<SettingsDocument document="email-content" keys={{ locale: "pl" }} />;
```

A document without a write shows its values as read-only facts. Rename,
declare or drop documents in the core config (`documents`, `exclude`).

### Tuning the building blocks

Each layer is optional; take only the one you need.

1. **Defaults.** Without options, a block derives its numbers from the
   resource: status field, money and number fields, due dates.
2. **Options.** Pick the metric, field, filters, period, polarity and
   `format`; `MetricsBand` takes `metrics` (or `true`/`false`) and
   `onFilter` for what a click does.
3. **Slots.** Every widget takes `className`, `actions` (placed in its
   header) and `empty` (shown instead of the default empty state).
   `MetricsBand` accepts a `custom` tile with a `render` function.
4. **Headless hooks.** `useAggregate(resource, request)` and
   `useMetric(options)` return the data, status and formatting for fully
   custom markup. `useAggregate` cuts time buckets in `format.timeZone` the
   same way dashboards do (see "Formats and time zone").
5. **Controlled state.** `Dashboard` keeps its period in the URL; pass
   `value` and `onPeriodChange` to own it.

```tsx
<MetricsBand
  resource="orders"
  metrics={[
    { kind: "breakdown", field: "status" },
    {
      kind: "custom",
      label: "Paid share",
      render: ({ filters }) => <PaidShare filters={filters} />,
    },
  ]}
/>;
<Metric resource="orders" metric="sum:total" format={(value) => `${value.toFixed(0)} EUR`} />;
```

The band appears on its own only where it helps: resources with a status
workflow, an amount or due dates and at least two numbers beyond the total.
Lookups, people, comments, logs and events get no band unless
`display.metrics` turns it on.

### Custom field kinds

A field kind says how one kind of value is shown, edited, filtered and
written as text. Register it once with `defineKind` and pass it to
`AdmigoApp`; every surface then uses it: table cells, board, gallery and
directory cards, the phone list, record facts and the peek, forms and
inline editing, filter chips and their value editor and the ⌘K subtitle.

```tsx
import { AdmigoApp, defineKind } from "@admigo/ui";
import type { KindInputProps, KindValueProps } from "@admigo/ui";

function Stars({ value, text }: KindValueProps<number>) {
  return (
    <span role="img" aria-label={text}>
      {"★".repeat(value)}
      {"☆".repeat(5 - value)}
    </span>
  );
}

function StarsInput({ id, value, label, onChange, onBlur }: KindInputProps<number>) {
  return <StarPicker id={id} label={label} value={value} onChange={onChange} onBlur={onBlur} />;
}

const rating = defineKind({
  name: "rating",
  match: (field) => field.format === "rating",
  parse: (value) => (typeof value === "number" ? value : undefined),
  text: (value) => `${value} of 5 stars`,
  cell: Stars,
  input: StarsInput,
  validate: (value) => (value === null ? "Rate the product" : undefined),
  filter: { operators: ["gte", "eq"] },
});

<AdmigoApp admin={admin} kinds={[rating]} />;
```

| Part       | Used for                                                                                  |
| ---------- | ----------------------------------------------------------------------------------------- |
| `parse`    | turns a stored value into yours; a value it rejects falls back to the plain value         |
| `text`     | the value as words: ⌘K, filter chips, the error fallback and the `text` prop for aria     |
| `match`    | detects the kind from field metadata (`type`, `format`, `name`, constraints)              |
| `icon`     | a component for the field icon in the filter menu                                         |
| `cell`     | compact value in lists, cards and the phone list; `value` overrides it in record facts    |
| `input`    | the form and inline editor control; works with react-hook-form through `value`/`onChange` |
| `validate` | a message when the value is wrong, shown under the field                                  |
| `filter`   | the operators to offer, in order (only those the backend supports), and the value editor  |

`text`, `validate` and every component get the admin's formatter as `format`:
everything `useFormat()` returns (`number`, `money`, `percent`, `duration`,
`date`, `dateTime`, `relative`, `locale`, `currency`, `timeZone`) plus
`country` and the `resource`, so a kind follows the app's `format` setting,
date patterns and `hour12` included:

```tsx
const price = defineKind<number>({
  name: "money",
  parse: (value) => (typeof value === "number" ? value : undefined),
  text: (value, field, format) => format.money(value),
  cell: ({ text }) => <strong>{text}</strong>,
});
```

Name a kind per field with `display.fields.<resource>.<field>.kind` when no
matcher fits; an unknown name shows the plain value, and `kind: false` turns
a detected kind off for that field (a `country` column that stays a plain
two-letter code with a text input). The built-in kinds are
`color`, `markdown`, `html`, `country`, `money`, `phone`, `date`, `datetime`, `relation`,
`image` and `tags`. Markdown and HTML fields (`format: "markdown"` or `"html"`)
read as one plain line in lists, render sanitized on record pages and are
edited with Write and Preview tabs or a rich text editor. `markers: "citations"`
on a markdown field sets `[1]`-style citation markers apart as superscript
numbers on record pages and in message thread bodies. Record values and thread
bodies are untrusted text: their images from other hosts show as links and
never load on their own. JSON fields show a
folding, read-only viewer on record pages and a JSON editor that checks the
syntax in forms. Country codes (`country`, `*_country` or `format: "country"`)
show a flag and the country name in the interface language and are picked
from a searchable list.
A kind with the name of a built-in one replaces only the parts it defines and
keeps the built-in detection, as `price` above does for every money field;
`defineKind({ name: "color", parse, text, cell })` keeps the color picker. A
part that throws shows the kind's text in that cell only; the page keeps
working.
A custom kind whose `match` picks the items of a string list (its `items`
field, such as `allowed_ip` under `allowed_ips`) checks each typed or pasted
entry: `validate` refuses it by name ("300.1.1.1 not added: Enter an IPv4
address or range"), `text` is the canonical form that is stored, once.

```tsx
<AdmigoApp
  admin={admin}
  kinds={[rating]}
  display={{ fields: { products: { rating: { kind: "rating" } } } }}
/>
```

Record images (an `image` field, or a string named like `thumbnail_url`, `cover`
or `logo`) show contained on a neutral backdrop everywhere; people's avatars fill
their circle. Set `display.fields.<resource>.<field>.fit` to `"cover"` to crop a
field's images instead.

`display.fields.<resource>.<field>.as` picks how a short value reads in cells:
`"text"` writes a kind or enum value (a `type` or `kind` field, a derived
"Base product" or "Accessory") as muted text instead of a chip, and `"chip"` shows
a plain string as a chip, in cells as well as record facts and sections. On a
list of values (enum flags, tags) `"text"` writes them on one line joined with
" · " ("Owned · Wants to test"); its column is sized to that whole line in
lists and related lists, and when the row is too crowded for it the line wraps
in the cell instead of being cut off. A
fact or section field read through a relation (`"attempt.stage"`, where
`attempt` points at `assistant-attempts`) takes the settings of the field it
reaches (`display.fields["assistant-attempts"].stage`) unless its own path has
some. `clamp: { lines: 2 }` wraps a title or text cell to
that many lines and keeps the whole text in its tooltip, for titles that are
questions or sentences. `width: 260` gives a column at least that many pixels
in lists and related lists (a status badge with a product id under it), while
the table still fits the rest around it.

A list of objects on a record page reads the way people use it.
`display.fields.<resource>.<list>.as` takes `"chips"`, `"cards"` (an image, a
linked title and a caption), `"disclosure"` (each item folds open), `"numbered"`
(an evidence list numbered like `[n]` markers) or `"table"`. `item` holds the
templates for each part, over the item's fields; an array joins its filled parts
with " · ". `limit` keeps the first items and offers the rest ("+N more" with a
tooltip for chips, Show all otherwise), and the field's `emptyText` shows for an
empty list, in every presentation including the default items table
(`candidates: { emptyText: "No products proposed." }`); without it an empty list
is left out of the page. An image that fails to load (a dead cover URL) shows the neutral
image placeholder instead of the browser's broken-image box, in cards, galleries,
the record image and hero, option thumbnails and leaderboards. A list of images
(editions or accessories with covers) that would otherwise open as a gallery
reads the same way once `as` is set:

```tsx
display={{
  fields: {
    guides: {
      citations: {
        as: "disclosure",
        item: {
          title: "{title}",
          secondary: "p. {page}",
          quote: "{quote}",
          meta: ["{publisher}", "{edition}"],
          links: [{ label: "Review original source", href: "/sources/{source_id}" }],
        },
      },
    },
    products: { accessories: { as: "cards", item: { title: "{name}", image: "{cover}", link: "/products/{slug}" }, limit: 6 } },
  },
}}
```

`ObjectList` is the same renderer for a custom page:
`<ObjectList as="numbered" items={citations} item={{ title: "{title}" }} />`.
Item templates word values by the list's item fields: an override such as
`"citations[].label": { enumLabels: { original_text: "Original quote" } }`
turns `{label|label}` into "Original quote" on record pages, and a custom
page passes the same item fields as `fields={field.items?.fields}`. An array part
may be `{ text, when }`, written only for the items its rule matches (`{
text: "No seat limit", when: { all: [{ field: "maxSeats", op: "empty" }, {
field: "seats", op: "notEmpty" }] } }`), and a derived item field such as
`"plans[].fieldCount": { type: "integer", derive: { count: "columns"
} }` reads like the item's own (`"{fieldCount} optional fields"`).
In list cells, a list of objects with an `item.title` shows a chip per item
titled by that template (`candidates: { item: { title: "{product.name}" } }` reads
"Brass · Oak Nook" as two chips, the rest behind "+N"; `item.image` puts the
item's picture in its chip beside the name, also on items with an image field
that would otherwise read as a gallery of thumbnails), `limit` shows that many items of a value list or chip list before "+N", and
items with `format: "identifier"` or `"code"` read in mono. A list of enum
values or `derive.flags` labels shows every item that fits the cell and counts
only the rest; `as: "chips"` on such a list shows each value as its own chip
("Owned", "Wants to test"), up to `limit`. A chip column is sized to its chips
side by side, as far as the panel allows; when a crowded row cannot give it that
width, the chips wrap onto lines and each stays whole instead of being cut off
("Brass: Nightl…").

Dashboards need no registry: `home` is your own component, built from the
widgets above, and `MetricsBand` takes `custom` tiles.

`@admigo/ui/styles.css` includes the application styles and bundled fonts.
`@admigo/ui/theme.css` exposes theme tokens for custom integrations.
The runtime is ESM; use TypeScript's `node16`, `nodenext` or `bundler` resolution.

[Documentation](https://admigo.dev/docs) · [Website](https://admigo.dev) ·
[Support](https://github.com/blaxxi/admigo/discussions)

Admigo has zero telemetry. Licensed under [MIT](LICENSE).
