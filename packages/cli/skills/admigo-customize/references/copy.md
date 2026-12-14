# Copy and labels

Every visible string must describe what is actually on screen and read in
American English. Labels and copy live in `src/admin.config.ts` overrides, in
`i18n` overrides on `AdmigoApp`, and in the copy options of the blocks you compose.

## Rules

**Use American English everywhere.**
color, canceled, behavior, organization, favorite, analyze, center, gray. British
forms are defects. Good: a field labeled "Color", a message "Order canceled".
Bad: "Colour", "cancelled", "behaviour", "organisation". `admigo doctor` scans
your labels and copy for British forms.

**Make every title, description, hint and empty state match its content.**
Derive section copy from the fields actually in the section, or omit it; never a
fixed sentence that can lie. Good: a section over Name and Color titled "Identity"
with no promise of a description field. Bad: "Basics — The name and description
people see." over a section that has no description field.

**Give a resource the noun people count it by.**
When the resource label is a section name rather than the thing in its rows,
set `noun: { one, other }`. Good: `billing: { label: "Billing", noun: { one:
"account", other: "accounts" } }` so the footer reads "6 accounts". Bad:
"6 billing", or renaming the list to "Accounts" only to fix the count.

**Say what an empty value means.**
When a missing value has a meaning, name it with `emptyText` on the field
instead of leaving a blank or writing 0, and say why it is empty with
`emptyHint` (a template shown in the tooltip of the empty value, left out when
it fills to nothing: `emptyText: "—", emptyHint: "{spent_note}"` over a
derived note that reads "Not available from the API" only on fetched rows). An
empty list value counts as empty too: `allowlist: { emptyText: "Any IP" }`
reads "Any IP" for `[]` in lists, related lists and record pages. When a list's empty state has a domain
word, set `empty: { title, description, filtered: { title, description } }`
on the resource, and `empty` on a saved view whose queue can be clear (the
filtered copy shows only when people narrow the list themselves). Good: a null
price shown as "Retail", a null balance as "Unknown", "All reviewed" with
"New requests land here." on an empty review view. Bad: 0 for an unknown
balance, the generic "No requests yet" on a queue that is merely clear, or
"No matching requests" on a saved view nobody filtered.

**Explain a screen or a column in one line.**
Set `description` on a resource for the line under its list header, and on a
field for its form help, column tooltip and fact tooltip. Good: "Card country
is where the card was issued; visitor country is where the order came from."
on a field. Bad: a custom banner component above the list, or a description
that repeats the column name.

**Show labels, not keys or developer text.**
Enum values render their label, relations render the record name, and errors use
the formatted issue text. End users never see raw keys, field paths, endpoint
names or stack traces. Good: a status shown as "In progress". Bad: `in_progress`,
`orders.status is required`, or "Needs an aggregate endpoint" in a user-facing
card.

**Use realistic placeholder and seed data.**
Demo and empty-state content reads like the real domain. Good: a sample order with
a plausible customer and a due date after the placed date. Bad: lorem ipsum,
honorifics like "Prof." or "PhD", or an invoice due before it was placed.

**Write in sentence case and keep counts consistent.**
Labels and buttons use sentence case; a count beside a label uses the shared count
badge everywhere (breadcrumb, tabs, sidebar, facet, groups), not a bare floating
number. Good: "New order" and a count badge. Bad: "New Order", tracked uppercase,
or a bare grey number on the baseline.

**Name routes with kebab-case slugs.**
Resource routes use kebab-case slugs derived from the resource name, with a
redirect from the raw name; set `display.slugs` to choose your own. Good:
`/activity-log`. Bad: `/activity_log`.

## Verify

Run `admigo doctor` to catch British spelling in labels and copy. Run
`admigo check ui` to catch developer text, placeholder data, due dates before
start dates and bare counts on the running app. Read every visible string against
the data it labels yourself; no check can tell whether a sentence is true.
