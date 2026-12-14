export interface BuildingBlock {
  readonly name: string;
  readonly group:
    | "frame"
    | "navigation"
    | "header"
    | "account"
    | "insights"
    | "views"
    | "pages"
    | "forms"
    | "sign-in";
  readonly summary: string;
  readonly usage: string;
}

export interface FieldKindEntry {
  readonly name: string;
  readonly summary: string;
  readonly usage: string;
}

export const FIELD_KINDS: readonly FieldKindEntry[] = [
  {
    name: "color",
    summary:
      "Swatch with a color name by hue and lightness (light blue, beige, dark gray) in cells and facts, or the exact code on records that carry their own name, and a palette or free color picker in forms. Detected from color names, color formats and enums of hue names; register a kind named color to replace any part.",
    usage: 'display={{ fields: { labels: { shade: { kind: "color" } } } }}',
  },
  {
    name: "markdown",
    summary:
      "Markdown as one plain line in cells, rendered and sanitized in record facts and sections, edited with Write and Preview tabs. Detected from format markdown.",
    usage: 'display={{ fields: { articles: { body: { kind: "markdown" } } } }}',
  },
  {
    name: "html",
    summary:
      "HTML as one plain line in cells, rendered and sanitized in record facts and sections, edited in a rich text editor with bold, italic, headings and lists. Detected from format html.",
    usage: 'display={{ fields: { notifications: { message: { kind: "html" } } } }}',
  },
  {
    name: "country",
    summary:
      "ISO country code as its flag and name in the interface language in cells, facts, chips and filter values, picked from a searchable list. Detected from fields named country or *_country and from format country.",
    usage: 'display={{ fields: { orders: { card_country: { kind: "country" } } } }}',
  },
  {
    name: "money",
    summary:
      "Amount in the record's or the admin's currency, right-aligned in cells. Detected from money fields; register a kind named money to replace its cell or text.",
    usage: 'display={{ fields: { orders: { total: { kind: "money" } } } }}',
  },
  {
    name: "phone",
    summary:
      "Number formatted for the admin's country with a call link. Detected from phone names and E.164 patterns.",
    usage: 'display={{ fields: { customers: { mobile: { kind: "phone" } } } }}',
  },
  {
    name: "date",
    summary:
      "Short calendar date, or a month, quarter or year for period fields; the relative and full date on hover.",
    usage: 'display={{ fields: { invoices: { due_on: { kind: "date" } } } }}',
  },
  {
    name: "datetime",
    summary:
      'Short date and time in the admin\'s time zone; the relative and full time on hover, or the relative time beside it with a past or future arrow from secondary: "{placed_at|relative}".',
    usage: 'display={{ fields: { orders: { placed_at: { kind: "datetime" } } } }}',
  },
  {
    name: "relation",
    summary:
      "Linked record as its chip, loaded by id when the API returns only the key. Detected from relation fields.",
    usage: 'display={{ fields: { orders: { customer_id: { kind: "relation" } } } }}',
  },
  {
    name: "image",
    summary: "Image galleries as thumbnails; single image fields as their address.",
    usage: 'display={{ fields: { products: { images: { kind: "image" } } } }}',
  },
  {
    name: "tags",
    summary: "Lists of short values or linked records as chips that fold into a count when tight.",
    usage: 'display={{ fields: { products: { tags: { kind: "tags" } } } }}',
  },
];

export const BUILDING_BLOCKS: readonly BuildingBlock[] = [
  {
    name: "Shell",
    group: "frame",
    summary:
      "Frame of every layout: search, shortcuts and About dialogs, keyboard shortcuts, skip link and the grid that places the parts below.",
    usage: "<Shell>\n  <Sidebar />\n  <Main>…</Main>\n</Shell>",
  },
  {
    name: "Main",
    group: "frame",
    summary: "Content panel for the header and the page; follows the surface style from theme.css.",
    usage: "<Main>\n  <Header />\n  {children}\n</Main>",
  },
  {
    name: "Sidebar",
    group: "navigation",
    summary:
      "Full sidebar: workspace switcher, navigation with sections, account menu and the Admigo mark; collapses to an icon rail. Slots: header, children, footer.",
    usage: "<Sidebar header={<MyLogo />} footer={<AccountMenu />} />",
  },
  {
    name: "IconRail",
    group: "navigation",
    summary:
      "Narrow rail with the workspace switcher, Home, one captioned icon per navigation section, the account menu and the Admigo mark; captions={false} shows icons with tooltips.",
    usage: "<IconRail />\n<SectionPanel />",
  },
  {
    name: "SectionPanel",
    group: "navigation",
    summary:
      "Panel next to IconRail listing the resources and saved views of the section picked in the rail.",
    usage: "<SectionPanel />",
  },
  {
    name: "TopBar",
    group: "navigation",
    summary:
      "Horizontal bar with the workspace switcher, section menus, search, theme switch, shortcuts, account menu and the Admigo mark. Slots: start, children, end.",
    usage: "<TopBar start={<MyLogo />} />",
  },
  {
    name: "Navigation",
    group: "navigation",
    summary:
      "Resource navigation grouped into sections in the configured order with counts, saved views and favorites; unlisted resources and pages stay routable; section shows one section, links adds your own items.",
    usage: '<Navigation links={[{ label: "Help", href: "https://help.example.com" }]} />',
  },
  {
    name: "NavMenus",
    group: "navigation",
    summary: "Home link and one dropdown menu per navigation section, for horizontal bars.",
    usage: "<NavMenus />",
  },
  {
    name: "WorkspaceSwitcher",
    group: "navigation",
    summary:
      "Brand link, or the tenant switcher when the app has workspaces; compact shows the mark only.",
    usage: "<WorkspaceSwitcher compact />",
  },
  {
    name: "Header",
    group: "header",
    summary:
      "Page header bar; without children it shows the navigation toggle, breadcrumbs, page actions, search, theme switch and shortcuts.",
    usage: "<Header>\n  <NavTrigger />\n  <Crumbs />\n  <HeaderActions />\n</Header>",
  },
  {
    name: "NavTrigger",
    group: "header",
    summary: "Button that collapses the sidebar or section panel, and opens navigation on phones.",
    usage: "<NavTrigger />",
  },
  {
    name: "Crumbs",
    group: "header",
    summary: "Breadcrumbs for the current page with record titles and folded middle levels.",
    usage: "<Crumbs />",
  },
  {
    name: "HeaderActions",
    group: "header",
    summary: "Slot where pages place their header actions; keep it in custom headers.",
    usage: "<HeaderActions />",
  },
  {
    name: "HeaderTools",
    group: "header",
    summary: "Search, content language, theme switch and shortcuts buttons as one group.",
    usage: "<HeaderTools />",
  },
  {
    name: "SearchButton",
    group: "header",
    summary: "Search field look-alike that opens the command palette (also ⌘K).",
    usage: "<SearchButton />",
  },
  {
    name: "ThemeSwitch",
    group: "header",
    summary: "Light, dark or system color scheme menu.",
    usage: "<ThemeSwitch />",
  },
  {
    name: "ShortcutsButton",
    group: "header",
    summary: "Opens the keyboard shortcuts sheet (also ?).",
    usage: "<ShortcutsButton />",
  },
  {
    name: "AccountMenu",
    group: "account",
    summary:
      "Signed-in user with the sign-out menu; items adds your own entries, compact shows the avatar only.",
    usage: '<AccountMenu items={[{ label: "Billing", href: "/billing" }]} />',
  },
  {
    name: "AdmigoBadge",
    group: "account",
    summary: "Admigo mark with the version; opens About. Hidden when attribution is off.",
    usage: '<AdmigoBadge compact side="bottom" />',
  },
  {
    name: "MetricsBand",
    group: "insights",
    summary:
      'Row of numbers above a list: count with trend, status breakdown, money total and a domain tile; follows filters. layout="line" starts it as one summary line, worded by each tile\'s line template with tone badges.',
    usage: '<MetricsBand resource="orders" />',
  },
  {
    name: "StatusBoard",
    group: "insights",
    summary:
      "The Status page: a StatusSection for every monitor and stats resource (or the ones resources names) under one heading; children follow the sections.",
    usage: '<StatusBoard title="Health" resources={["data-providers"]} />',
  },
  {
    name: "StatusSection",
    group: "insights",
    summary:
      'One monitor or stats resource as tiles or status lines: label/value rows as tiles ("0 of 34" gets a meter), monitored items with their state, a count beside its cap as a meter and the rest wrapped below; renderRow draws rows of your own.',
    usage: '<StatusSection resource="data-providers" title="Providers" />',
  },
  {
    name: "ListBanner",
    group: "insights",
    summary:
      "Toned banner above a list from objects its response carries beside the rows, such as a paused campaign gate.",
    usage: '<ListBanner resource="campaigns" banner={(meta) => gateBanner(meta)} />',
  },

  {
    name: "LifecycleTimeline",
    group: "insights",
    summary:
      "Stepper over a status's ordered values, filled up to the current one and dated from a history list or record dates.",
    usage: '<LifecycleTimeline resource="orders" id={orderId} />',
  },
  {
    name: "OperationSection",
    group: "insights",
    summary:
      "Record section fed by a member read: an object as facts, rows as a table or items as a list, with loading and error states.",
    usage:
      '<OperationSection resource="orders" id={orderId} operation="orders.history" render="table" path="data.sales" />',
  },
  {
    name: "KeyNumbers",
    group: "insights",
    summary: "Count, money total, last activity and weekly trend of a record's related lists.",
    usage: '<KeyNumbers resource="customers" id={customerId} />',
  },
  {
    name: "RelatedCounts",
    group: "insights",
    summary:
      "Compact list of how many records of other resources match a record, each row linking to the filtered list or a tab, with a skeleton while counting and a muted zero.",
    usage:
      '<RelatedCounts record={product} items={[{ label: "Guides", resource: "guides", filters: { product_id: "{id}" } }]} />',
  },
  {
    name: "Dashboard",
    group: "insights",
    summary:
      "Home page frame with a title and one shared period: calendar presets, a comparison and business-zone days for its widgets and usePeriod().",
    usage:
      '<Dashboard title="Store" period="month" presets={["today", "7d", "30d", "month", "last_month"]}>…</Dashboard>',
  },
  {
    name: "DashboardRow",
    group: "insights",
    summary:
      "Hairline row of widgets; columns takes a count or a CSS grid template, tone frames it as a toned panel.",
    usage: '<DashboardRow title="Sales" columns={3} period>…</DashboardRow>',
  },
  {
    name: "Metric",
    group: "insights",
    summary:
      "Total for the period with the change against the previous one, as a trend or a number; or a number from your own data with its previous value, percent or point change, polarity, thresholds, a secondary line, a hint, a link and a sparkline.",
    usage:
      '<Metric resource="orders" metric="sum:total" label="Gross volume" />\n<Metric label="Revenue" value={revenue} previous={before} format="money" href="/orders" />',
  },
  {
    name: "Chart",
    group: "insights",
    summary:
      "Bar, line, area or stacked bar chart of any series: plain rows from your own endpoint or a resource metric, with hover and keyboard tooltips, dated axes, reference lines, a minimum value range and states.",
    usage:
      '<Chart kind="bar" label="Questions per day" data={trend} x="date" series={[{ key: "questions", label: "Questions" }]} />',
  },
  {
    name: "Sparkline",
    group: "insights",
    summary:
      "Small line, area or bar trend of numbers, rows or a resource metric, with a readable summary and a hover value.",
    usage: '<Sparkline kind="bar" label="Sign-ups" data={[3, 5, 2, 8]} />',
  },
  {
    name: "Breakdown",
    group: "insights",
    summary:
      "Records per status or enum value as one bar with counts, or your own items with their shares.",
    usage:
      '<Breakdown resource="orders" field="status" />\n<Breakdown label="Seller of record" items={[{ label: "Stripe", value: 30 }, { label: "Self", value: 10 }]} />',
  },
  {
    name: "Funnel",
    group: "insights",
    summary:
      "How many records reached each step of a status flow and how many left it, or your own steps with the share of the step before, the change and the overall conversion.",
    usage:
      '<Funnel resource="orders" steps={["pending", "paid", "shipped"]} />\n<Funnel label="Checkout" steps={[{ label: "Opened", value: 1000, previous: 800 }, { label: "Paid", value: 50 }]} />',
  },
  {
    name: "Leaderboard",
    group: "insights",
    summary:
      "Top records by a field, or related records by a sum or count, with images; or your own ranked items with detail, change, links, images, a status badge and a rank bar.",
    usage:
      '<Leaderboard resource="products" sort="revenue" label="Top products" />\n<Leaderboard label="Countries" items={[{ label: "Poland", value: 40, detail: 4000 }]} detailFormat="money" />',
  },
  {
    name: "DataTable",
    group: "insights",
    summary:
      "Table of any rows: cells as text, numbers, money, percent, dates, changes, previous values or links, count bars, end-aligned numbers, a totals row from two rows, sorting, client or server paging, row-open cells, states and a phone layout.",
    usage:
      '<DataTable label="Sales by brand" rows={brands} totals columns={[{ key: "brand", label: "Brand" }, { key: "revenue", label: "Revenue", format: "money" }]} />',
  },
  {
    name: "Workload",
    group: "insights",
    summary: "Open records per person with the overdue part highlighted.",
    usage: '<Workload resource="tasks" by="assignee_id" />',
  },
  {
    name: "RecordList",
    group: "insights",
    summary:
      "Records as a compact table, two-line rows, a due list grouped by date or a feed, with its total and its own list link label.",
    usage:
      '<RecordList resource="orders" variant="feed" label="Latest orders" />\n<RecordList resource="guides" variant="rows" label="Guides" secondary="{kind} · {locale}" trailing="status" count footer={{ label: "Open in Guides" }} />',
  },
  {
    name: "RefreshButton",
    group: "views",
    summary:
      "Reloads a resource's lists and records, or the endpoints a custom page reads with useEndpoint, and tells when they were updated (inline with showUpdated); refreshes a resource on its own while its refresh rule holds.",
    usage:
      '<RefreshButton resource="jobs" rows={rows} />\n<RefreshButton endpoint={[health, counts]} showUpdated />',
  },
  {
    name: "RefreshNotice",
    group: "views",
    summary:
      "Says a refresh of the endpoints a custom page reads failed while their earlier data stays shown, with the time of that data and Try again.",
    usage: "<RefreshNotice endpoint={[health, counts]} />",
  },
  {
    name: "Queues",
    group: "insights",
    summary:
      "Saved views with their counts as a needs-attention list, or alerts from your own data told apart by kind, with per-kind templates, tone, link and order, a count, overflow lines and an all-clear state.",
    usage:
      '<Queues />\n<Queues label="Needs attention" items={data?.alerts} kinds={{ overdue: { tone: "critical", title: "{customer} is overdue", detail: "Balance {balance|money}.", href: "/customers/{customerId}" } }} />',
  },
  {
    name: "TableView",
    group: "views",
    summary:
      "The list table for one resource on any page: column fit, sorting, inline edits and server pages, with its own state.",
    usage:
      '<TableView resource="runs" query={{ filters: [], sort: [{ field: "started_at", dir: "desc" }], page: { kind: "offset", page: 1, perPage: 20 } }} />',
  },
  {
    name: "GalleryView",
    group: "views",
    summary:
      "Image cards with selection, bulk actions and quick title and status edits. display.cards.<resource> picks a card's cover, badges and facts, or draws it with your own card in the built-in list too.",
    usage:
      '<GalleryView resource="products" />\ndisplay={{ cards: { products: { image: "photo", badges: ["status"], facts: ["price", "years"] } } }}',
  },
  {
    name: "DirectoryView",
    group: "views",
    summary: "People cards with role change and mail or call links.",
    usage: '<DirectoryView resource="memberships" />',
  },
  {
    name: "FeedView",
    group: "views",
    summary: "Event list with a reading pane, J and K, read marks and replies.",
    usage: '<FeedView resource="activity_log" />',
  },
  {
    name: "LookupView",
    group: "views",
    summary: "Compact list to add, rename, recolor and delete inline.",
    usage: '<LookupView resource="labels" />',
  },
  {
    name: "SettingsView",
    group: "views",
    summary:
      "Fixed setting rows edited in place: each row an inline form with its own Save and Remove, a required scope as tabs without All (remembered), and Add prefilled with the scope.",
    usage: '<SettingsView resource="prices" scope={{ field: "brand", default: "north" }} />',
  },
  {
    name: "ScheduleView",
    group: "views",
    summary: "Month calendar or timeline; drag or use the keyboard to reschedule.",
    usage: '<ScheduleView resource="projects" mode="timeline" />',
  },
  {
    name: "ChartView",
    group: "views",
    summary: "Series totals, stacked bars per period and the rows below.",
    usage: '<ChartView resource="usage" />',
  },
  {
    name: "MapView",
    group: "views",
    summary: "Records with coordinates on a map, with the list beside it or joined as a route.",
    usage: '<MapView resource="vehicles" list />',
  },
  {
    name: "RecordLayout",
    group: "views",
    summary:
      "The record page for one record, laid out by its shape. Options: header above the body, actions beside the title, actionInput for the record's actions, feedback to show their outcomes in an element of the page.",
    usage: '<RecordLayout resource="customers" id={customerId} />',
  },
  {
    name: "ResourceForm",
    group: "forms",
    summary:
      "Inline form that creates a record or edits one, with the record form's inputs, validation, server errors and Save. Options: only, values, layout row, cells (columns of a surrounding grid) or stack, actions, onSaved, navigate.",
    usage: '<ResourceForm resource="customers" id={customerId} only={["name", "email"]} />',
  },
  {
    name: "OperationForm",
    group: "forms",
    summary:
      "Inline form for an operation with the same inputs, runtime rules, validation and server errors as its action dialog; keeps failures inline and calls onDone. A get operation runs as a lookup that asks for the path and query params input leaves open. Options: input, values, only, layout, submitLabel, pendingLabel, submitWhen, dirtyHint, success, navigate.",
    usage: '<OperationForm operation="orders.refund" input={{ path: { order: orderId } }} />',
  },
  {
    name: "SettingsDocument",
    group: "forms",
    summary:
      "Page for an id-less settings document: one form over its read and write operations, trigger buttons, a key bar for required query params that locks while the form has changes, Discard and optional polling.",
    usage: '<SettingsDocument document="maintenance" poll={30_000} />',
  },
  {
    name: "FormField",
    group: "forms",
    summary:
      "One Admigo input with label, help and error inside your own react-hook-form form: a field of a resource or operation, or a field shape you describe. Relation pickers take fixed filters; list fields with pick sources add a group's members or look values up and tick them.",
    usage: '<FormField name="customer_id" resource="orders" field="customer_id" />',
  },
  {
    name: "FormRow",
    group: "forms",
    summary:
      "Toolbar or inline form row that puts every control (inputs, selects, switches, segmented controls, buttons) on the input box, one height and one center line; labels sit above it, help moves into a tooltip and each wrapped line lines up on its own.",
    usage:
      '<FormRow label="Lookup"><FormField name="sku" operation="products.report" /><Button type="submit">Report</Button></FormRow>',
  },
  {
    name: "EndpointFilters",
    group: "forms",
    summary:
      "The query params of an operation as one row of Admigo inputs for a custom section fed by useEndpoint: labels, enum labels and visibleWhen from the operation's field overrides; hidden or empty params leave the value.",
    usage:
      '<EndpointFilters operation="groups.statistics" value={params} onValueChange={setParams} />',
  },
  {
    name: "SignInScreen",
    group: "sign-in",
    summary:
      "Sign-in page in one of four layouts (centered, split, backdrop, picker) with every method passed to createAuth. Slots: header, footer, fields, panel, background.",
    usage: '<SignInScreen layout="split" tagline="Everything your team runs, in one place." />',
  },
  {
    name: "SignInPanel",
    group: "sign-in",
    summary: "Heading and sign-in methods without a frame, for a page of your own.",
    usage: "<SignInPanel />",
  },
  {
    name: "SignInHeading",
    group: "sign-in",
    summary: "Title and lead text derived from the configured sign-in methods.",
    usage: '<SignInHeading align="start" />',
  },
  {
    name: "SignInMethods",
    group: "sign-in",
    summary:
      "Password, API key and provider buttons in the order given to createAuth, with a Keep me signed in checkbox when createAuth sets remember: { days }.",
    usage: "<SignInMethods />",
  },
  {
    name: "SignInProviderMark",
    group: "sign-in",
    summary: "Logo of a sign-in provider such as Keycloak, Google or GitHub; a lock when unknown.",
    usage: '<SignInProviderMark provider="Keycloak" />',
  },
  {
    name: "ActionFeedback",
    group: "pages",
    summary:
      "The outcome of a useAction with feedback inline, placed where the page wants it: a status line for a success, an alert with the operation's reload button for a failure.",
    usage: "<ActionFeedback feedback={rollback.feedback} />",
  },
  {
    name: "ActionButton",
    group: "pages",
    summary:
      'Button that runs any operation with the built-in confirm, input form, toasts, job progress and refresh; opens the operation\'s form when it takes inputs. Options: disabled with disabledReason, pendingLabel, pendingText status line, validate before running (validateAs="callout" for a danger callout), validateForm to check the surrounding FormProvider form first, feedback inline with feedbackTarget and onReload.',
    usage:
      '<ActionButton operation="orders.refund" input={{ path: { order: id } }} label="Refund" />',
  },
  {
    name: "Tabs",
    group: "pages",
    summary:
      "Tab strip with counts that switches panels, or a navigation strip of links for hub pages; controlled or uncontrolled, keyboard and phone ready.",
    usage:
      '<Tabs label="Users" items={[{ value: "all", label: "All", count: 1204 }, { value: "groups", label: "Groups", count: 12 }]}>{(tab) => <Panel tab={tab} />}</Tabs>',
  },
  {
    name: "SegmentedControl",
    group: "pages",
    summary:
      "One choice out of a few, such as Per day or Running total, or 7D, 30D and 90D, with tooltips; controlled or uncontrolled.",
    usage:
      '<SegmentedControl label="Chart" value={mode} onValueChange={setMode} options={[{ value: "day", label: "Per day" }, { value: "total", label: "Running total" }]} />',
  },
  {
    name: "Markdown",
    group: "pages",
    summary:
      "GitHub-flavored markdown in the admin's typography: headings, links, lists, task lists, tables and code. Raw HTML is left out unless html asks for it, sanitized; script links never run. citations turns [1]-style markers into superscript numbers. Images from other hosts show as links unless images allows them; links open only http, https and mailto. The one renderer behind markdown and HTML fields.",
    usage: "<Markdown>{release.notes}</Markdown>",
  },
  {
    name: "SignedImage",
    group: "pages",
    summary:
      "An image behind a private signed URL that an operation grants: keeps the width and height ratio while it loads, asks for a new URL once when the image fails (an expired grant) and then offers Refresh image.",
    usage:
      '<SignedImage operation="assets.grant" input={{ path: { asset: id } }} path="data.url" alt="Page 1" width={800} height={1100} />',
  },
  {
    name: "Disclosure",
    group: "pages",
    summary:
      "A section people show and hide, with a rotating chevron, animated height, actions beside the title and an optional remembered state.",
    usage:
      '<Disclosure title="Input" defaultOpen remember="importer-input">\n  <InputForm />\n</Disclosure>',
  },
  {
    name: "FieldChecklist",
    group: "pages",
    summary:
      "A controlled multi-select over a field catalog: label, key and description per option, options that require others select and lock them, an Always included line, search over names, keys and descriptions, a selected count, Clear selection and an empty-selection note. Use it as a kind input with options read from the form values.",
    usage:
      '<FieldChecklist label="Response fields" options={fieldsFor(values.$path.product)} value={value ?? []} onChange={onChange} included="id, price" />',
  },
  {
    name: "SelectList",
    group: "pages",
    summary:
      "A controlled list of items to pick one from, such as a rail of pages under review: label, sublabel, a media slot for a thumbnail and a toned marker with a spoken label, vertical or horizontal, with arrow keys, Home and End (selectOnFocus makes them pick) and aria-pressed.",
    usage:
      '<SelectList label="Pages" items={pages.map((p) => ({ value: p.id, label: `Page ${p.number}`, marker: p.flagged ? { tone: "attention", label: "Needs a look" } : undefined }))} value={page} onValueChange={setPage} />',
  },
  {
    name: "ObjectList",
    group: "pages",
    summary:
      "A list of objects read as people use it: chips with +N more and the rest in a tooltip, captioned cards with an image, items that fold open, or a numbered evidence list with a quote, meta line and links. Each part is a template over the item's fields; limit adds Show all. The renderer behind display.fields.<resource>.<list>.as.",
    usage:
      '<ObjectList as="numbered" items={citations} item={{ title: "{title}", secondary: "p. {page}", quote: "{quote}", meta: ["{edition}", "{publisher}"], links: [{ label: "Open source", href: "/sources/{source_id}" }] }} />',
  },
  {
    name: "Thread",
    group: "pages",
    summary:
      "Message rows as a conversation: speaker, time and full text per message, our side (assistant, agent, bot) apart from the people it answers, tool and system messages muted; align, meta, badges and link tune it. Related lists of messages already render this way.",
    usage: '<Thread rows={messages} fields={messageFields} meta={["costUsd"]} />',
  },
  {
    name: "EntityMark",
    group: "pages",
    summary:
      "The mark a record wears in tables, chips, pickers, ⌘K and its header: an avatar with initials from the display name for people, a square monogram for named things such as providers, the site icon when display.favicons is on and the record names its site (face.site), the picture or logo from imageField, or a dot for records with their own color.",
    usage: '<EntityMark resource="providers" record={row} size={24} />',
  },
  {
    name: "SiteIcon",
    group: "pages",
    summary:
      "The favicon of a site, sized to a chip, lazy and cached, from the provider in display.favicons (google for Google's public favicon service, which receives the domain, or your own function; unset loads nothing); a fallback shows when it cannot load. Cells, chips, filters, board columns and legends use it for values that name a site.",
    usage: '<SiteIcon domain="example.com" />',
  },
  {
    name: "Progress",
    group: "pages",
    summary:
      "How far something is: a short meter with done/total in tabular numbers, positive once it is complete. Fields with format progress render through it.",
    usage: '<Progress value={book.ready} max={book.chapters} label="Chapters ready" />',
  },
  {
    name: "EmptyState",
    group: "pages",
    summary:
      'The empty state the built-in lists, views and related lists show: an optional icon tile in a tone, a title, a description and an action. `variant="card"` frames it in a card with a round icon for a page that is all clear. Use it for any custom page or section with nothing to show.',
    usage:
      '<EmptyState\n  tone="success"\n  icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} />}\n  title="All clear"\n  description="Nothing needs review right now."\n/>',
  },
  {
    name: "ErrorState",
    group: "pages",
    summary:
      "The failure the built-in record pages show, worded by the kind of error with Try again where retrying helps. Render it once in place of a custom page whose read failed.",
    usage: "<ErrorState error={state.error} onRetry={state.refetch} />",
  },
  {
    name: "Button",
    group: "pages",
    summary:
      "Admin button for custom pages: primary, secondary, ghost, danger or link (underlined inline text), with an icon, a pending state, or a link with href and download that looks the same; admin paths open in place through the router.",
    usage:
      '<Button variant="primary" onClick={build}>Build</Button>\n<Button variant="ghost" href={url} download="label.html">HTML</Button>',
  },
  {
    name: "Status",
    group: "pages",
    summary:
      "Status tag with a tone (neutral, info, positive, warning, danger) and the shared glyph, for values a page computes itself; variant note writes a whole line beside a toned icon.",
    usage: '<Status label="Exact" tone="positive" />',
  },
  {
    name: "Callout",
    group: "pages",
    summary:
      "Toned note box with a title, a body or list and an action, for warnings, failures and review notes on a page.",
    usage: '<Callout tone="warning" title="Review required">Two claims disagree.</Callout>',
  },
  {
    name: "ChangedNotice",
    group: "pages",
    summary:
      "Warning shown when the record or table a person is typing a review for changed underneath; with useChangedSince it holds the decision until they continue with the current version.",
    usage:
      "const guard = useChangedSince(`${table.version}:${table.sha}`, form.formState.isDirty);\n<ChangedNotice guard={guard} />",
  },
  {
    name: "Stack",
    group: "pages",
    summary:
      "Lines blocks up in a column, a wrapping row or side-by-side columns with token gaps, so a page needs no layout CSS; a label names it as a group.",
    usage:
      '<Stack direction="row" gap="sm" wrap align="center">…</Stack>\n<Stack columns="4.5rem 1.15fr 1fr" gap="lg">…</Stack>',
  },
  {
    name: "Text",
    group: "pages",
    summary:
      "Copy with a tone, size, weight, monospace, a line clamp or kept line breaks, in the admin's typography; long hashes, ids and links wrap instead of overflowing.",
    usage: '<Text tone="muted" size="xs" mono>rules.example.com</Text>',
  },
  {
    name: "Preformatted",
    group: "pages",
    summary:
      'Raw text such as a compiled page or a transcript in monospace (or font="sans" for raw markdown and prose) on a tinted surface, scrolling inside a maximum height.',
    usage: '<Preformatted label="Compiled page" maxHeight={320}>{text}</Preformatted>',
  },
  {
    name: "ItemList",
    group: "pages",
    summary:
      'Endpoint rows as a list of items with a picture, meta line (above or, with metaPlacement="below", under the title), linked title, description, quote, status, actions, extra content and details behind a toggle, a tone per item (accent bar on the live row), with loading and empty states.',
    usage:
      '<ItemList label="Candidates" items={rows.map((row) => ({ id: row.id, title: row.title, meta: row.host, quote: row.excerpt }))} />',
  },
  {
    name: "FieldValue",
    group: "pages",
    summary:
      "One field value rendered like the generated lists: status colors, enum labels, related records by name, formats and tones.",
    usage: '<FieldValue resource="runs" field="status" value={row.status} record={row} />',
  },
  {
    name: "Hint",
    group: "pages",
    summary: "Tooltip that explains a value on hover and keyboard focus.",
    usage:
      '<Hint content="Model year from column 10"><Status label="Probable" tone="warning" /></Hint>',
  },
  {
    name: "Kbd",
    group: "pages",
    summary:
      "A key cap for keyboard hints in section actions, tooltips and help text, like the admin's own shortcut hints.",
    usage: "<span>Pages <Kbd>J</Kbd> <Kbd>K</Kbd></span>",
  },
  {
    name: "Facts",
    group: "pages",
    summary:
      "Label and value rows for a page's own data, like record facts; missing values read Unknown, tags keep their own width, each row can carry a muted hint, and an object value reads as a.b and a[0] rows.",
    usage:
      '<Facts label="Price" items={[{ label: "Base", value: "31 990 $" }, { label: "Size match", value: <Status label="Exact" tone="positive" /> }]} />',
  },
  {
    name: "JsonViewer",
    group: "pages",
    summary:
      "Read-only JSON with folding and highlighting, for raw answers on bench pages; record pages use it only for nested data and show a flat object of plain values as facts.",
    usage: '<JsonViewer label="Raw answer" value={answer} />',
  },
  {
    name: "CopyButton",
    group: "pages",
    summary: "Copies a value to the clipboard and confirms it.",
    usage: '<CopyButton value={shareUrl} label="Copy link" />',
  },
  {
    name: "Dialog",
    group: "pages",
    summary:
      "Dialog for custom pages with title, description, scrolling body and footer; opens from a trigger (disabled with disabledReason keeps it visible) or open/onOpenChange.",
    usage:
      '<Dialog title="Daily data" trigger={<Button>View daily data</Button>}>\n  <DailyTable />\n</Dialog>',
  },
];
