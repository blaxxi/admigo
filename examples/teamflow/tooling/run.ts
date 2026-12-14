import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { globSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import process from "node:process";
import {
  authUrl,
  compose,
  directory,
  jwtSecret,
  login,
  restUrl,
  root,
  seed,
  sql,
} from "./stack.ts";

function migrate() {
  for (const name of readdirSync(`${root}${directory}/migrations`).sort()) {
    if (!/^\d+_[a-z_]+\.sql$/.test(name)) throw new Error(`Invalid migration name: ${name}`);
    const source = readFileSync(`${root}${directory}/migrations/${name}`, "utf8");
    const checksum = createHash("sha256").update(source).digest("hex");
    const previous = sql(`select checksum from private.schema_migrations where name = '${name}';`);
    if (previous && previous !== checksum) throw new Error(`Applied migration changed: ${name}`);
    if (!previous)
      sql(
        `begin;\n${source}\ninsert into private.schema_migrations values ('${name}', '${checksum}', now());\ncommit;`,
      );
  }
  sql("notify pgrst, 'reload schema';");
}

function seedFingerprint() {
  const tables = [
    "organizations",
    "profiles",
    "memberships",
    "invitations",
    "projects",
    "tasks",
    "labels",
    "task_labels",
    "comments",
    "activity_log",
    "subscriptions",
    "monthly_usage",
  ];
  const rows = tables
    .map((table) => `select '${table}' as name, to_jsonb(t) as row from public.${table} t`)
    .join(" union all ");
  return sql(
    `select md5(string_agg(name || row::text, '|' order by name, row::text)) from (${rows}) seed;`,
  );
}

async function waitForApi() {
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await fetch(`${restUrl}/`, {
      signal: AbortSignal.timeout(2000),
    }).catch(() => undefined);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Teamflow PostgREST did not become ready");
}

function canonical(spec: Record<string, unknown>) {
  const sorted = (map: unknown) =>
    Object.fromEntries(
      Object.entries(map as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
    );
  return {
    ...spec,
    paths: sorted(spec["paths"]),
    definitions: sorted(spec["definitions"]),
    parameters: sorted(spec["parameters"]),
  };
}

async function exportSpec() {
  const token = await login("maya.chen@northstar.test");
  const response = await fetch(`${restUrl}/`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/openapi+json",
    },
  });
  if (!response.ok) throw new Error(`OpenAPI export failed: ${await response.text()}`);
  const spec = canonical((await response.json()) as Record<string, unknown>);
  const path = "packages/core/test/fixtures/teamflow.postgrest.json";
  const temporary = `${path}.tmp`;
  try {
    const formatted = execFileSync("pnpm", ["exec", "prettier", "--stdin-filepath", path], {
      cwd: root,
      input: JSON.stringify(spec),
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    });
    writeFileSync(`${root}${temporary}`, formatted);
    renameSync(`${root}${temporary}`, `${root}${path}`);
  } finally {
    rmSync(`${root}${temporary}`, { force: true });
  }
}

async function start() {
  compose(["up", "-d", "--wait", "db", "auth"]);
  migrate();
  seed();
  compose(["up", "-d", "rest"]);
  await waitForApi();
}

const command = process.argv[2];
if (command === "up") {
  await start();
} else if (command === "test") {
  const files = globSync(`${directory}/test/**/*.test.ts`, { cwd: root }).sort();
  if (files.length === 0) throw new Error("No Teamflow test files found");
  await start();
  const fingerprint = seedFingerprint();
  try {
    const [owner, member, viewer, outsider] = await Promise.all([
      login("maya.chen@northstar.test"),
      login("leo.martins@northstar.test"),
      login("amara.okafor@northstar.test"),
      login("sofia.reyes@harbor.test"),
    ]);
    console.log(`Running ${files.length} Teamflow test files`);
    execFileSync(process.execPath, ["--test", "--test-concurrency=1", ...files], {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        TEAMFLOW_REST_URL: restUrl,
        TEAMFLOW_AUTH_URL: authUrl,
        TEAMFLOW_JWT_SECRET: jwtSecret,
        TEAMFLOW_OWNER_JWT: owner,
        TEAMFLOW_MEMBER_JWT: member,
        TEAMFLOW_VIEWER_JWT: viewer,
        TEAMFLOW_OUTSIDER_JWT: outsider,
      },
    });
  } finally {
    seed();
  }
  if (fingerprint !== seedFingerprint()) throw new Error("Seed is not deterministic");
} else if (command === "spec") {
  await exportSpec();
} else {
  throw new Error("Expected up, test, or spec");
}
