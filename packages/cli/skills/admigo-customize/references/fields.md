# Fields and cells

Admigo renders each field with the control its type and format call for, and each
value with the same chip, dot or avatar on every surface. Custom fields and cells
must reuse those renderers and tokens, not invent new ones. Field metadata lives
in `src/admin.config.ts` overrides; the type drives the control.

Field types: `string`, `text`, `number`, `integer`, `boolean`, `date`, `datetime`,
`email`, `url`, `enum`, `json`, `object`, `list`, `translatable`, `relation`,
`file`, `image`, `money`. A `format` refines the control (for example a color or a
markdown body).

A decimal `number` named for an amount (`price`, `unit_price`, `total`, `refunded`,
`revenue`, `cost`, `fee`, `balance` and similar, nested items included) reads as money
in the admin currency without an override; an `integer` `total` stays a count. Override
only when the name says nothing (`{ type: "money" }`) or the field is not money
(`{ type: "number" }`).

## Rules

**Let rules read what was picked.** `$picked.<relation field>.<path>` in
`visibleWhen`, `disabledWhen`, `requiredWhen` or a `display.forms.<res>.notices`
rule reads the picked record (a blocked registry shows a warning and asks for a
basis; `blocksSubmit` keeps Save off). This works for list-only targets (no
single-record GET) too: the picker keeps the row it picked. Never fetch the
picked record in a custom field to toggle other fields.

**Let help text and bounds follow the other values.** A field whose help or
minimum depends on another field takes `descriptionWhen: [{ when, text }]` and
`constraintsWhen: [{ when, constraints }]` (a top-up above 0, an opening
balance from 0, each with its own explanation). `messages: { exclusiveMinimum:
"Enter an amount above $0.", minimum: "Enter an amount of $0 or more." }` words
each failed check by its code (`required`, `maxLength` … with `{limit}`). An
operation form's error summary reads `errors["422"]` ("Review the highlighted
fields."), a resource form's reads `display.forms.<resource>.copy.invalid`
(without worded copy the summary needs two failing fields; one failing field
shows only its own message and takes the focus);
`form.errorSummary: "server"` on the operation shows that summary only after
a server 422, not while the browser checks the fields (the resource create and
edit forms bound to that operation follow it too). Bad:
a custom input that re-renders its description from a watched value, or a
`validate` hook that only rewords a bound.

**Let pairs of fields check each other.** "A date or a look-back window, never both"
is `lookback_days: { exclusiveWith: ["since"] }`; "both or neither" is `free: {
requiredTogether: ["per"] }` (every empty member is asked for once one is
filled); "must not exceed the price" is `reduced_price: { maximumFrom: "price" }`
(`minimumFrom` for a floor), compared exactly for money text. Word them with
`messages: { exclusive, requiredTogether, maximumFrom, minimumFrom }`, where
`{other}` is the other field's label. A group of fields that only applies to some
item keys reads the operation's path params: `visibleWhen: { field:
"$path.plan", op: "in", value: ["plus", "pro"] }` (also `$record.<field>` for
the row the dialog opened from); hidden fields are neither checked nor sent.
Bad: a custom form that re-checks the pair in `onSubmit`, or one dialog per key.

**Let Admigo fill an idempotency key.** A create body field the client must
fill with a unique key takes `generate: { kind: "uuid", auto: "submission" }`:
hidden, a fresh UUID per create, the same one on a retry of the same values.
Bad: a required text field people paste a UUID into, or a custom hook that
generates one and forgets it on retry.

**Give dates relative to today, never a date baked into the config.** A date
field's `default`, `constraints.formatMinimum` and `formatMaximum` take
`"today"`, `"today+1d"`, `"today-2w"`, `"today+3mo"` or `"today+1y"`, on resource
and operation fields alike. Good: an access grant ending `default: "today+1y"`
with `formatMinimum: "today+1d"`. Bad: `default: "2027-11-22"`, which goes stale,
or a custom date field that computes the date itself.

**A `default` starts new records only.** Editing a record, or opening an
operation form from one, keeps a stored `null` ("No limit") instead of the
default. `defaultIn: ["create", "update"]` also fills an empty stored value on
edit, and `defaultIn: ["update"]` leaves new records blank. Good: `maxSeats: {
default: 50 }` for new plans. Bad: a default that silently turns a saved "no
limit" into 50 on the next save.

**Pick the input with `control`, never a custom input.** An enum with up to
four values shows as a segmented control and longer ones as a select; set
`control: "select"`, `"segmented"` or `"radio"` on the field (a resource field
or an operation input) to choose. A segmented control whose options do not fit
the width (four long labels on a phone) turns into a select on its own, so
never shorten the labels for 390 px. A boolean is a switch; `control: "checkbox"`
ticks it in a checkbox (keep this fragment). A URL field takes any scheme
people type and adds `https://` when they leave it out. Bad: a hand-made
`<select>` because three statuses came out as buttons.

**Send a constant with `fixed`, never a hidden field.** A body field the API
needs but people never choose (a source `kind` that is always `official_pdf`)
takes `fixed: "official_pdf"`: it leaves both forms and every create sends it.
A field hidden with an always-false `visibleWhen` is stripped from the request
instead.

**Word the saved toast with `copy.edit.done`, not a custom form.** Edit forms
(page, dialog, `ResourceForm id`) keep Save disabled until something changes;
`display.forms.clients.copy.edit.done: "Saved"` words the toast after a save
(bad: a hand-built details form just to say "Saved").

**Match text with `startsWith` and `matches`, never a derived flag.** A rule
compares a text with a prefix (`{ field: "external_ref", op: "startsWith",
value: "idem_" }`) or a pattern (`op: "matches", value: "^idem_[0-9a-f]+$"`) in
`visibleWhen`, `derive` cases and `tones`; wrap it in `not` to hide internal
values (bad: a derived boolean field just to test a prefix).

**Leave blank optional fields to the body rules, never send `null` by hand.**
Forms omit a blank optional field the body types as a plain string, send
`null` only where that body accepts it and `""` only for a required string.
Nullability follows each body: when the record allows `null` but the create
body does not, the importer sets `nullableIn: ["update"]`. Fix a wrong spec
with the same key: `fields: { country: { nullableIn: ["update"] } }`.

**Edit nested content with the built-in editor, never a hand-built one.** An
`object` field and a list of objects (sections, steps, questions) are edited in
place: objects as a labeled group of their parts, lists of short parts as rows,
and lists with long text or nested lists as numbered cards that collapse to
their title, move up and down or by drag, and add or remove within
`constraints.minItems` and `maxItems`. Tune a part with a dotted override,
`fields: { "content.steps.say": { label: "Say", format: "multiline" } }`;
server errors at `content.steps.2.title` land on that input and open its card.
A part's `options: { kind: "record", path: "available_citations" }` reads the
record the form edits, inside every item; `picker.label` words each option
(`"{title} · page {pages}"`), `preselect: "first"` starts new items on the
first option, and chosen values the record no longer offers are flagged with a
Remove button; `picker.unavailable: { text: "{label} is no longer available in
the current sources.", remove: "Remove unavailable evidence", from: { path:
"draft_revision.citations", labelField: "title" } }` names such a value by its
saved row instead of its raw id. Keep a part such as a section key out of the editor with `readOnly: true`
(new items take its `default`), show or lock a part per item with
`visibleWhen` / `disabledWhen` read on that item, protect base items with
`removableWhen` on the list, and edit a list of strings one per line with
`format: "lines"`.
`initial: { from: ["draft_revision.content", "published_revision.content"], by:
"kind", templates: { teach: {...}, summary: {...} } }` starts the edit form from
the first filled record path, or from the template of the record's `kind`; a
new record takes the template of the chosen kind until people edit it. A value
the update must carry but people should not see, such as an optimistic-lock
version, goes in the update operation's `input`: `operations["guides.update"]:
{ input: { expected_version: "$record.version" } }` leaves that field out of
the edit page and dialog and sends the loaded record's value with every save;
its `errors: { "409": { message, reload: true, reloadLabel: "Load current
revision" } }` words a failed save there and keeps the typed text until people
load the current record. The create operation's `errors` work the same on the
`/new` page, the list's create dialog or sheet, `ResourceForm`, a related
feed's composer, the feed view's reply box and the lookup view's add row:
`operations["clients.create"]: { errors: { "409": { message: "A client with
this email already exists", field: "email" } } }` puts the text on the Email
input.
Bad: a custom page with its own add, move and remove buttons for each list, or
a visible "Based on version" input.

**Split long forms into steps and alternatives with `display.forms`, not
custom pages.** `layout: "steps"` shows the declared `sections` as numbered
tabs that stay mounted and open on the first error after Save. A choice
between inputs (upload a PDF or give its URL) is `oneOf: [{ label, options:
[{ label, fields }] }]`: only the chosen fields show, the others are cleared
and never sent, and the chosen ones become required; `control: "select"` on the
group shows the choice as a select. A placeholder that depends
on another field or on the chosen option takes `placeholderWhen: [{ when, text
}]` (relation pickers show it too); a rule reads the chosen option as
`$choice.<group label>`, also in `requiredWhen`, which drops the field's
Optional mark while it holds: `publisher_id: { requiredWhen: { field:
"$choice.Input method", op: "eq", value: "Publisher URL" } }`. A form that
should never show "Optional" takes `optionalMark: false` on
`display.forms.<resource>`; `placeholder: false` on a field keeps its
`emptyText` out of the input. `submitWhen: "valid"` on
`display.forms.<resource>` keeps Create disabled until the form is valid
(`"changed"`: until something changed); `submitWhen: { when: <rule> }` enables
it once that rule holds and leaves the other fields to the checks on submit
(`{ when: { all: [{ field: "product_id", op: "notEmpty" }, { field:
"price_list_id", op: "notEmpty" }] } }`). Bad: a custom create page for that. The create and edit dialogs
(`create: "dialog"`, `edit: "dialog"`) follow the same `layout`, `sections` and
`oneOf`. Bad: a fake enum field
with `visibleWhen` rules on each branch, or a custom wizard.

**Limit uploads on the field.** A file field takes `file: { accept:
["application/pdf"], maxBytes: 52428800 }`: the picker offers only those types,
the form rejects other files and larger ones before sending, and the Save bar
shows upload progress. Specs that declare `contentMediaType` or a multipart
`encoding.<field>.contentType` fill `accept` already. Bad: checking the size in
a custom input, or leaving the limit to a 422 after a long upload.

**Let the form draw the file picker.** A field typed `file` or `image` shows a
drop zone ("Drop an image here or choose one"); a chosen file shows its name,
size and, for a picture, a thumbnail, with Replace and Remove. Bad: a custom
input around `<input type="file">`: the browser's own control ignores the theme
and reads differently in every browser, and `check ui` reports it as
`form.native-file`.

**Keep typed fields at their touch size.** Under a coarse pointer the shared
inputs, text areas and selects grow to 16px text and the controls to 40px, so a
phone does not zoom the page when a field takes focus. Bad: a font size or a
fixed height pinned on an input in a custom kind or page (`check ui` reports
`form.touch-text` and `scale.control` on its phone pass, which runs as a touch
screen); size custom controls with `var(--control-h)` and `var(--field-h)`.

**Fill lists from where the values live.** A list of ids or keys takes `pick`
sources: `from: { resource, param }` picks a record and adds what the operation
returns for it (every member of another group), `search: "<param>"` looks values
up and lets people tick results (`labelField`, `preselectWhen`). Object lists add
`item: { field, values }`; action inputs take `pick` in
`operations.<id>.fields`. Never hand-build a lookup dialog for this; a custom
result card goes in `display.picks.<operationId>.option`.

**Let the field type pick the control; never use a native date or color input.**
The built-in date and color pickers carry the palette, calendar, keyboard support
and tokens. A bare `<input type="date">` or `<input type="color">` looks foreign
and breaks the theme. Good: a `date` field renders the shared date picker; a color
field renders the swatch-and-popover picker. Bad: `<input type="color" />` in a
custom field or cell. `admigo doctor` flags native date and color inputs in your
code.

**Describe the field truthfully; width and textarea follow from it.**
Admigo sizes every input from its type, name and `constraints.maxLength`: short
codes, colors, numbers and dates are narrow, names, titles and keys up to 255
characters are a single line of moderate width, and only long bodies (a
`maxLength` over 255, a long-text name such as `description` over 200, a
`markdown` or `html` format) get a textarea. `format: "line"` keeps any text
field on one line whatever its limit, and `format: "multiline"` makes it a text
area. Good: a
`name` override with `constraints: { maxLength: 80 }`, or `format: "line"` on a
512-character name or a `text` body field your existing admin edits in one line. Bad: `maxLength: 5000` or
`format: "markdown"` on a short name, which turns it into a tall textarea, or CSS
that stretches inputs across a wide screen.

**Render a value through the shared formatter, not as raw text.**
Status values show their label with a dot, relations and tags show a neutral chip
with a hue dot, people show an avatar, money and dates use the locale formatters.
Good: a status cell with the label and a colored dot; a customer cell as a record
chip. Bad: a raw enum key like `to_do`, a truncated UUID as a title, or a
hue-tinted chip background that turns a column into a rainbow.

**Hide a field only when nothing reads it.**
`hiddenFields` removes the value from every record, so a hidden id, title,
currency field or a field named in a `secondary`, `link` or `derive` template
breaks the rows that read it; `admigo validate` warns about each one. Leave such
a field out of the default view's `columns` instead. Good: `columns` without
`currency` on orders whose amounts read it. Bad: `hiddenFields: ["id"]` on a
settings resource, whose rows then vanish.

**Never show a raw id as a title or a default column.**
Surrogate keys are not a display value. Keep copy-id in the row menu or the record
page; show the record's name or number instead. Good: an order titled by its
number with the id available in the menu. Bad: a column of truncated UUIDs
`#60000000-000…`, or an id column that grows to fill the table.

**Show record images contained, not cropped.**
Image fields (an `image` type, or a string named like `thumbnail_url`, `cover`,
`photo` or `logo`) become the record's picture in title cells, chips, peeks,
search and cards. Every record image uses `object-fit: contain` on the neutral
backdrop inside the same rounded frame, so box art and logos keep their edges.
People's avatars are the exception and fill their circle. Opt a field into
cropping only when square crops are known to be fine, with
`display.fields: { products: { cover_url: { fit: "cover" } } }`. Good: a box cover
letterboxed in a 4:3 card. Bad: `object-cover` that cuts the title off a cover.
A kind value that is not worth a chip (a derived "Base product" or "Accessory")
reads as muted text with `display.fields: { products: { type: { as: "text" } } }`;
`as: "chip"` does the opposite for a plain string. Both hold in record facts
and sections too, and a path through a relation (`"attempt.stage"`) takes the
reached field's settings (`display.fields["assistant-attempts"].stage`).
A list of short values (domains, codes) shows `limit` items in its cell, then
"+N" with the whole list on hover; items with `format: "identifier"` or
`"code"` (on `items`) read in mono, and `tones: [{ when: { all: [] }, tone:
"muted" }]` mutes a secondary list: `display.fields: { publishers: { domains:
{ limit: 2 } } }`. A list of enum values or `derive.flags` labels shows every
item that fits without a `limit`; `as: "text"` writes them as one line of text
instead ("Owned · Wants to test · Tested") where chips would crowd a dense row;
its column is sized to the whole line, so it needs no `width` to read whole, and
in a row too crowded for that line it wraps in the cell instead of being cut off.
A title that is a sentence (a chat's first question) wraps to two lines with
`display.fields: { chats: { first_question: { clamp: { lines: 2 } } } }`
instead of cutting off after a few words. A column whose badge and second line
must read whole ("Latest subscription", a "4 members" button) takes a minimum
width in pixels: `display.fields: { billing: { latest: { width: 260 } } }`,
also in related lists; never shorten its copy to fit.
When the picture lives in a nested summary (`product_summary.thumbnail_url`), it is
found on its own; name another one with `imageField` on the resource. A picture
built from row values, such as a service's favicon, is a derived `url` field
named in `imageField`: `imageField: "logo", fields: { logo: { type: "url",
derive: { template: "https://www.google.com/s2/favicons?domain={domain}&sz=32" },
absentFrom: ["list", "record", "create", "update"] } }`. A list of
photo addresses (`photos`, `images`, `screenshots`) shows as a gallery, and so
does a list of `{ id, url, width, height }` items named for images: its `url`
reads as an image, and `itemOperations` on it keep the gallery with its upload,
order and delete. Bad: `as: "numbered"` with an item title such as "{width} ×
{height}", which drops the pictures (`check ui` reports
`data.media-without-picture`).
An object named for an image (`image: { url, thumbUrl, width, height }`) reads
its `url`, `src` or `path` as the picture, and addresses named for banners,
posters, screenshots, artwork, backdrops and favicons read as images too. A
`url` field whose address ends in .jpg, .png, .webp, .gif, .avif or .svg shows
the picture only when it is on the admin's own host or its API host; from any
other host, and in free text, it stays a link, so a record cannot load an
outside image you did not choose. A root-relative picture (`/storage/a.jpg`)
loads from the API host. To show pictures from an image host, type the field as an image in the
resource override (`fields: { original_url: { type: "image" } }`); for Markdown
bodies pass `images={{ allow: ["cdn.example.com"] }}` to `Markdown`. A stored
key with no address (`covers/124610.jpg`) stays text. A list of attachments
that carry only an `id` shows no picture: the item template sees only the item,
so return a `url` per item from the API. A
record's big picture is `imageField`, then its other filled image fields (the
plainest name first), then the first photo of its own photo list; a list of
related records with pictures (`expansions`, `versions`) never replaces it, and
when one picture fails the next filled one shows. Image fields other than the
record's picture stay in its details, and an empty picture column shows the
record's next filled picture. A record wears a round mark only when it reads as a
person: an `avatar` image, its own email, or a `name` with a `photo` or
`picture` image; a lot or product with a `photo` keeps a square mark. A gallery view is offered only when list
rows carry a picture: a field with `absentFrom: ["list"]` does not count
(`check ui` reports `data.gallery-without-pictures`, `data.picture-as-link` for
a picture shown as its address and `data.broken-picture` for one that does not
load).

**Name the title field when the guess is wrong.**
Records are titled by a `name`, `title` or `label` field when there is one. When
there is none, or it is the wrong one, set `titleField` on the resource
override; for a title made of several values, add a derived field and name it.
Good: `sales: { titleField: "heading", fields: { heading: { type: "string",
derive: { template: "{product.name} · {sold_on}" } } } }`. Bad: a list titled
`#15`, or `globalSearch.title` set only to get a title. Head a resource's ⌘K
hits with `globalSearch.group: "People"` (and `icon: "resource"`, `subtitleStyle:
"mono-end"` for a slug or email at the row's end) when the area name reads better than
the resource label. A field whose text the title repeats on the rows
(`name` beside `titleField: "display_name"`, or a code the title formats) leaves
the default columns on its own. Bad: naming both in a view's `columns`, which
`check ui` reports as `data.duplicate-column`.

**Write years and identifiers as plain digits.**
Years (`year`, `*_year`) and identifiers or codes (`*_id`, `sku`, `zip`, phone
numbers) never get thousands separators; counts and amounts keep the locale
grouping. Good: `1995`, `291457` in monospace. Bad: `1,995`, `291,457`.
Strings that are codes (slugs, model names, locale codes) take `format:
"code"` or `"identifier"`: monospace, the raw value with the full value or the
enum label in its tooltip, and `transform: "uppercase"` for `DE` instead of
"German". Bad: a custom cell for a mono value.
A mark before an identifier, such as `#5`, is `prefix: "#"` on the id field or a
`code` / `identifier` field: cells, record facts and the copy button use it and the
column keeps its identifier width. Bad: a derived `"#{id}"` text column.
When a name does not say it, set the field's `format` in the override:
`"year"` or `"identifier"` for plain digits, `"percent"` for a ratio,
`"share"` for a ratio drawn as a bar (with `tones` for thresholds),
`"duration"` with a `unit` (`ms`, `s`, `min`, `h`, `d`) for a length of time
(add `durationStyle: "precise"` for timings such as `868ms` and `7.6s`, and
`durationSpaced: true` for `868 ms` and `7.6 s`),
`"date"` for a date-time shown as a date, `dateStyle: "medium"` to keep the year on dates of
the current year ("Mar 4, 2026", not "Mar 4"), `timeStyle: "seconds"` to write
the seconds of a date-time ("10:00:05", for request logs; also under
`surfaces.record`; a fixed `format.dateTime` pattern such as `"MMM d, yyyy,
h:mm a"` gains `:ss` after its minutes), `datePattern: "dd.MM.yyyy"` (or
`"MMM d, HH:mm:ss 'UTC'"`) for one field written in its own pattern in cells,
record facts, templates and its date input (whose placeholder spells the
pattern in upper-case tokens, "DD.MM.YYYY" or "MMM DD, YYYY"; translate the
tokens through the `form.date.day`, `month`, `monthName` and `year` messages of
`i18n`), next to the app-wide `format.dateTime`, `"relative"` for times people read
as "3 hours ago" (last seen, last sync); any other `unit` (`"chars"`, `"kg"`)
follows the number. `fractionDigits` fixes the decimals of a plain number
(`weight: { fractionDigits: 2 }` reads `2.30`, also in facts).
Never format these in a custom kind or a renamed column.
When the unit changes per row (a balance in USD for one provider and in
characters for another), set `unitField` to the field that holds it; that
field's `enumLabels` word the unit (`unit: { enumLabels: { characters: "chars" } }`
reads "46,000 chars"), and each row keeps its own decimals. Derived values
over these fields (`{balance|money}`, `{spent|number} chars`) read in the app
format in cells as on the record page. Money
keeps `money.fractionDigits` on every surface (`fractionDigits: 0` for whole
dollar orders). `money.zero: "Free"` writes that text instead of
$0.00 in cells, facts and `{price}` templates (bad: a derived case per field).

**Integer micro-units: `money.exponent`, never a float or a template.**
An API that sends money as integer strings in millionths of a dollar
(`creditMicros: "125437500"`) takes
`money: { scale: "minor", exponent: 6, encoding: "string" }` (the importer
writes this for `*Micros` / `*_micros` integer-string fields). Lists show
cents ("$125.44") with the exact amount in the tooltip ("$125.4375"), record
pages and the header show it exactly, an amount under a cent keeps its digits
("$0.0042"), and `sign: "always"` signs ledger rows ("+$1.00", "−$0.002").
The input takes the major amount with the `$` addon and up to six decimals,
a leading `-` only when the field's `pattern` allows one, and writes the
exact integer string; it says "Use up to 6 decimal places", "Enter an
amount", "Enter an amount of 0 or more" or "Enter a smaller amount" (more
digits than the `pattern` admits). Override those with
`messages: { precision, format, negative, tooLarge }`. Rules compare such
strings exactly (`{ field: "creditMicros", op: "lt", value: 0 }`). Blocks
take the same unit: `<Metric value="125437500" previous="62718750"
format="money" scale="minor" exponent={6} />`, and
`useFormat().money(value, { scale: "minor", exponent: 6 })`. Bad: dividing
by `1e6` in a derived field or a custom cell.

**Show progress with `format: "progress"`, not a "3/8" template.**
A count with a total (chapters ready of all chapters, pages done) takes
`format: "progress"` with `totalField: "chapters"`, or the format alone on a
`{ completed, total }` object: cells and record facts draw a short meter with
"3/8" that turns positive once complete. A nested count works the same as a
fact: `"progress.ready": { format: "progress", totalField: "total" }` with
`facts: ["progress.ready"]` reads the sibling `progress.total` (a full path
such as `"progress.total"` works too). `progressLabel: "{value} / {total}
clips ready"` words the count (beside the meter in cells, above it on the
record page). Use `Progress` for the same meter on a custom page
(`showLabel={false}` for a bare bar beside your own count, `text` and
`layout="stacked"` for a worded count above it).
Bad: `derive: { template: "{ready}/{chapters}" }` or a ratio
field only to feed `format: "share"`.

**Write a list of years with `format: "ranges"`, never a hand-made join.**
A list of whole numbers (model years, seasons, editions) takes
`format: "ranges"`: `[2011, 2012, 2013, 2016]` reads "2011–2013, 2016" in
cells, record facts and cards. A value that stands for an unknown one (a
`9999` year) goes in `emptyValues: [9999]` with `emptyText: "n/a"`: it reads
"n/a" on its own and inside the ranges ("2016, n/a"), and is left out
without an `emptyText`. Bad: a derived field or a custom card that joins the
years itself, or a `9999` shown as a year.

**Show one field value in a custom page with `FieldValue`, never a hand-made
chip.** `<FieldValue resource="runs" field="status" value={row.status}
record={row} />` renders it like the lists: status colors from
`display.statuses`, enum labels, related records by name, formats such as
`relative`, `tones` and short labels. Bad: a `<span>` with a hand-picked color
for a status the lists already color.

**Rename a field per place with `surfaces`, not with a second field.**
`label` is the default; `surfaces: { list, filter, form, record }` each take a
`label` (`filter` and `form` also take `enumLabels`) for the column, the filter
chip, the form input and the record fact. `list: { enumLabels: { en: "EN" } }`
shows a short code in cells with the full label in the tooltip, while filters
and forms keep the full label. Good: `name: { label: "Name",
surfaces: { list: { label: "Product" } } }` or `seats: { surfaces: { form: {
label: "Seat count (leave empty for a base guide)" } } }`. `record` also
takes `format`, `unit`, `fractionDigits`, `durationStyle`, `durationSpaced` and
`dateStyle` for the record page and peek alone: `duration_ms: { format:
"duration", unit: "ms", durationStyle: "precise", surfaces: { record: {
format: "number" } } }` reads "11.2 s" in the list and "11,193 ms" in the
facts. Bad: a derived copy of the field only to change its column header or
its record format.

**Word a picker with `picker`, not a custom select.**
`picker: { label: "{title} · {locale}", labelWhen: [{ when, suffix: " (default)"
}], empty: { title, filtered }, create: false }` sets the option text, marks
options a rule matches, explains an empty picker and drops "Create new…" where
people must pick an existing record. Good: `source_id: { picker: { label:
"{title} · {locale}", empty: { title: "No ready sources yet. Verify a document
first." }, create: false } }`. `picker` words form pickers only, so a "(default)"
suffix never reaches the list filter; `surfaces.filter.picker` words the filter
options when they need it. Bad: a hand-built combobox over a fetched list.

**Override a nested field by its path, not with a derived copy.**
A key with dots in `fields` reaches inside objects and lists of objects, the
paths `hiddenFields` takes: `"messages.role": { enumLabels: { user: "Question",
assistant: "Answer" } }` relabels each message's role, and
`"messages.attempt.latency_ms": { format: "duration", unit: "ms" }` formats a
value nested deeper. `[]` after a list name reaches its items, also plain ones:
`"accessory_slugs[]": { relation: { resource: "products", kind: "belongsTo"
} }` turns a list of product slugs into a multi product picker with record chips;
with `key: "email"` (or any other field of the target) the picker stores and
sends that field instead of the id, also when the item override sets `type:
"relation"`.
Bad: a derived field per item value, or a custom thread only to rename "User".

**Name both values of a yes-or-no field.**
`false` reads "No" and a missing value stays empty, so the two never look alike.
When yes and no are not the words people use, set `enumLabels` on the boolean;
its filter offers and names the same words ("State is On"), and
`surfaces.filter.enumLabels` words the filter alone.
Good: `is_accessory: { enumLabels: { true: "Accessory", false: "Base product" } }`.
Bad: a derived text field or a custom kind that only maps a boolean to words.

**Show one value per column.**
A cell shows one value. `secondary` adds one short, closely related field
(a unit, a status detail, an email under a name) and drops out on its own
while the value beside it is cut. Identifiers (SKU, serial number) and categories
(channel, source) get their own columns, which hide by priority when the
table runs out of room. Titles come from name-like fields, never from ids,
codes or categories. `admigo validate` warns with `field.crowdedSecondary` on a
`secondary` that joins several fields or holds a separator such as "•" or "·",
and with `resource.codeTitle` on a `titleField` derived from ids, codes or
categories. Good: `weight: { secondary: "{weight_unit}" }`, `sku` and
`channel` as columns. Bad: `name: { secondary: "{sku} • {channel}" }`.

**Let sites show their favicon (opt-in).**
With `display.favicons` set, values that name a site show its favicon instead
of the colored dot in cells, chips, filters, board columns and legends: `url`
fields, and `website`, `url`, `domain`, `platform`, `source` or `provider`
fields whose values are URLs, domains or a platform word (`example` reads as
`example.com`). Favicons are off by default. `favicons: "google"` uses Google's
public favicon service, which receives every domain shown: tell the owner
before turning it on (`admigo theme --favicons google` writes it and records the
answer; `--favicons off` removes it). `favicons: (domain) => url` uses their own host. Name the
domain yourself with `display.fields.<resource>.<field>.site: { domain(value) }`
and turn a field off with `site: false`. Good: `favicons: "google"` after the
owner agreed, `vendor: { site: { domain: (value) => String(value) + ".example" } }`.
Bad: a custom cell or kind that draws an `<img>` for each platform.

**Shape embedded tables through the item fields.**
A list of objects on a record page shows as a table whose columns come from
its items. Give `fields.<list>.items.fields` the labels, money, enum labels and
`secondary` lines you want; a field named in another column's `secondary`
folds into that column. Good: `history.items.fields` with `final_price` as money
and `sale_status` with `secondary: "→ {finish_status}"`. Bad: a custom section
that redraws the same table.

**Mark rich text and JSON by format, not with custom renderers.**
Set `format: "markdown"` or `format: "html"` on a long text field: lists show
one plain line, record pages render it sanitized, and forms get Write and
Preview tabs or a rich text editor. JSON fields get a viewer and a checked JSON
editor on their own. Good: `body: { format: "markdown" }`. Bad: a custom kind
or page that pipes the field through `dangerouslySetInnerHTML`.
An answer that cites sources as `[1]`, `[2]` takes `markers: "citations"` next
to `format: "markdown"`: the markers render as small superscript numbers on
record pages and in thread bodies (`"messages.content": { format: "markdown",
markers: "citations" }`). Bad: a custom answer renderer that splits on `[n]`.
Markdown from records never loads images from other hosts: they show as a
link with their host, so opening a record cannot ping an outside server. Keep
that default; pass `images={{ allow: ["cdn.example.com"] }}` (or `"inline"`)
to `Markdown` only for text you trust on your own pages. Bad: a custom renderer
that turns every `![](…)` into an `<img>`.

**Show countries by flag and name.**
ISO country codes in fields named `country` or `*_country` get a flag, the
country name and a searchable picker everywhere. For other names set
`format: "country"`. To keep a plain ISO-2 text input where the site has one,
turn the kind off for that field and let core shape the value:
`display.fields.clients.country.kind: false` with the core override
`{ transform: "uppercase", description: "ISO code, e.g. DE" }`.
Bad: a custom flag cell or an enum of 250 country codes.

**Let flat objects read as facts.**
A field holding a flat object of plain values, such as a parcel's
`characteristics: { "Primary finish": "Solid oak", Capacity: 48210 }`, shows as
label and value rows on record pages and peeks by itself; only nested data
keeps the JSON viewer. Bad: a custom section that maps the object's keys to
`Facts` items.

**Derive display values in the config, not in custom cells.**
A range, a status built from flags, a count of a list or a composed title is a
derived field in the override: `derive: { template }`, `{ cases, otherwise }`,
`{ count, where? }`, `{ find, where?, value }`, `{ flags }` or `{ lookup }`;
an item of a list takes its own (`"plans[].seatLimit": { type: "string",
derive: { cases: [...] } }` reads the item's values). Case values are templates
too (`value: "https://canopy.example/parcels/{parcel_number}"`), and a derived field
reads the ones declared before it, on related list rows too (a `secondary:
"{recorded_as}"` of a derived case). Rows of a related list read their parent
record as `$parent`: `lookup: { ids: "candidate_ids", from:
"$parent.candidates", key: "id", label: "product_summary.name" }` names a
meeting answer's chosen products (bad: a custom cell that fetches the meeting); a
`link.to` on such a row reads it too (`id: "{$parent.id}"`), and so do its
cell, the row's edit dialog and its `copy.edit` templates, also when the list
is keyed by another parent field (price lists under a product's `id` while the
product page is keyed by `slug`). Pick one value from the list item that matches the record with `find`: `derive: { find: "history", where: { field: "computed_dispatch_date", op: "eq", valueField: "$parent.computed_dispatch_date" }, value: "id" }` is the id of the parcel's current history entry (empty when none matches); inside item rules (`where`, `some`) `$parent` is the record holding the list. Use the derived field in `visibleWhen` and in action `input` (`history_id: "$record.current_history_id"`); bad: `$record.history.0.id`, which takes the first entry whatever it is. Color a value by a rule with `tones`, add a muted second value
with `secondary` (one short related field; its empty parts drop out: `"{year} {edition}"` reads `2009`; a `secondary` of one field, such as `"{test_mark}"`, takes that
field's `tones`, so a red "TEST" marker sits beside a status; a `secondary` of one
list field shows a badge per item, labeled by its `items.enumLabels`, such as
"Sample: north" beside a serial number; `secondaryLayout: "below"` stacks it as a muted
second line, which makes a title cell of picture, name and subline, a list of
templates stacks one line each (`secondary: ["{window_words}",
"{spend_rate|money|code}/h now"]` puts the window and the rate on lines of their
own; an empty line drops out), `secondaryLayout: "before"` writes it in front
of the value at the value's size and, in a status, between its icon and label
(a derived `outcome` enum with `secondary: "{status}"` and `secondaryFormat:
"code"` reads "404 Client error" in the range's tone), and `secondaryFormat: "code"` writes it in monospace, such as a slug under a product
name, while the `code` filter writes one value in monospace:
`"{locale|upper|code}"` reads "EN" in mono;
`surfaces.list.secondary` and `surfaces.record.secondary` give the list and the
record page lines of their own, such as the time in the list and the time with
its zone on the record), and normalize typed input with `transform`. Rename
pieces of shown text with `replace: { shopsync: "AutoSync" }` (case-insensitive,
inside the text too: "ShopSync importer" reads "AutoSync importer" in cells, facts,
chips, templates and titles; filters and writes keep "shopsync"; bad:
a derived twin field or a `derive.cases` per spelling). Show a negative flag
the positive way with `invert: true`: `is_hidden: { label: "Visible", invert:
true }` is a Visible switch that is on while `is_hidden` is false, and writes,
filters, sorting and facet counts stay right (bad: a derived
`!is_hidden` field next to a hidden raw one; rules and templates on the field
read the shown value; `writes` routes send the stored value, range filters on
it are refused, and validation rejects it on a resource with operation
validation or when an action sends the field to an operation). `placeholder` hints an empty input ("−50%") without changing what an empty value reads elsewhere (`emptyText`). Rules can read
nested paths and compare two fields with `valueField`. Good: `readiness: {
type: "enum", enumValues: ["ready", "pending"], derive: { cases: [{ when: {
field: "has_specs", op: "eq", value: true }, value: "ready" }], otherwise:
"pending" } }`. Bad: a custom kind that computes the badge, or the same
logic copied into a custom page.

**Write record text with the template language, not with extra fields.**
`derive` templates and case values, `secondary`, `emptyText`, link and picker
labels and record notices share one grammar. A bare `{field}` reads like its
cell (dates in the app format, money with currency, enum labels). Filters:
`{locale|label}`, `{stage|humanize}`, `{locale|upper}`, `{code|lower}`,
`{at|date}` (the day only, also for a date-time), `{views|number}`,
`{price|money}`, `{locale|language}` ("en" reads "English" in the interface
language), `{region|country}` ("AT" reads "Austria"), `{started_time|time}`
("19:15:00" reads "19:15"; a date-time reads its clock time, in the app's
`hour12` and time zone; `{at|time|seconds}` keeps the seconds, "10:00:05",
and `{at|date|seconds}` does the same for a date with its time),
`{dispatch_at|relative}` ("in 3 hours", "2 days ago"; `secondary:
"{dispatch_at|relative}"` on `dispatch_at` itself puts the relative time with a
past or future arrow beside the formatted date in cells, facts and peeks),
`{share|percent}` ("0.042" reads "4.2%", 0 reads "0%"; the field's
`fractionDigits` sets the most decimals) and
`{error_code|raw}` (the stored value, no enum label). An object with keys
of its own (`timings_ms: { retrieval: 120, model: 2400 }`) writes
"retrieval 120 ms · model 2,400 ms" from `{timings_ms}` once the field has
`unit: "ms"`. `{payload.changes|keys}` lists only the keys ("company, vatId"). `{name ?? query}` falls back (a quoted choice is plain text:
`emptyText: '{snapshot_name ?? "Account unavailable"}'` names a deleted
person),
`{min_seats..max_seats}` writes "2–4" (one value when equal), `{#items}`
counts a list, and `{? · draft r{draft.number}}` drops with its text when its
value is empty (`{? · {cache_write|nonzero} cache write}` also when it is 0). Rules match one list item on several conditions with
`{ field: "warnings[]", op: "some", where: { all: [...] } }` and compare a
count with `{ field: "#selected_pages", op: "neq", valueField: "page_count" }`.
Good: `emptyText: "Recorded as {buyer_name}"` on a relation that can be
null; `secondary: "{status}"` on an enum shows its label. Bad: a hidden helper
field per label, a custom cell that formats a date, or an `otherwise` that
copies a template minus one part.

**Link values with templates.**
A value that has a page elsewhere gets `link: "https://site.example/{slug}"`
on its field; a record with a public page gets `links: [{ label: "View on
website", href: "https://site.example/products/{slug}" }]` on its resource; an
admin path (`href: "/sources/{source_id}"`) opens in place. A link to another
admin page names it instead of spelling the path: `to: { resource, id?, tab?,
filters? }` opens a record (`id: "{user_id}"`), one of its tabs (`tab:
"billing"`) or the list filtered by this record's values (`filters: { user_id:
"{id}" }`). The object form `link: { href | to, label?, when? }` replaces the
value with a label ("Chat", "Billing") and `when` limits the link to rows that
match a rule; on a list of objects the link belongs to each item and reads the
item's values. A resource link with `placement: ["row"]` also shows as a text
link at the end of every list row; `variant: "button"` with `icon: "calendar"`
(a resource icon name) makes a record link an outline button with an icon, such
as "Meetings" on a group. Bad: a custom header section with a button inside. For a link people
must see on every row ("Review" with "View sale"), add a read-only derived
field with that label, `derive: { template: "{id}" }` and `link: { to, label:
"View sale" }`: it is a column of its own, not a row link that shows on hover. Templates read nested paths
(`/products/{base_product.slug}`). A nested summary object named after a resource
(`product_summary`) already shows as that resource's chip. Good: `conversation_id:
{ link: { to: { resource: "conversations", id: "{conversation_id}" }, label:
"Chat" } }`. Bad: a custom cell that only wraps a value in an anchor.

**Generate codes in the field, not in a custom form.**
A text field people fill with a random code (promo codes, invite keys) takes
`generate: { length, alphabet }`; the input gets a Generate button. Leave out
look-alike characters such as 0, O, 1 and I from codes people type.

**Describe list items so the chips input can check them.**
A list of short strings is edited as chips. Give its `items` a `pattern` and a
`transform` (`items: { type: "string", constraints: { pattern: "^[A-Z]{2}$" },
transform: "uppercase" }` for country codes) so pasted text splits, normalizes and marks
the bad items itself. A list of integers (`items: { type: "integer",
constraints: { minimum: 1, maximum: 200 } }`, pages to read) gets the same chips,
keeps numbers outside the bounds in the input with the reason under it ("300
not added: Enter 200 or less") and sends numbers. Bad: a single
text field with "comma separated" in the help text. A check only the app can do
(IP ranges, tax ids) is a field kind matching the item:
`defineKind({ name: "ip-entry", match: (field) => field.name === "allowed_ip",
parse: (value) => (typeof value === "string" ? value : undefined), validate:
(text) => check(text).error, text: (text) => check(text).canonical })`. The
chips input refuses an entry with its `validate` message ("300.1.1.1 not
added: …"), stores its `text` form and drops duplicates of that form.

**Feed choices from the API, not from hard-coded lists.**
A choice that comes from another endpoint gets an `options` source on the
field (`resource`, or `operation` with `path` into the response), with
`dependsOn` for chained choices, `disabledWhen` for options that cannot be
picked and `hiddenWhen` for rows that must not be offered at all (the record
the form works on as its own target: `{ field: "id", op: "eq", value: <id> }`,
or the row another field picked: `valueField: "$form.source_id"`; rules also
read `$parent`, and a value the field already holds stays listed); tables and facts then show the option's label, and a value no option
matches reads `#id`. `path` walks nested lists with `[]` (`data[].product_versions[]`) and lists
each value once, and list filters on the field use the same choices, unless
`surfaces.filter.options` gives the filter a source of its own (a form that
lists the picked price list's editions with `kind: "record"`, a filter that lists
every edition of the product from an operation). Choices
that live inside a record take `{ kind: "record", path, labelField }`: without
`from` they come from the record the form or action works on (a product's
`versions`), with `from: "price_list_id"` from the record picked in that field
(the chosen price list's `product_versions`). Choices that come with the list itself,
a sibling array beside the rows (`{ data: [...], brands: [...] }`), take
`{ kind: "meta", path: "brands", labelField: "name" }`: list cells, related
list cells and their inline selects read that array from the response that
loaded the row, with no extra request (bad: an `operation` source that calls
the same list again). `dependsOn.field` may be a path of the
picked record (`"$picked.product_slug.id"` when the API wants the id behind a
slug) or of the current record (`"$record.id"`). `preselectWhen` picks the
default option from its row (`{ field: "is_default", op: "eq", value: true }`)
while the field is empty. A list field with `options` (a `list<integer>` of
edition ids, a list of page numbers) is edited as a checkbox grid of those
options, with a filter and select all / clear once it has more than eight,
and one option per line with the whole label once a label runs past 32
characters (citations named by document and page);
`imageField` and `descriptionField` (a path or a template such as
`"{locale|upper} · {publisher} · {year}"`) give each option a thumbnail and a
detail line, in the grid and in selects. An `operation` source over a paged endpoint (target sources, revisions,
evidence regions) takes `paged: { perPage: 25, lastPage: "meta.last_page" }`
and `searchParam: "q"`: the select searches the server and offers Show more,
and a list field's checklist pages the same way. Add `mode: "pages"` (with
`previous: "Previous regions"` and `next: "Next regions"` for worded buttons) to
show one page at a time with Previous and Next and a "2 / 7" count instead of
Show more; picks on other pages are kept. `query: { ready_for_print: 1 }`
sends fixed params with every options request (only ready sources), and
`dependsOn` works the same in a standalone `FormField` inside your own
`FormProvider`: it reads the other fields of that form. Items without ids nested in rows
(regions of chunks) fill a list of objects: `path: "data[].regions"`,
`labelField: "Page {page} · {$parent.text}"` (`$parent` is the chunk), no
`valueField`; each checked option adds the item cut to the list's item fields
(`{ page, bbox }`). Bad: a custom checklist that compares items as JSON. Bad: hand-built Previous and Next
buttons beside a select. An optional select names its empty choice with the
field's `emptyText` ("Generic within selected rules"), listed first, and the
closed select shows it while the value is empty (`null` or `""`); a select with
no value shows the field's `placeholder` instead of "Choose…". Bad:
a custom input that fetches the price list to list its editions. A parent picker on a tree takes `relation.exclude:
"self-and-descendants"`. A relation whose value holds another field of the
target than its `idField` (a `product_id` pointing at products keyed by `slug`) takes
`relation.key: "id"`; cells, filter chips, filter and form pickers and the
record page then look the record up by that field and pick its `id`: one
filtered read per value when the target list filters by the key (give the key
`filterOps: ["eq"]` or a `filterParams.eq`), otherwise one shared read of the
target list for all cells, which holds at most 500 records. To keep such a key
out of the target list's filter bar, set `absentFrom: ["filter"]` on it, not
`filterOps: []`: an empty `filterOps` also stops the lookups from filtering, so a
product past the first 500 shows as `#4105`. Bad: an enum copied from today's API
response.

**Show server suggestions and defaults next to the input.**
When the API computes a suggestion, a default with an override flag or
warnings for a value, point the field at them with `suggestFrom`,
`defaultFrom`, `overriddenFrom` and `warningsFrom`; for "copy the address from
another customer" use `fillFrom`. The form then offers Use, Reset to default
and Copy from… itself. Bad: a custom form section that re-implements them.

**Load type-specific fields from the endpoint that serves them.**
When the API lists the types of a field and the inputs each type needs (`GET
/promocodes/types`), set `union: { discriminator: "type", variants: [],
variantsFrom: { operationId: "promocodes.types" } }` on the field instead of
writing one form per type.

**Put inline edit rules on the field.**
Lock edits per row with `disabledWhen` and say why with `disabledReason` (a
template; in a related list both read the record page's record as `$parent`, so
`{ field: "$parent.catalog_id", op: "empty" }` locks every row until the parent
is mapped; an empty locked cell shows the reason in place of `emptyText`, a
filled one keeps its value with the reason as its tooltip, and screen readers
hear it with the cell);
save through a member action with `editVia`; let a small enum step through its
values with `format: "cycle"`; autosave a whole edit form with
`display.forms.<resource>.autosave`. Bad: a custom cell with its own save
button.

**Describe staged uploads instead of writing an uploader.**
When files go to `POST /files/upload` and the record keeps the returned path,
set `upload: { operation, key: "path", url: "url" }` on the field; add
`groupBy` for photo types and `readOnlyWhen` for items another system owns.

**Show hierarchical data as a tree on every surface.**
Pickers, filters, facets, bulk move, search, chips and breadcrumbs all use the
shared tree. A selected value shows its full path, not just the leaf. Good:
`Lighting › Floor lamps` in the field and the picker. Bad: a flat list of
categories, or a selected value showing only `Floor lamps`.

**Keep identifier and number columns fixed; share the slack.**
Id and number columns never grow to absorb free width; the remaining space is
shared across the flexible columns so the table fills its panel without one
column hoarding. Good: an id column capped near 112px. Bad: an id column stretched
to 600px while the name column truncates.

**Customize values through metadata and slots, not hand-styled markup.**
Cells, chips and form controls come from field metadata, so changing a field's
`type`, `format`, enum labels or `display.statuses` changes it on every surface at
once. For bespoke card or feed content use the view slots (`renderCard` on
`GalleryView` and `DirectoryView`, `renderItem` on `FeedView`) and style it with
tokens. A built-in gallery takes its card from `display.cards.<resource>`:
`{ image, badges, facts }` picks the cover field, the badges over the cover and
the facts of the default card, and a function gets the `renderCard` slot
(`record`, `title`, `image`, `facts`, `value(field)`, `open`, `save`,
`selected`, `select`) and keeps the list's toolbar, chips, views, pager and
peek. Reach for the object first; render `value(field)` in a bespoke card so
its values read as their cells. Good: `display.statuses: { orders: { shipped: { glyph: "check", hue:
"green" } } }`. Bad: a custom card that paints its own status pill with a raw hex
background and a one-off radius, so the same status looks different on the
table and the card. A style may cover only some values: the others read as
plain text, and a flag takes one too, so `"accounts.is_sandbox": { true: {
glyph: "filled", hue: "amber" } }` with `enumLabels: { true: "Sandbox", false:
"Production" }` badges only sandbox rows. A `secondary` placeholder of a string
field with `enumLabels` reads its label (`"{store}"` is "App Store").

**Register a field kind once instead of drawing a value in several places.**
When no type or `format` renders a value well, define a kind with `defineKind`
and pass it as `<AdmigoApp kinds={[...]} />`. One kind covers the table cell,
board, gallery and directory cards, record facts and the peek (`value`), the
form and inline editor (`input`, with `validate`), the filter operators and value
editor (`filter`), and the text used by ⌘K and screen readers (`text`).
Detect it with `match` on metadata, or name it per field with
`display.fields.<resource>.<field>.kind`. Use only tokens, keep the cell compact,
and give graphical cells the `text` prop as their accessible name. Format with
the `format` that `text`, `validate` and every part receive: the same
formatter as `useFormat()` (`number`, `money`, `date`, `dateTime`, `relative`
and more, following the app's patterns and `hour12`) plus `country`, never with a
hard-coded locale or `Intl`; set `icon` for
the header and filter menu icon. Reusing a built-in name (`color`, `money`,
`phone`, `date`, `datetime`, `relation`, `image`, `tags`, `markdown`, `html`, `country`) replaces only the parts
you define and keeps the built-in detection.

Good:

```tsx
const rating = defineKind({
  name: "rating",
  match: (field) => field.format === "rating",
  parse: (value) => (typeof value === "number" ? value : undefined),
  text: (value) => `${value} of 5 stars`,
  cell: ({ value, text }) => (
    <span role="img" aria-label={text} className="text-warning tabular-nums">
      {"★".repeat(value)}
    </span>
  ),
  input: StarsInput,
  filter: { operators: ["gte", "eq"] },
});
```

A kind's `input` also gets `values` (the record values, `$record` and `$path`),
so options can follow the item being edited. `FieldChecklist` is the input for a
catalog of response fields or permissions: `options: [{ value, label,
description, requires }]`, `included` for the "Always included" line, search, a
count and Clear selection, with required options selected and locked:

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
      included={alwaysFor(values.$path?.plan)}
    />
  ),
});
```

Bad: a `renderCard` slot that draws stars, a separate custom table column and a
hand-made form field for the same rating, or a `cell` with a raw hex color and no
accessible name. The table, the cards and the filters then disagree, and screen
readers hear "black star black star".

## Verify

Run `admigo doctor` to catch native date and color inputs and raw hex in custom
code. Run `admigo check ui` to catch flat hierarchies, bare counts, loud
chips, oversized id columns and truncated cells on the running app.
