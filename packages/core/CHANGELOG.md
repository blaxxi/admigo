# @admigo/core

## 1.0.0-beta.3

### Patch Changes

- 224a4c7: Records show their pictures wherever they have one. A record's big picture follows `imageField`, then its other filled image fields, then the first photo of its own photo list, and moves on to the next one when a picture fails to load; a list of related records with pictures no longer hides it, and the other image fields stay in the record's details. A record that only lists photos wears the first one as its mark. The gallery view is offered only when list rows carry a picture. A `url` field pointing at an image file on the admin's own host or its API host shows the picture (other hosts stay links, under the same policy as Markdown images), and an image field holding a stored key shows the key instead of an empty cell. Objects named for an image read their `url`, `src` or `path` as the picture, and banners, posters, screenshots, artwork, backdrops and favicons read as images. `admigo check ui` reports `data.gallery-without-pictures`, `data.picture-as-link` and `data.broken-picture`. Root-relative pictures (`/storage/a.jpg`) load from the API host, an empty picture column shows the record's next filled picture, and a record no longer wears the picture of a related record it links to. Small marks keep their corners within a few pixels and take initials only from words with letters, showing the icon otherwise, and a record with a `photo` but no `name` keeps a square mark instead of a person's round one. An unknown currency code shows the plain number followed by the code instead of crashing. Generated admins register the mock worker under the app's base path, and `admigo upgrade` adds it to existing ones.

## 1.0.0-beta.2

### Patch Changes

- bb8cd32: A decimal field named for an amount (`price`, `total`, `refunded`, `revenue`, `cost`, `fee` and similar, nested list items included) now reads as money in the admin currency without an override, so a fresh admin shows €159.50 instead of 159.5. An integer `total` stays a count.
- a52393c: Lists lead with the date of the record's own event: a required date named for it (`placed_on`, `issued_at`) ranks above nested dates (`payment.due_on`) and audit stamps (`created_at`), even when a saved view sorts by the creation date, and `admigo init` sorts the "All" view newest first by that date. `isEventDateName` from `@admigo/core/primitives` tells such names apart.
- 52f4234: Image items show their pictures: a list named for images keeps its gallery on the record page when it carries `itemOperations`, the `url` of its items reads as an image, an item face's `image` shows beside its title in embedded item lists, and `admigo check ui` reports a list of images without pictures as `data.media-without-picture`.
- 2bbbd25: Laravel lists offer the operator filters their spec declares: `filter[field][gt]`, `[gte]`, `[lt]` and `[lte]` as ranges and `filter[tags][in]` on a list field as "has any of", sent comma-joined, without hand-written `filterParams`.
- b0ef799: The importer wires the routes under a list field as its item operations: `POST /parents/{id}/notes` becomes `itemOperations.create`, and `DELETE /parents/{id}/notes/{note}` becomes the delete keyed by the item `id` when the items carry no `note` field. Wired operations leave the record actions unless an override places them. A gallery and a list of linked records (`tags`) keep their own upload, attach and remove controls on the record page and board cards when they carry item operations.
- 5937f30: A read (GET) is never marked destructive by its name any more, so an operation such as `orders.refundRules` no longer asks for a confirmation, and `admigo init` no longer writes one into the policy.

## 1.0.0-beta.1

## 1.0.0-beta.0

### Major Changes

- First public beta. Core runtime: config model, OpenAPI, PostgREST and GraphQL adapters, data facade, forms, validation and access rules.
