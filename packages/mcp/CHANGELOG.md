# @admigo/mcp

## 1.0.0-beta.3

## 1.0.0-beta.2

### Patch Changes

- 386fde3: `@admigo/mcp` is listed in the official MCP Registry as `io.github.blaxxi/admigo`. The package declares that name in `mcpName`, and each release publishes the matching registry entry.
- 543f106: An MCP plan now stays valid for an hour instead of ten minutes, so the owner can review a plan with many resources before it is applied. Apply still rejects a plan whose target files changed after planning.

## 1.0.0-beta.1

## 1.0.0-beta.0

### Major Changes

- First public beta. Local MCP server with the build tools an AI agent uses to install and maintain an admin app.
