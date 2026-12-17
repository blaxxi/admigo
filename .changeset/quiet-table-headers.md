---
"@admigo/ui": patch
"@admigo/cli": patch
---

Column headers show their label alone: the field icon before every label is gone, and an arrow appears only for the active sort (and on hover or keyboard focus where a column sorts). The header stays the button that opens Sort and Hide. `admigo check ui` fails on a header that shows a decorative icon while it is not sorted, as `table.header-icon`.
