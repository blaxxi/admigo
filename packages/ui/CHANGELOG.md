# @admigo/ui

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
