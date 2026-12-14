#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./index.js";

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--cwd")) {
  process.stderr.write("Usage: admigo-mcp [--cwd <project>]\n");
  process.exitCode = 1;
} else {
  try {
    const server = await createServer({ root: args[1] ?? process.cwd() });
    await server.connect(new StdioServerTransport());
  } catch {
    process.stderr.write("Unable to start Admigo MCP. Check the project directory.\n");
    process.exitCode = 1;
  }
}
