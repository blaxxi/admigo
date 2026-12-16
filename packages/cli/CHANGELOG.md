# @admigo/cli

## 1.0.0-beta.2

### Patch Changes

- 85178cd: `admigo check ui --out` now writes the same counts to `report.md` as the command prints: errors (blocking rules), warnings, allowed findings and routes that failed to load. Before, the report called routes that failed to load "errors", so a run could print "50 errors" while its report said "0 errors".
- fa38953: `admigo doctor` reports site icons as off when the interview answered off: the saved answers in `src/admin.config.ts`, which the generated entry imports, are no longer read as a custom favicons provider.
- a52393c: Lists lead with the date of the record's own event: a required date named for it (`placed_on`, `issued_at`) ranks above nested dates (`payment.due_on`) and audit stamps (`created_at`), even when a saved view sorts by the creation date, and `admigo init` sorts the "All" view newest first by that date. `isEventDateName` from `@admigo/core/primitives` tells such names apart.
- 29460f2: Laravel sign-in works on a fresh admin: preset routes (`/login`, `/logout`, `/sanctum/csrf-cookie`) go to the API origin even when the API base has a path, `admigo init` keeps the Sanctum preset with the spec's `me` route, and the dev server forwards those routes through `API_PROXY_ROUTES`.
- 543f106: An MCP plan now stays valid for an hour instead of ten minutes, so the owner can review a plan with many resources before it is applied. Apply still rejects a plan whose target files changed after planning.
- f0816e0: A generated admin passes `admigo check ui --strict` on its forms and records again. Key numbers under a record header keep the header's row spacing instead of leaving a 26px band. `form.row-align` measures a phone number by its bordered field, not the 30px input inside it, and `inset.align` lines record sections beside a picture up with the picture, as it already did for the title.

## 1.0.0-beta.1

### Patch Changes

- 28e3999: `admigo upgrade --to <version>` now moves an app installed from local tarballs to that registry version: it replaces the `file:` specs and drops the Admigo overrides and resolutions that pointed at the tarballs, and `admigo doctor` names that command on a local build.

## 1.0.0-beta.0

### Major Changes

- First public beta. The `admigo` command: create an admin app, check its UI, validate, upgrade and diagnose it.
