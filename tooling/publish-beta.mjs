import { spawnSync } from "node:child_process";
import { join } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { checkBeta } from "./check-beta.mjs";
import { assertReleaseWorkflow } from "./release-guard.mjs";

const registry = "https://registry.npmjs.org";

export function publishBeta({ cwd, run = spawnSync, env = process.env }) {
  assertReleaseWorkflow(env);
  const packages = checkBeta(cwd);
  const pendingReleases = [];
  for (const { path, manifest: pkg } of packages) {
    const tag = `${pkg.name}@${pkg.version}`;
    const info = run("npm", ["view", tag, "version", "--json", "--registry", registry], {
      cwd,
      env,
      encoding: "utf8",
    });
    let published = false;
    if (info.status === 0) {
      if (JSON.parse(info.stdout) !== pkg.version)
        throw new Error(`${tag}: unexpected registry version`);
      published = true;
    } else {
      let code;
      try {
        code = JSON.parse(info.stdout || info.stderr).error?.code;
      } catch {
        code = undefined;
      }
      if (code !== "E404") throw new Error(`${tag}: registry lookup failed`);
    }
    if (!published) {
      const result = run(
        "npm",
        ["publish", "--tag", "beta", "--access", "public", "--provenance", "--registry", registry],
        { cwd: join(cwd, path), env, stdio: "inherit" },
      );
      if (result.status !== 0) throw new Error(`${tag}: publication failed`);
    }
    const existing = run("git", ["tag", "--list", tag], { cwd, encoding: "utf8" });
    if (existing.status !== 0) throw new Error(`${tag}: tag lookup failed`);
    if (!existing.stdout.trim()) {
      const result = run("git", ["tag", tag], { cwd, stdio: "inherit" });
      if (result.status !== 0) throw new Error(`${tag}: tagging failed`);
    }
    const release = run(
      "gh",
      ["api", `repos/blaxxi/admigo/releases/tags/${encodeURIComponent(tag)}`],
      { cwd, env, encoding: "utf8" },
    );
    if (release.status !== 0) {
      let status;
      try {
        status = JSON.parse(release.stdout).status;
      } catch {
        status = undefined;
      }
      if (String(status) !== "404") throw new Error(`${tag}: release lookup failed`);
      pendingReleases.push(tag);
    }
  }
  for (const tag of pendingReleases) process.stdout.write(`New tag: ${tag}\n`);
  return pendingReleases;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  publishBeta({ cwd: process.cwd() });
}
