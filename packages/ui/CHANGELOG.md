# @admigo/ui

## 1.0.0-beta.3

### Patch Changes

- 03125ad: File and image fields draw a file picker instead of the browser's own control: a drop zone that takes a dropped or chosen file, then shows its name, size and a thumbnail for a picture, with Replace and Remove. `admigo check ui` reports a browser file control left on a form as `form.native-file`.
- b65a419: A board column that fails on a filter, sort or search the backend rejects says why and offers Reset view instead of a Try again that can never work. A list link that carries a search for a resource without search ignores it and says so, instead of failing the whole list. Filter tiles in the metrics band are named by their label and count, with the hint as their description, so a screen reader no longer announces just "22". Rows of read-only tables that open a record are reachable with Tab and open with Enter. `admigo check ui` reports a control whose accessible name is only a number as `name.bare-number`.
- dd8c0e9: Deltas show one decimal under 10% and whole numbers from 10% on ("+3.4%", "+12%", "−100%"). Summary tiles step aside when their list fails, leaving one error and one Retry. Every empty table cell is blank with a spoken label. Lists of three or more pages get first and last page buttons. Small charts label at least three gridlines. Text fields in a page form share one width. Checkboxes grow to a 20px box with a 40px target under a coarse pointer.
- dd8c0e9: A record that left its lifecycle path (refunded, cancelled, failed) no longer shows an empty, dimmed stepper: the steps it reached stay done and the bar ends with its real status, in the destructive tone for a failure or cancellation and a neutral one otherwise. Without a status history the reached steps come from dated fields or the declared moves that lead to the status.
- 224a4c7: Records show their pictures wherever they have one. A record's big picture follows `imageField`, then its other filled image fields, then the first photo of its own photo list, and moves on to the next one when a picture fails to load; a list of related records with pictures no longer hides it, and the other image fields stay in the record's details. A record that only lists photos wears the first one as its mark. The gallery view is offered only when list rows carry a picture. A `url` field pointing at an image file on the admin's own host or its API host shows the picture (other hosts stay links, under the same policy as Markdown images), and an image field holding a stored key shows the key instead of an empty cell. Objects named for an image read their `url`, `src` or `path` as the picture, and banners, posters, screenshots, artwork, backdrops and favicons read as images. `admigo check ui` reports `data.gallery-without-pictures`, `data.picture-as-link` and `data.broken-picture`. Root-relative pictures (`/storage/a.jpg`) load from the API host, an empty picture column shows the record's next filled picture, and a record no longer wears the picture of a related record it links to. Small marks keep their corners within a few pixels and take initials only from words with letters, showing the icon otherwise, and a record with a `photo` but no `name` keeps a square mark instead of a person's round one. An unknown currency code shows the plain number followed by the code instead of crashing. Generated admins register the mock worker under the app's base path, and `admigo upgrade` adds it to existing ones.
- 34535b8: Column headers show their label alone: the field icon before every label is gone, and an arrow appears only for the active sort (and on hover or keyboard focus where a column sorts). The header stays the button that opens Sort and Hide. `admigo check ui` fails on a header that shows a decorative icon while it is not sorted, as `table.header-icon`.
- 03125ad: Phones no longer zoom the page when a field takes focus: under a coarse pointer inputs, text areas and selects use 16px text, and toggles, locale chips, the period control and tile legends grow to the 40px touch height with the other controls. `admigo check ui` runs its phone pass as a touch screen, accepts 28–44px controls there, and reports a typed field under 16px as `form.touch-text`.
- 4e30ffb: Text no longer goes below 12px: sidebar section labels, count badges, chart axes and value labels, the workspace initial, command menu group headings, tile captions, locale chips, map labels and the version badge moved from 11px to 12px. 11px (`text-2xs`) now belongs to keyboard hints and to the initials of 16px and 20px avatars, which are sized to their disc. `admigo check ui` fails on any other text under 12px as `scale.small-text`.
- Updated dependencies [224a4c7]
  - @admigo/core@1.0.0-beta.3

## 1.0.0-beta.2

### Patch Changes

- a52393c: Lists lead with the date of the record's own event: a required date named for it (`placed_on`, `issued_at`) ranks above nested dates (`payment.due_on`) and audit stamps (`created_at`), even when a saved view sorts by the creation date, and `admigo init` sorts the "All" view newest first by that date. `isEventDateName` from `@admigo/core/primitives` tells such names apart.
- 52f4234: Image items show their pictures: a list named for images keeps its gallery on the record page when it carries `itemOperations`, the `url` of its items reads as an image, an item face's `image` shows beside its title in embedded item lists, and `admigo check ui` reports a list of images without pictures as `data.media-without-picture`.
- 29460f2: Laravel sign-in works on a fresh admin: preset routes (`/login`, `/logout`, `/sanctum/csrf-cookie`) go to the API origin even when the API base has a path, `admigo init` keeps the Sanctum preset with the spec's `me` route, and the dev server forwards those routes through `API_PROXY_ROUTES`.
- b0ef799: The importer wires the routes under a list field as its item operations: `POST /parents/{id}/notes` becomes `itemOperations.create`, and `DELETE /parents/{id}/notes/{note}` becomes the delete keyed by the item `id` when the items carry no `note` field. Wired operations leave the record actions unless an override places them. A gallery and a list of linked records (`tags`) keep their own upload, attach and remove controls on the record page and board cards when they carry item operations.
- f0816e0: A generated admin passes `admigo check ui --strict` on its forms and records again. Key numbers under a record header keep the header's row spacing instead of leaving a 26px band. `form.row-align` measures a phone number by its bordered field, not the 30px input inside it, and `inset.align` lines record sections beside a picture up with the picture, as it already did for the title.
- 023e9da: A list leaves out a column whose text the title already shows on its rows, such as `name` beside `titleField: "display_name"` or a code the title formats, so the products list no longer repeats the product name in two columns.
- Updated dependencies [bb8cd32]
- Updated dependencies [a52393c]
- Updated dependencies [52f4234]
- Updated dependencies [2bbbd25]
- Updated dependencies [b0ef799]
- Updated dependencies [5937f30]
  - @admigo/core@1.0.0-beta.2

## 1.0.0-beta.1

### Patch Changes

- @admigo/core@1.0.0-beta.1

## 1.0.0-beta.0

### Major Changes

- First public beta. React interface: lists, filters, saved views, forms, detail pages, dashboards, charts, bulk actions and themes built on shadcn/ui.
