import { defineCommand, runMain, runCommand } from "citty";
import { versions } from "./version.js";
import { z } from "zod";
import { recipeSchema } from "./sources/recipes/load.js";
import { sourceKinds } from "./interview/state.js";
import { init } from "./commands/init.js";
import { validate } from "./commands/validate.js";
import { doctor } from "./commands/doctor.js";
import { probe } from "./commands/probe.js";
import { installMcp, installSkill, clientSchema } from "./commands/integrations.js";
import { conform } from "./commands/conform.js";
import { theme } from "./commands/theme.js";
import { components } from "./commands/components.js";
import { checkUi, credentialsFromEnv } from "./checks/ui.js";
import { describe } from "./commands/describe.js";
import { upgrade } from "./commands/upgrade.js";
import { NAVIGATION_CHOICES } from "./generation/navigation.js";

const locationArgs = {
  cwd: { type: "string", description: "Project directory" },
  dir: { type: "string", description: "Admin app location" },
} as const;
const readArgs = {
  "allow-read": {
    type: "boolean",
    description: "Explicitly allow read-only API requests",
    default: false,
  },
  "allow-production": {
    type: "boolean",
    description: "Explicitly allow production read-only API requests",
    default: false,
  },
  environment: { type: "string", description: "development, staging or production" },
} as const;
const lookArgs = {
  from: {
    type: "string",
    description:
      "Match the look to a site: a project folder, a CSS file or a public http(s) URL (read-only)",
  },
  preset: { type: "string", description: "Theme preset: harbor, linen, graphite, field or plum" },
  accent: { type: "string", description: "Accent color as oklch(L C H) or hex" },
  shell: { type: "string", description: "Navigation layout: sidebar, rail or top" },
  scheme: {
    type: "string",
    description: "Color scheme: switch (light and dark with a switch), light, dark or system",
  },
  "sign-in": { type: "string", description: "Sign-in screen layout from @admigo/ui/catalog" },
} as const;
const formatArg = {
  format: {
    type: "string",
    description: "Numbers and dates: browser, european, us or iso",
  },
} as const;
const faviconsArg = {
  favicons: {
    type: "string",
    description:
      "Site icons for website values: off (no external requests) or google (sends each domain to Google's favicon service)",
  },
} as const;
const navigationArg = {
  navigation: {
    type: "string",
    description:
      "A display.navigation that breaks the menu rules: rewrite (keep your groups, take out children, monitors and reference data), drop (build the menu from resource roles) or keep",
  },
} as const;
const navigation = z.enum(NAVIGATION_CHOICES).optional();
const environment = z.enum(["development", "staging", "production"]).optional();

const main = defineCommand({
  meta: {
    name: "admigo",
    version: versions.cli,
    description: "Install and maintain an Admigo admin app",
  },
  subCommands: {
    mcp: defineCommand({
      meta: { name: "mcp", description: "Configure an installed Admigo MCP server" },
      subCommands: {
        install: defineCommand({
          meta: { name: "install", description: "Safely update a client MCP config" },
          args: {
            cwd: locationArgs.cwd,
            client: { type: "string" },
            config: { type: "string", description: "Override the client config path" },
            "dry-run": { type: "boolean", default: false },
          },
          run: async ({ args }) => {
            await installMcp({
              cwd: args.cwd,
              client: clientSchema.optional().parse(args.client),
              config: args.config,
              dryRun: args["dry-run"],
            });
          },
        }),
      },
    }),
    skill: defineCommand({
      meta: { name: "skill", description: "Install Admigo integration guidance" },
      subCommands: {
        install: defineCommand({
          meta: { name: "install", description: "Copy the bundled Admigo skills and references" },
          args: {
            ...locationArgs,
            client: {
              type: "string",
              description: "Supported client ID; auto-detected when unambiguous",
            },
            "dry-run": { type: "boolean", default: false },
          },
          run: async ({ args }) => {
            await installSkill({
              cwd: args.cwd,
              dir: args.dir,
              client: args.client ? clientSchema.parse(args.client) : undefined,
              dryRun: args["dry-run"],
            });
          },
        }),
      },
    }),
    init: defineCommand({
      meta: { name: "init", description: "Create an admin app or refresh its generated metadata" },
      args: {
        ...locationArgs,
        ...readArgs,
        target: { type: "positional", description: "Admin app location", required: false },
        source: {
          type: "string",
          description: "openapi, postgrest, graphql, code, probe or manual",
        },
        input: {
          type: "string",
          description: "Schema file, URL, code directory or probe metadata",
        },
        "base-url": { type: "string", description: "Backend API base URL" },
        recipe: { type: "string", description: "Registered recipe name or a local module path" },
        yes: {
          type: "boolean",
          alias: "y",
          description:
            "Accept offline defaults without prompting; with --refresh, apply the changes",
          default: false,
        },
        workspace: {
          type: "string",
          description:
            "In a workspace repo: member (a workspace package, installed alone) or standalone (own lockfile)",
        },
        "register-workspace": {
          type: "boolean",
          description: "Confirm the displayed root workspace manifest change",
          default: false,
        },
        refresh: {
          type: "boolean",
          description: "Regenerate metadata and keep overrides",
          default: false,
        },
        install: {
          type: "boolean",
          description:
            "Install dependencies and run Orval (on by default for a new app; refresh asks)",
        },
        "dry-run": {
          type: "boolean",
          description: "Refresh: print the per-resource summary and write nothing",
          default: false,
        },
        "star-hint": { type: "boolean", description: "Show the one-time star hint", default: true },
        tarballs: {
          type: "string",
          description:
            "Install Admigo from local tarballs: a folder of packed admigo-<name>-<version>.tgz files or comma-separated tarball paths",
        },
        ...lookArgs,
        ...formatArg,
        ...faviconsArg,
        ...navigationArg,
      },
      run: async ({ args }) => {
        await init({
          cwd: args.cwd,
          dir: args.dir ?? args.target,
          source: z.enum(sourceKinds).optional().parse(args.source),
          input: args.input,
          baseUrl: args["base-url"],
          recipe: recipeSchema.optional().parse(args.recipe),
          registerWorkspace: args["register-workspace"],
          workspace: z.enum(["member", "standalone"]).optional().parse(args.workspace),
          yes: args.yes,
          refresh: args.refresh,
          dryRun: args["dry-run"],
          install: args.install,
          starHint: args["star-hint"],
          allowRead: args["allow-read"],
          allowProduction: args["allow-production"],
          environment: environment.parse(args.environment),
          from: args.from,
          tarballs: args.tarballs,
          preset: args.preset,
          accent: args.accent,
          shell: args.shell,
          scheme: args.scheme,
          signIn: args["sign-in"],
          format: args.format,
          favicons: args.favicons,
          navigation: navigation.parse(args.navigation),
        });
      },
    }),
    theme: defineCommand({
      meta: {
        name: "theme",
        description: "Pick the look again; rewrites only the managed block of src/app/theme.css",
      },
      args: {
        ...locationArgs,
        ...lookArgs,
        ...faviconsArg,
        "nav-active": {
          type: "string",
          description: "Current navigation item: neutral (gray fill) or accent (accent-tinted)",
        },
        "allow-read": {
          type: "boolean",
          description: "Allow reading a --from URL on a private network",
          default: false,
        },
        yes: {
          type: "boolean",
          alias: "y",
          description: "Keep current choices without prompting",
          default: false,
        },
      },
      run: async ({ args }) => {
        await theme({
          cwd: args.cwd,
          dir: args.dir,
          from: args.from,
          allowRead: args["allow-read"],
          preset: args.preset,
          accent: args.accent,
          navActive: args["nav-active"],
          shell: args.shell,
          scheme: args.scheme,
          favicons: args.favicons,
          yes: args.yes,
        });
      },
    }),
    components: defineCommand({
      meta: {
        name: "components",
        description: "List the layout building blocks exported by @admigo/ui with usage",
      },
      args: {
        json: { type: "boolean", description: "Print JSON for agents", default: false },
      },
      run: ({ args }) => {
        components({ json: args.json });
      },
    }),
    check: defineCommand({
      meta: { name: "check", description: "Check a running admin against the design rules" },
      subCommands: {
        ui: defineCommand({
          meta: {
            name: "ui",
            description: "Run the layout, scale and accessibility checks against a running admin",
          },
          args: {
            ...locationArgs,
            url: {
              type: "positional",
              required: false,
              description: "Running admin URL; defaults to the admin URL in src/admin.config.ts",
            },
            routes: {
              type: "string",
              description: "Comma-separated paths to check; found from the navigation by default",
            },
            rules: { type: "string", description: "Comma-separated rule ids to run" },
            viewports: {
              type: "string",
              description: "Comma-separated WIDTHxHEIGHT sizes (default 1440x900,1280x800,390x844)",
            },
            schemes: { type: "string", description: "light, dark or light,dark (default)" },
            "storage-state": {
              type: "string",
              description: "Playwright storage state file with a signed-in session",
            },
            out: {
              type: "string",
              description: "Write report.md, report.json and screenshots here",
            },
            "sign-in": {
              type: "boolean",
              description:
                "Sign in through the admin's form first, using ADMIGO_CHECK_USERNAME and ADMIGO_CHECK_PASSWORD or ADMIGO_CHECK_API_KEY",
              default: false,
            },
            skip: { type: "string", description: "Comma-separated rule ids to leave out" },
            allowlist: {
              type: "string",
              description: "JSON file of project exceptions (rule, selector or message, reason)",
            },
            concurrency: { type: "string", description: "Views checked in parallel" },
            strict: {
              type: "boolean",
              description: "Fail on warnings too, not only on errors",
              default: false,
            },
          },
          run: async ({ args }) => {
            const list = (text: string | undefined) =>
              text
                ?.split(",")
                .map((part) => part.trim())
                .filter(Boolean);
            const result = await checkUi({
              cwd: args.cwd,
              dir: args.dir,
              url: args.url,
              routes: list(args.routes),
              only: list(args.rules),
              viewports: args.viewports,
              schemes: args.schemes,
              storageState: args["storage-state"],
              out: args.out,
              skip: list(args.skip),
              allowlist: args.allowlist,
              strict: args.strict,
              ...(args.concurrency && {
                concurrency: z.coerce.number().int().min(1).parse(args.concurrency),
              }),
              ...(args["sign-in"] && { signIn: credentialsFromEnv() ?? {} }),
            });
            if (result.failed) process.exitCode = 1;
          },
        }),
      },
    }),
    describe: defineCommand({
      meta: {
        name: "describe",
        description:
          "List resources, or show one resource's fields, relations and operation params",
      },
      args: {
        ...locationArgs,
        resource: { type: "positional", required: false, description: "Resource name" },
        json: { type: "boolean", description: "Print JSON for agents", default: false },
      },
      run: async ({ args }) => {
        await describe({ cwd: args.cwd, dir: args.dir, resource: args.resource, json: args.json });
      },
    }),
    upgrade: defineCommand({
      meta: {
        name: "upgrade",
        description:
          "Move every @admigo package in the app and the repository together, migrate config and print migration notes",
      },
      args: {
        ...locationArgs,
        to: { type: "string", description: "Target version; the newest release by default" },
        from: {
          type: "string",
          description:
            "Install local tarballs: a folder of packed admigo-<name>-<version>.tgz files or comma-separated tarball paths",
        },
        yes: { type: "boolean", alias: "y", description: "Apply without asking", default: false },
        "dry-run": { type: "boolean", description: "Show the changes only", default: false },
        ...navigationArg,
      },
      run: async ({ args }) => {
        await upgrade({
          cwd: args.cwd,
          dir: args.dir,
          to: args.to,
          from: args.from,
          yes: args.yes,
          dryRun: args["dry-run"],
          navigation: navigation.parse(args.navigation),
        });
      },
    }),
    validate: defineCommand({
      meta: {
        name: "validate",
        description: "Validate core config and run installed FSD/Steiger checks",
      },
      args: locationArgs,
      run: async ({ args }) => {
        await validate(args);
      },
    }),
    doctor: defineCommand({
      meta: {
        name: "doctor",
        description: "Diagnose config, environment, mapping and optional connectivity",
      },
      args: {
        ...locationArgs,
        ...readArgs,
        offline: {
          type: "boolean",
          description: "Skip the check for a newer Admigo release",
          default: false,
        },
      },
      run: async ({ args }) => {
        const result = await doctor({
          ...args,
          checkUpdates: !args.offline,
          allowRead: args["allow-read"],
          allowProduction: args["allow-production"],
          environment: environment.parse(args.environment),
        });
        if (result.problems.length > 0) process.exitCode = 1;
      },
    }),
    probe: defineCommand({
      meta: {
        name: "probe",
        description: "Infer read-only resource metadata from one consenting GET",
      },
      args: {
        ...readArgs,
        url: { type: "positional", required: true },
        yes: {
          type: "boolean",
          default: false,
          description: "Never prompt; requires --allow-read for consent",
        },
        output: { type: "string", description: "Write metadata to a new JSON file" },
      },
      run: async ({ args }) => {
        await probe(args.url, {
          yes: args.yes,
          output: args.output,
          allowRead: args["allow-read"],
          allowProduction: args["allow-production"],
          environment: environment.parse(args.environment),
        });
      },
    }),
    conform: defineCommand({
      meta: {
        name: "conform",
        description: "Run the core adapter contract kit against a live API, read-only",
      },
      args: {
        ...locationArgs,
        ...readArgs,
        url: { type: "positional", required: true },
        fixture: { type: "string", description: "TS module exporting known contract fixtures" },
      },
      run: async ({ args }) => {
        await conform(args.url, {
          cwd: args.cwd,
          dir: args.dir,
          fixture: args.fixture,
          allowProduction: args["allow-production"],
          environment: environment.parse(args.environment),
        });
      },
    }),
  },
});

export async function run(args: string[] = process.argv.slice(2)): Promise<void> {
  try {
    if (args.some((arg) => ["--help", "-h", "--version"].includes(arg)))
      await runMain(main, { rawArgs: args });
    else await runCommand(main, { rawArgs: args.filter((arg) => arg !== "--debug") });
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? `Invalid option: ${error.issues.map((issue) => issue.message).join("; ")}. Check --source, --recipe and --environment.`
        : error instanceof Error
          ? error.message
          : String(error);
    console.error(message);
    if (args.includes("--debug") && error instanceof Error)
      console.error(error.cause ?? error.stack);
    process.exitCode = 1;
  }
}
