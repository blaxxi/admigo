---
"@admigo/cli": patch
---

`admigo check ui --out` now writes the same counts to `report.md` as the command prints: errors (blocking rules), warnings, allowed findings and routes that failed to load. Before, the report called routes that failed to load "errors", so a run could print "50 errors" while its report said "0 errors".
