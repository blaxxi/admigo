import { resolve } from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import {
  appDirectory,
  assertRead,
  InstallerError,
  savedReadPermission,
} from "@admigo/cli/operations";
import * as schemas from "./schemas.js";
import { safeError } from "./errors.js";
import { localPath } from "./paths.js";
import { Plans } from "./plans.js";

interface Annotations {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
  readonly idempotentHint: boolean;
  readonly openWorldHint: boolean;
}

export const LOCAL_READ: Annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

type Permission = Awaited<ReturnType<typeof savedReadPermission>>;

export interface Session {
  readonly root: string;
  readonly plans: Plans;
  tool<I extends z.ZodRawShape, O extends z.ZodRawShape>(
    name: string,
    description: string,
    annotations: Annotations,
    input: z.ZodObject<I>,
    output: z.ZodObject<O>,
    handler: (args: z.output<z.ZodObject<I>>) => Promise<z.input<z.ZodObject<O>>>,
  ): void;
  app(dir?: string): Promise<string>;
  readConsent(
    url: string,
    input: Omit<z.output<typeof schemas.permission>, "url">,
    dir?: string,
  ): Promise<Permission>;
  siteSource(from: string): Promise<{ from: string; allowRead: boolean }>;
}

export function createSession(server: McpServer, root: string): Session {
  const elicitsForms = () => {
    const capability = server.server.getClientCapabilities()?.elicitation;
    return Boolean(capability && (capability.form || !capability.url));
  };

  async function app(dir?: string) {
    const path = await localPath(
      root,
      await appDirectory(root, dir && (await localPath(root, dir))),
    );
    for (const file of ["admin.config.ts", "admin.generated.ts", "admin.policy.ts"])
      await localPath(root, resolve(path, "src", file));
    return path;
  }

  async function savedPermission(input: Permission, dir?: string): Promise<Permission> {
    try {
      return await savedReadPermission(await app(dir), input);
    } catch (error) {
      if (!(error instanceof InstallerError) || error.code !== "config_not_found") throw error;
      return input;
    }
  }

  function needsProduction(url: string, permission: Permission): boolean {
    try {
      assertRead(url, { ...permission, allowRead: true, allowProduction: false });
      return false;
    } catch (error) {
      if (!(error instanceof InstallerError) || error.code !== "production_consent_required")
        throw error;
      return true;
    }
  }

  return {
    root,
    plans: new Plans(),
    tool(name, description, annotations, input, output, handler) {
      const envelope = z.object({
        ok: z.boolean(),
        result: output.optional(),
        error: schemas.error.optional(),
      });
      server.registerTool(
        name,
        { description, inputSchema: input, outputSchema: envelope, annotations },
        async (args) => {
          try {
            const structuredContent = envelope.parse({ ok: true, result: await handler(args) });
            return {
              structuredContent,
              content: [{ type: "text", text: JSON.stringify(structuredContent) }],
            };
          } catch (error) {
            const structuredContent = {
              ok: false,
              error: safeError(error),
              ...(error instanceof InstallerError &&
                error.diagnostics && { result: { messages: error.diagnostics } }),
            };
            return {
              isError: true,
              structuredContent,
              content: [{ type: "text", text: JSON.stringify(structuredContent) }],
            };
          }
        },
      );
    },
    app,
    async readConsent(url, input, dir) {
      const permission = await savedPermission({ ...input }, dir);
      const production = needsProduction(url, permission);
      if (elicitsForms()) {
        const result = await server.server.elicitInput({
          mode: "form",
          message: `Allow read-only requests to ${new URL(url).origin}?${production ? " This is production or an unclassified remote backend; separate production permission is required." : ""}`,
          requestedSchema: {
            type: "object",
            properties: {
              allowRead: {
                type: "boolean",
                title: "Allow read-only backend requests",
                default: false,
              },
              ...(production && {
                allowProduction: {
                  type: "boolean" as const,
                  title: "Explicitly allow production requests",
                  default: false,
                },
              }),
            },
            required: production ? ["allowRead", "allowProduction"] : ["allowRead"],
          },
        });
        permission.allowRead = result.action === "accept" && result.content?.allowRead === true;
        permission.allowProduction =
          result.action === "accept" && result.content?.allowProduction === true;
      }
      assertRead(url, permission);
      return permission;
    },
    async siteSource(from) {
      if (!/^[a-z][a-z0-9+.-]+:/i.test(from))
        return { from: await localPath(root, resolve(root, from)), allowRead: false };
      if (!elicitsForms()) return { from, allowRead: false };
      const result = await server.server.elicitInput({
        mode: "form",
        message: `Read the public pages of ${new URL(from).origin} to match the admin's look? Private network addresses need this consent.`,
        requestedSchema: {
          type: "object",
          properties: {
            allowRead: { type: "boolean", title: "Allow read-only page requests", default: false },
          },
          required: ["allowRead"],
        },
      });
      return { from, allowRead: result.action === "accept" && result.content?.allowRead === true };
    },
  };
}
