import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../../", import.meta.url));
export const directory = "examples/teamflow";
export const restUrl =
  process.env.TEAMFLOW_REST_URL ?? `http://localhost:${process.env.TEAMFLOW_REST_PORT ?? "8090"}`;
export const authUrl =
  process.env.TEAMFLOW_AUTH_URL ?? `http://localhost:${process.env.TEAMFLOW_AUTH_PORT ?? "9999"}`;
export const jwtSecret =
  process.env.TEAMFLOW_JWT_SECRET ?? "teamflow-local-jwt-secret-at-least-32-characters";
const project = process.env.TEAMFLOW_PROJECT ?? "teamflow";
const composeArgs = ["compose", "-p", project, "-f", `${directory}/compose.yaml`];

export function compose(args: string[]) {
  execFileSync("docker", [...composeArgs, ...args], { cwd: root, stdio: "inherit" });
}

export function sql(input: string) {
  return execFileSync(
    "docker",
    [
      ...composeArgs,
      "exec",
      "-T",
      "db",
      "psql",
      "-X",
      "-U",
      "postgres",
      "-d",
      "teamflow",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
    ],
    { cwd: root, input, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
  ).trim();
}

export function seed() {
  sql(readFileSync(`${root}${directory}/seed.sql`, "utf8"));
}

export async function login(email: string) {
  const response = await fetch(`${authUrl}/token?grant_type=password`, {
    signal: AbortSignal.timeout(15000),
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "teamflow-local-password" }),
  });
  if (!response.ok) throw new Error(`Authentication failed for ${email}: ${await response.text()}`);
  const session = (await response.json()) as { access_token: string };
  return session.access_token;
}
