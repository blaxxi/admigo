---
"@admigo/core": patch
---

A decimal field named for an amount (`price`, `total`, `refunded`, `revenue`, `cost`, `fee` and similar, nested list items included) now reads as money in the admin currency without an override, so a fresh admin shows €159.50 instead of 159.5. An integer `total` stays a count.
