---
"@admigo/cli": patch
---

`admigo upgrade --to <version>` now moves an app installed from local tarballs to that registry version: it replaces the `file:` specs and drops the Admigo overrides and resolutions that pointed at the tarballs, and `admigo doctor` names that command on a local build.
