import { z } from "zod";

export const formatSchema = z.union([
  z.literal("browser"),
  z.strictObject({
    locale: z.string().optional(),
    date: z.string().optional(),
    dateTime: z.string().optional(),
    hour12: z.boolean().optional(),
    currency: z.string().optional(),
    currencyDisplay: z.enum(["symbol", "narrowSymbol", "code", "name"]).optional(),
    numberGrouping: z.boolean().optional(),
  }),
]);
export const faviconChoices = ["off", "google"] as const;
export const sourceKinds = ["openapi", "postgrest", "graphql", "code", "probe", "manual"] as const;
export const installationSchema = z.object({
  version: z.literal(1),
  source: z.object({
    kind: z.enum(sourceKinds),
    input: z.string().optional(),
    baseUrl: z.string(),
    recipe: z.string().optional(),
    collection: z.enum(["array", "data"]).optional(),
  }),
  directory: z.string(),
  workspace: z.enum(["member", "standalone"]).optional(),
  audience: z.string(),
  auth: z.enum(["cookie", "bearer", "oidc", "basic", "api-key", "gateway", "custom"]),
  tenancy: z.string(),
  sensitiveFields: z.array(z.string()),
  dangerousActions: z.enum(["disabled", "confirm", "soft-delete"]),
  environment: z.enum(["development", "staging", "production"]),
  liveRead: z.boolean(),
  nonProductionOrigin: z.string().optional(),
  defaults: z.object({
    url: z.string(),
    deploy: z.string(),
    languages: z.array(z.string()),
    currency: z.string(),
    timezone: z.string(),
    look: z.enum(["switch", "system", "light", "dark"]),
    format: formatSchema.optional(),
    favicons: z.enum(faviconChoices).optional(),
    resources: z.array(z.string()),
    dataSize: z.string(),
  }),
  starHintShown: z.boolean(),
});
export type Installation = z.infer<typeof installationSchema>;

export function answerIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${["installation", ...issue.path.map(String)].join(".")}: ${issue.message}`)
    .join("; ");
}
export type SourceKind = (typeof sourceKinds)[number];
export type FaviconChoice = (typeof faviconChoices)[number];

export function defaults(directory: string, baseUrl: string): Installation {
  return {
    version: 1,
    source: { kind: "manual", baseUrl },
    directory: directory.replaceAll("\\", "/"),
    audience: "Internal operations team managing backend records",
    auth: "cookie",
    tenancy: "Use the backend's current tenant and authorization rules",
    sensitiveFields: ["password", "password_hash", "token", "secret", "api_key"],
    dangerousActions: "confirm",
    environment: "development",
    liveRead: false,
    defaults: {
      url: "http://localhost:5173",
      deploy: "Static hosting with the existing auth domain",
      languages: ["en"],
      currency: "USD",
      timezone: "UTC",
      look: "switch",
      favicons: "off",
      resources: [],
      dataSize: "Server pagination; 25 rows per page",
    },
    starHintShown: false,
  };
}
