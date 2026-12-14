import { realpath } from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/server";
import pkg from "../package.json" with { type: "json" };
import { createSession } from "./session.js";
import { discoveryTools } from "./tools/discovery.js";
import { planningTools } from "./tools/planning.js";
import { diagnosticTools } from "./tools/diagnostics.js";

export async function createServer(options: { root: string }): Promise<McpServer> {
  const server = new McpServer(
    { name: "admigo", version: pkg.version },
    {
      instructions:
        "Use detect_project → list_sources → plan → show changes → apply. Use plan with refresh: true for existing apps.\nBackend reads require user consent; production requires separate permission. Plans never install dependencies.",
    },
  );
  const session = createSession(server, await realpath(options.root));
  discoveryTools(session);
  planningTools(session);
  diagnosticTools(session);
  return server;
}
