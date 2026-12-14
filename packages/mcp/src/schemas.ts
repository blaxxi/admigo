import { z } from "zod";
import {
  descriptionSchema,
  formatNames,
  installationSchema,
  NAVIGATION_CHOICES,
  projectSchema,
  recipeNames,
  schemes,
  shells,
  sourceKinds,
} from "@admigo/cli/operations";

export const location = z.strictObject({ dir: z.string().optional() });
export const permission = z.strictObject({
  url: z.string(),
  allowRead: z.boolean().default(false),
  allowProduction: z.boolean().optional(),
  environment: installationSchema.shape.environment.optional(),
});
export const answers = installationSchema.omit({
  version: true,
  directory: true,
  workspace: true,
  source: true,
  starHintShown: true,
  nonProductionOrigin: true,
});
export const planning = location.extend({
  source: z.enum(sourceKinds).optional(),
  input: z.string().optional(),
  baseUrl: z.string().optional(),
  recipe: z.enum(recipeNames).optional(),
  answers: answers.optional(),
  look: z
    .strictObject({
      from: z
        .string()
        .describe("Project folder, CSS file or public http(s) URL whose style the admin matches"),
    })
    .optional(),
  preset: z.string().optional(),
  accent: z.string().optional(),
  shell: z.enum(shells).optional(),
  scheme: z.enum(schemes).optional(),
  signIn: z.string().optional(),
  refresh: z.boolean().default(false),
  registerWorkspace: z.boolean().default(false),
  workspace: installationSchema.shape.workspace,
  format: z.enum(formatNames).optional(),
  navigation: z
    .enum(NAVIGATION_CHOICES)
    .optional()
    .describe(
      "Refresh only, when the summary says display.navigation breaks the menu rules: rewrite keeps the owner's groups and takes out children, monitors and reference data; drop builds the menu from resource roles; keep leaves it",
    ),
});
export const report = z.object({ messages: z.array(z.string()) });
export const plan = z.object({
  planId: z.string(),
  expiresAt: z.string(),
  directory: z.string(),
  resources: z.array(z.string()),
  resourceCount: z.number(),
  resourcesTruncated: z.boolean(),
  installationPath: z.string(),
  changes: z.array(
    z.object({
      path: z.string(),
      bytes: z.number(),
      sha256: z.string(),
      generated: z.boolean(),
      diff: z.string().optional(),
      summary: z.string().optional(),
    }),
  ),
  nextSteps: z.array(z.string()),
  optionalSteps: z.array(z.string()),
  warnings: z.array(z.string()),
  summary: z.array(z.string()).optional(),
});
export const error = z.object({ code: z.string(), message: z.string() });
export { projectSchema as project, descriptionSchema as description };
