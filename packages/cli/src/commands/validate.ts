import { NonZeroExitError } from "tinyexec";
import { InstallerError } from "../errors.js";
import { createRequire } from "node:module";
import { createJiti } from "jiti";
import { validateConfig } from "@admigo/core";
import { adapterFor, appDirectory, loadApp, runtimeMetadata } from "../config/load.js";
import { detectProject, exists, readJson } from "../project/detect.js";
import { runManager } from "../project/manager.js";
import { join } from "node:path";

export async function validate(
  options: { cwd?: string; dir?: string; skipSteiger?: boolean },
  io: { log?: (message: string) => void; execute?: typeof runManager } = {},
) {
  const directory = await appDirectory(options.cwd ?? process.cwd(), options.dir);
  const app = await loadApp(directory);
  const adapter = await adapterFor(app);
  const issues = validateConfig(app.resolved, {
    adapter,
    overrides: app.overrides,
    generated: runtimeMetadata(app.generated),
  });
  const log = io.log ?? console.log;
  const line = (issue: (typeof issues)[number]) =>
    `${issue.severity === "warning" ? "warning " : ""}${issue.code}: ${issue.path}: ${issue.message}`;
  issues.forEach((issue) => log(line(issue)));
  const errors = issues.filter((issue) => issue.severity !== "warning");
  if (errors.length)
    throw new InstallerError("validation_failed", `Configuration has ${errors.length} issues`, {
      diagnostics: errors.map(line),
    });
  const pkg = await readJson(join(directory, "package.json"));
  const dependencies = { ...(pkg.dependencies as object), ...(pkg.devDependencies as object) };
  if (
    !options.skipSteiger &&
    ("steiger" in dependencies || (await exists(join(directory, "steiger.config.ts"))))
  ) {
    const jiti = createJiti(join(directory, "package.json"));
    try {
      if (process.versions.pnp) {
        const pnp = createRequire(join(directory, "package.json"))("pnpapi") as {
          resolveToUnqualified(request: string, issuer: string): string | null;
        };
        if (!pnp.resolveToUnqualified("steiger", join(directory, "package.json")))
          throw new Error("Missing installed Steiger");
      } else jiti.esmResolve("steiger");
    } catch {
      throw new InstallerError(
        "dependencies_missing",
        "Steiger is configured but not installed. Install the app dependencies before validation; no packages were downloaded.",
      );
    }
    const project = await detectProject(directory);
    try {
      const result = await (io.execute ?? runManager)(project.manager, directory, "execute-local", [
        "steiger",
        "./src",
      ]);
      for (const text of [result.stdout, result.stderr]) if (text.trim()) log(text.trim());
    } catch (error) {
      if (!(error instanceof NonZeroExitError)) throw error;
      const messages = [error.output?.stdout, error.output?.stderr].filter((text): text is string =>
        Boolean(text?.trim()),
      );
      throw new InstallerError(
        "validation_failed",
        "Installed architecture checks failed. Resolve the reported diagnostics and rerun validate.",
        { diagnostics: messages },
      );
    }
  }
  log("Configuration valid");
  return issues;
}
