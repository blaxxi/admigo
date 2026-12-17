import { InstallerError } from "../errors.js";
import { apiUrl, isOriginPath } from "../sources/network.js";
import { answerIssues, installationSchema } from "./state.js";
import type { Installation } from "./state.js";
import * as clack from "@clack/prompts";

export interface Prompter {
  text(message: string, value: string): Promise<string>;
  select(
    message: string,
    options: { value: string; label: string }[],
    initialValue?: string,
  ): Promise<string>;
  confirm(message: string): Promise<boolean>;
  note(message: string): void;
}

function answer<T>(value: T | symbol): T {
  if (clack.isCancel(value)) throw new Error("Canceled; no further changes were made");
  return value as T;
}

export const prompts: Prompter = {
  text: async (message, value) =>
    answer<string>(await clack.text({ message, placeholder: value, defaultValue: value })),
  select: async (message, options, initialValue) =>
    answer<string>(await clack.select({ message, options, initialValue })),
  confirm: async (message) =>
    answer<boolean>(await clack.confirm({ message, initialValue: false })),
  note: (message) => clack.note(message),
};

function parseAnswers(value: unknown): Installation {
  const result = installationSchema.safeParse(value);
  if (!result.success)
    throw new InstallerError(
      "invalid_answers",
      `Invalid installation answers: ${answerIssues(result.error)}. Use the allowed values shown.`,
    );
  return result.data;
}

function list(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

async function baseUrl(prompt: Prompter, value: string): Promise<string> {
  const answer = (await prompt.text("API base URL", value)).trim();
  return isOriginPath(answer) ||
    (URL.canParse(answer) && /^https?:$/.test(new URL(answer).protocol))
    ? answer
    : baseUrl(prompt, value);
}

async function editDefaults(proposal: Installation, prompt: Prompter): Promise<Installation> {
  const text = async (message: string, value: string) =>
    (await prompt.text(message, value)).trim() || value;
  const directory = await text("Admin location (relative to the project root)", proposal.directory);
  const source = { ...proposal.source, baseUrl: await baseUrl(prompt, proposal.source.baseUrl) };
  const current = proposal.defaults;
  const resources = current.resources.length
    ? list(await text("Resources to include (comma separated)", current.resources.join(", ")))
    : current.resources;
  const url = await text("Admin URL in development", current.url);
  const languages = list(await text("Languages (comma separated)", current.languages.join(", ")));
  const currency = await text("Currency", current.currency);
  const timezone = await text("Timezone", current.timezone);
  const deploy = await text("Deployment", current.deploy);
  const dataSize = await text("Data size and paging", current.dataSize);
  return {
    ...proposal,
    directory: directory.replaceAll("\\", "/"),
    source,
    defaults: { ...current, resources, url, languages, currency, timezone, deploy, dataSize },
  };
}

export async function interview(
  proposal: Installation,
  options: { yes?: boolean; saved?: boolean; prompt?: Prompter } = {},
): Promise<Installation> {
  if (options.saved || options.yes) return parseAnswers(proposal);
  if (!options.prompt && !process.stdin.isTTY)
    throw new Error("Interactive input is unavailable; pass --yes to accept offline defaults.");
  const prompt = options.prompt ?? prompts;
  const audience = await prompt.text("Who uses this admin, and for what?", proposal.audience);
  const auth = await prompt.select(
    "How should the admin reuse existing sign-in and access?",
    [
      { value: "cookie", label: "Existing cookie session" },
      { value: "bearer", label: "Bearer JWT from the existing sign-in flow" },
      { value: "oidc", label: "Existing OIDC provider" },
      { value: "basic", label: "HTTP Basic" },
      { value: "api-key", label: "API key" },
      { value: "gateway", label: "Gateway in front of the host (identity-aware proxy)" },
      { value: "custom", label: "Custom auth integration" },
    ],
    proposal.auth,
  );
  const tenancy = await prompt.text("Which tenant and access boundaries apply?", proposal.tenancy);
  const sensitive = await prompt.text(
    "Sensitive fields to hide (comma separated; resource.field also works)",
    proposal.sensitiveFields.join(", "),
  );
  const dangerousActions = await prompt.select(
    "How should dangerous actions and deletion behave?",
    [
      { value: "disabled", label: "Disable deletion and destructive actions until reviewed" },
      { value: "confirm", label: "Require confirmation for destructive actions" },
      {
        value: "soft-delete",
        label: "Use backend soft deletion; keep delete disabled until mapped",
      },
    ],
    proposal.dangerousActions,
  );
  const environment = await prompt.select(
    "Environment and permission for read-only API requests",
    [
      { value: "development", label: "Development — offline generation" },
      { value: "staging", label: "Staging — offline generation" },
      { value: "production", label: "Production — offline generation" },
      { value: "development:read", label: "Development — yes, allow read-only requests" },
      { value: "staging:read", label: "Staging — yes, allow read-only requests" },
      { value: "production:read", label: "Production — yes, explicitly allow read-only requests" },
    ],
    `${proposal.environment}${proposal.liveRead ? ":read" : ""}`,
  );
  prompt.note(
    JSON.stringify(
      { location: proposal.directory, source: proposal.source, ...proposal.defaults },
      null,
      2,
    ),
  );
  const edited = (await prompt.confirm(
    "Use these defaults? They remain editable in admin.config.ts.",
  ))
    ? proposal
    : await editDefaults(proposal, prompt);
  return parseAnswers({
    ...edited,
    audience,
    auth,
    tenancy,
    sensitiveFields: list(sensitive),
    dangerousActions,
    environment: environment.split(":")[0],
    liveRead: environment.endsWith(":read"),
    nonProductionOrigin:
      environment.split(":")[0] === "production"
        ? undefined
        : apiUrl(edited.source.baseUrl, edited.defaults.url).origin,
  });
}
