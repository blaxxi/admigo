# @admigo/cli

## 1.0.0-beta.3

### Patch Changes

- 03125ad: File and image fields draw a file picker instead of the browser's own control: a drop zone that takes a dropped or chosen file, then shows its name, size and a thumbnail for a picture, with Replace and Remove. `admigo check ui` reports a browser file control left on a form as `form.native-file`.
- b65a419: A board column that fails on a filter, sort or search the backend rejects says why and offers Reset view instead of a Try again that can never work. A list link that carries a search for a resource without search ignores it and says so, instead of failing the whole list. Filter tiles in the metrics band are named by their label and count, with the hint as their description, so a screen reader no longer announces just "22". Rows of read-only tables that open a record are reachable with Tab and open with Enter. `admigo check ui` reports a control whose accessible name is only a number as `name.bare-number`.
- dd8c0e9: The generated `index.html` carries `<meta name="color-scheme">` from the scheme answer, so a dark system no longer flashes a white page before the admin loads; `admigo theme --scheme` keeps it in step and `admigo doctor` reports a page without it.
- 224a4c7: Records show their pictures wherever they have one. A record's big picture follows `imageField`, then its other filled image fields, then the first photo of its own photo list, and moves on to the next one when a picture fails to load; a list of related records with pictures no longer hides it, and the other image fields stay in the record's details. A record that only lists photos wears the first one as its mark. The gallery view is offered only when list rows carry a picture. A `url` field pointing at an image file on the admin's own host or its API host shows the picture (other hosts stay links, under the same policy as Markdown images), and an image field holding a stored key shows the key instead of an empty cell. Objects named for an image read their `url`, `src` or `path` as the picture, and banners, posters, screenshots, artwork, backdrops and favicons read as images. `admigo check ui` reports `data.gallery-without-pictures`, `data.picture-as-link` and `data.broken-picture`. Root-relative pictures (`/storage/a.jpg`) load from the API host, an empty picture column shows the record's next filled picture, and a record no longer wears the picture of a related record it links to. Small marks keep their corners within a few pixels and take initials only from words with letters, showing the icon otherwise, and a record with a `photo` but no `name` keeps a square mark instead of a person's round one. An unknown currency code shows the plain number followed by the code instead of crashing. Generated admins register the mock worker under the app's base path, and `admigo upgrade` adds it to existing ones.
- 34535b8: Column headers show their label alone: the field icon before every label is gone, and an arrow appears only for the active sort (and on hover or keyboard focus where a column sorts). The header stays the button that opens Sort and Hide. `admigo check ui` fails on a header that shows a decorative icon while it is not sorted, as `table.header-icon`.
- 03125ad: Phones no longer zoom the page when a field takes focus: under a coarse pointer inputs, text areas and selects use 16px text, and toggles, locale chips, the period control and tile legends grow to the 40px touch height with the other controls. `admigo check ui` runs its phone pass as a touch screen, accepts 28–44px controls there, and reports a typed field under 16px as `form.touch-text`.
- 4e30ffb: Text no longer goes below 12px: sidebar section labels, count badges, chart axes and value labels, the workspace initial, command menu group headings, tile captions, locale chips, map labels and the version badge moved from 11px to 12px. 11px (`text-2xs`) now belongs to keyboard hints and to the initials of 16px and 20px avatars, which are sized to their disc. `admigo check ui` fails on any other text under 12px as `scale.small-text`.
- c0aec12: New admins now ask for Vite `^8.3.7` or later. Vite 8.3.0 to 8.3.6 let a dev server opened to the network run code sent by another machine. Existing admins should update Vite in their own `package.json`.

## 1.0.0-beta.2

### Patch Changes

- 85178cd: `admigo check ui --out` now writes the same counts to `report.md` as the command prints: errors (blocking rules), warnings, allowed findings and routes that failed to load. Before, the report called routes that failed to load "errors", so a run could print "50 errors" while its report said "0 errors".
- fa38953: `admigo doctor` reports site icons as off when the interview answered off: the saved answers in `src/admin.config.ts`, which the generated entry imports, are no longer read as a custom favicons provider.
- a52393c: Lists lead with the date of the record's own event: a required date named for it (`placed_on`, `issued_at`) ranks above nested dates (`payment.due_on`) and audit stamps (`created_at`), even when a saved view sorts by the creation date, and `admigo init` sorts the "All" view newest first by that date. `isEventDateName` from `@admigo/core/primitives` tells such names apart.
- 29460f2: Laravel sign-in works on a fresh admin: preset routes (`/login`, `/logout`, `/sanctum/csrf-cookie`) go to the API origin even when the API base has a path, `admigo init` keeps the Sanctum preset with the spec's `me` route, and the dev server forwards those routes through `API_PROXY_ROUTES`.
- 543f106: An MCP plan now stays valid for an hour instead of ten minutes, so the owner can review a plan with many resources before it is applied. Apply still rejects a plan whose target files changed after planning.
- f0816e0: A generated admin passes `admigo check ui --strict` on its forms and records again. Key numbers under a record header keep the header's row spacing instead of leaving a 26px band. `form.row-align` measures a phone number by its bordered field, not the 30px input inside it, and `inset.align` lines record sections beside a picture up with the picture, as it already did for the title.

## 1.0.0-beta.1

### Patch Changes

- 28e3999: `admigo upgrade --to <version>` now moves an app installed from local tarballs to that registry version: it replaces the `file:` specs and drops the Admigo overrides and resolutions that pointed at the tarballs, and `admigo doctor` names that command on a local build.

## 1.0.0-beta.0

### Major Changes

- First public beta. The `admigo` command: create an admin app, check its UI, validate, upgrade and diagnose it.
