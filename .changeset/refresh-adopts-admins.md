---
"@admigo/cli": patch
---

`admigo init --refresh --source <kind> --input <schema>` adopts an admin that has no saved installation answers: it writes the answers, `src/admin.policy.ts` and per-resource provenance, keeps the existing overrides and adapter options, and suggests exactly this command when provenance or answers are missing. A recipe can return PostgREST or GraphQL introspection hints through `resourceHints(document)` without `patterns` or `extract`. Refresh keeps the `.editorconfig` indentation, writes the answers and adapter options as compact literals, leaves an unchanged config untouched whatever the key order, adds no Orval setup to an admin without it and snapshots a GraphQL schema as `schema.graphql`. `admigo doctor` accepts a PostgREST or GraphQL API at a path behind the dev proxy, such as `/rest`, and its spelling check skips adapter wiring and the saved answers.
