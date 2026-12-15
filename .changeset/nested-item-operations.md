---
"@admigo/core": patch
"@admigo/ui": patch
---

The importer wires the routes under a list field as its item operations: `POST /parents/{id}/notes` becomes `itemOperations.create`, and `DELETE /parents/{id}/notes/{note}` becomes the delete keyed by the item `id` when the items carry no `note` field. Wired operations leave the record actions unless an override places them. A gallery and a list of linked records (`tags`) keep their own upload, attach and remove controls on the record page and board cards when they carry item operations.
