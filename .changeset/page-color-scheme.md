---
"@admigo/cli": patch
---

The generated `index.html` carries `<meta name="color-scheme">` from the scheme answer, so a dark system no longer flashes a white page before the admin loads; `admigo theme --scheme` keeps it in step and `admigo doctor` reports a page without it.
