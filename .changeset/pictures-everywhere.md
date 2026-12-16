---
"@admigo/core": patch
"@admigo/ui": patch
"@admigo/cli": patch
---

Records show their pictures wherever they have one. A record's big picture follows `imageField`, then its other filled image fields, then the first photo of its own photo list, and moves on to the next one when a picture fails to load; a list of related records with pictures no longer hides it, and the other image fields stay in the record's details. A record that only lists photos wears the first one as its mark. The gallery view is offered only when list rows carry a picture. A `url` field pointing at an image file on the admin's own host shows the picture (other hosts stay links, under the same policy as Markdown images), and an image field holding a stored key shows the key instead of an empty cell. Objects named for an image read their `url`, `src` or `path` as the picture, and banners, posters, screenshots, artwork, backdrops and favicons read as images. `admigo check ui` reports `data.gallery-without-pictures`, `data.picture-as-link` and `data.broken-picture`.
