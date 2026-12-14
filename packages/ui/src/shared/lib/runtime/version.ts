import { VERSION } from "@admigo/core";

const DESCRIBED = /-\d+-g([0-9a-f]{7,})$/u;
const BUILT = /\+([0-9a-f]{7,})$/u;
const SEMVER = /^v?(\d+\.\d+\.\d+(?:-[0-9a-z.]+)?)$/iu;
const SHORT_SHA = 7;
const UNRELEASED = "0.0.0";

export function displayVersion(raw: string): string | undefined {
  const commit = DESCRIBED.exec(raw)?.[1] ?? BUILT.exec(raw)?.[1];
  if (commit !== undefined) return `dev · ${commit.slice(0, SHORT_SHA)}`;
  const release = SEMVER.exec(raw.trim())?.[1];
  return release === undefined || release === UNRELEASED ? undefined : release;
}

export const ADMIGO_VERSION: string | undefined = displayVersion(VERSION);
