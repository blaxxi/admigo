---
"@admigo/ui": patch
"@admigo/cli": patch
---

Laravel sign-in works on a fresh admin: preset routes (`/login`, `/logout`, `/sanctum/csrf-cookie`) go to the API origin even when the API base has a path, `admigo init` keeps the Sanctum preset with the spec's `me` route, and the dev server forwards those routes through `API_PROXY_ROUTES`.
