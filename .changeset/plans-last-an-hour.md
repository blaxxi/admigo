---
"@admigo/mcp": patch
"@admigo/cli": patch
---

An MCP plan now stays valid for an hour instead of ten minutes, so the owner can review a plan with many resources before it is applied. Apply still rejects a plan whose target files changed after planning.
