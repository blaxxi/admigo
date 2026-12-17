---
"@admigo/ui": patch
"@admigo/cli": patch
---

A board column that fails on a filter, sort or search the backend rejects says why and offers Reset view instead of a Try again that can never work. A list link that carries a search for a resource without search ignores it and says so, instead of failing the whole list. Filter tiles in the metrics band are named by their label and count, with the hint as their description, so a screen reader no longer announces just "22". Rows of read-only tables that open a record are reachable with Tab and open with Enter. `admigo check ui` reports a control whose accessible name is only a number as `name.bare-number`.
