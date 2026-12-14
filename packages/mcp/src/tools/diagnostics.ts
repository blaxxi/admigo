import { z } from "zod";
import {
  checkUi,
  conform,
  credentialsFromEnv,
  doctor,
  probe,
  runManager,
  validate,
} from "@admigo/cli/operations";
import * as schemas from "../schemas.js";
import { localPath } from "../paths.js";
import type { Session } from "../session.js";

const quiet = { log: () => {} };

export function diagnosticTools({ root, tool, app, readConsent }: Session): void {
  tool(
    "probe",
    "Probe the user's backend with one read-only GET after explicit consent. Production requires separate permission. Returns shape only, never sample values.",
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    schemas.permission,
    z.object({ generated: z.json() }),
    async ({ url, ...input }) => {
      const permission = await readConsent(url, input);
      return {
        generated: z.json().parse(await probe(url, { ...permission, cwd: root, yes: true }, quiet)),
      };
    },
  );
  tool(
    "validate",
    "Validate local config and installed Steiger checks. No packages are downloaded.",
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    schemas.location.extend({ skipSteiger: z.boolean().default(false) }),
    schemas.report,
    async ({ dir, skipSteiger }) => {
      const messages: string[] = [];
      await validate(
        { cwd: root, dir: await app(dir), skipSteiger },
        {
          log: (text) => messages.push(text),
          execute: (manager, cwd, command, args) =>
            runManager(manager, cwd, command, args, { capture: true }),
        },
      );
      return { messages };
    },
  );
  tool(
    "doctor",
    "Diagnose local configuration without contacting any backend.",
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    schemas.location,
    schemas.report,
    async ({ dir }) => ({
      messages: (await doctor({ cwd: root, dir: await app(dir), allowRead: false }, quiet)).lines,
    }),
  );
  tool(
    "check_ui",
    "Open the admin running on this machine in a headless browser and run the layout, scale, accessibility, data and menu checks. Returns each violation with its rule id and the config key that fixes it, and whether errors failed the check: clicks that land on a missing page, API requests answering 4xx or 5xx, raw labels, wrong identity marks, statistics or threads shown as tables, repeated columns and an oversized menu all fail. Run it signed in after every section you add. Loopback addresses only; needs Playwright with Chromium in the admin app. For signed-in pages pass a Playwright storageState file, or signIn: true to use ADMIGO_CHECK_USERNAME/ADMIGO_CHECK_PASSWORD or ADMIGO_CHECK_API_KEY from the server environment; never pass credentials as arguments.",
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    schemas.location.extend({
      url: z.string().optional(),
      routes: z.array(z.string()).optional(),
      rules: z.array(z.string()).optional(),
      skip: z.array(z.string()).optional(),
      viewports: z.string().optional(),
      schemes: z.string().optional(),
      storageState: z.string().optional(),
      signIn: z.boolean().default(false),
      strict: z.boolean().default(false),
    }),
    schemas.report.extend({ violations: z.number(), errors: z.number(), failed: z.boolean() }),
    async ({ dir, url, routes, rules, skip, viewports, schemes, storageState, signIn, strict }) => {
      const location = url === undefined || dir !== undefined ? await app(dir) : root;
      const result = await checkUi(
        {
          cwd: root,
          dir: location,
          url,
          routes,
          only: rules,
          skip,
          viewports,
          schemes,
          strict,
          localOnly: true,
          ...(storageState !== undefined && { storageState: await localPath(root, storageState) }),
          ...(signIn && { signIn: credentialsFromEnv() ?? {} }),
        },
        quiet,
      );
      return {
        messages: [...result.lines],
        violations: result.violations,
        errors: result.errors,
        failed: result.failed,
      };
    },
  );
  tool(
    "conform",
    "Run read-only contract probes against the user's backend: every list row must open through its item route, then the fixture contracts run. Requires per-call consent and separate production permission. Executes the trusted local TypeScript fixture module, which can have side effects.",
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    schemas.permission.extend({ dir: z.string().optional(), fixture: z.string() }),
    schemas.report,
    async ({ url, dir, fixture, ...input }) => {
      const permission = await readConsent(url, input, dir);
      const messages: string[] = [];
      await conform(
        url,
        { ...permission, cwd: root, dir: await app(dir), fixture: await localPath(root, fixture) },
        { log: (text) => messages.push(text) },
      );
      return { messages };
    },
  );
}
