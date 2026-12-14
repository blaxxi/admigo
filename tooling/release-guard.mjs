import process from "node:process";
import { pathToFileURL } from "node:url";

export const publishGuard = "node ../../tooling/release-guard.mjs";

export function assertReleaseWorkflow(env) {
  if (
    env.GITHUB_ACTIONS !== "true" ||
    env.GITHUB_REPOSITORY !== "blaxxi/admigo" ||
    env.GITHUB_REF !== "refs/heads/main" ||
    env.BETA_RELEASE_ENABLED !== "true" ||
    !env.ACTIONS_ID_TOKEN_REQUEST_URL ||
    !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN
  )
    throw new Error("Publication is restricted to the enabled release workflow");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    assertReleaseWorkflow(process.env);
  } catch (error) {
    process.stderr.write(`${error.message}. Releases publish from CI only.\n`);
    process.exit(1);
  }
}
