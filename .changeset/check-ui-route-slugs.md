---
"@admigo/ui": patch
"@admigo/cli": patch
---

`admigo check ui` matches menu entries to resources by their route slug, so a `monthly_usage` resource reached at `/monthly-usage` is no longer reported as unreachable, and it reports a list without pictures only when the section's own title names images, not when a row of cards mentions screenshots in its items.
