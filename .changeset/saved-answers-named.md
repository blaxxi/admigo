---
"@admigo/cli": patch
---

`admigo doctor` no longer stops at the first problem with the saved installation answers. It names each invalid field with the values it expects (for example `installation.defaults.look`), says how to fix it, and still runs the theme, customization and config checks. An admin without an `installation` export gets a fix to add one. `admigo check ui <url>` checks the menu structure without the saved answers and names the admin config relative to the current folder instead of printing its absolute path. A generated file that lacks provenance or Admigo metadata now names the file and the regenerate command instead of a bare error.
