---
"@admigo/cli": patch
---

`admigo doctor` reports site icons as off when the interview answered off: the saved answers in `src/admin.config.ts`, which the generated entry imports, are no longer read as a custom favicons provider.
