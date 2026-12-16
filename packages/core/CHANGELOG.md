# @admigo/core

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
