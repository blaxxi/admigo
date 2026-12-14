import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const prohibited = /[c]laude|[a]nthropic|[c]odex|[c]hatgpt|[o]penai|[c]opilot|[c]o-authored-by/i;
const releaseBotTrailer =
  /^[c]o-authored-by: github-actions\[bot\] <41898282\+github-actions\[bot\]@users\.noreply\.github\.com>$/i;
const forbiddenPath =
  /(^|\/)(docs\/superpowers|\.superpowers|\.[c]laude)(\/|$)|(^|\/)([c]laude\.md|agents\.md|\.env[^/]*)(\/|$)/i;
const toolIgnore =
  /(^|\/)(\.(?:[c]odex|cursor|[c]laude|[c]opilot|idea|nova|vscode|zed|windsurf|aider[^/]*|continue|serena|superpowers|ai)|docs\/superpowers|[c]laude(?:\.local)?\.md|agents\.md|\.phpactor\.json|\.mcp\.json|[c]opilot-instructions\.md)(\/|$)/i;
const git = (cwd, args, options = {}) =>
  execFileSync("git", args, { cwd, maxBuffer: 512 * 1024 * 1024, encoding: "utf8", ...options });
const currentPaths = (cwd) => [
  ...new Set(
    git(cwd, ["ls-files", "--cached", "--others", "--exclude-standard", "-z"])
      .split("\0")
      .filter(Boolean),
  ),
];
const contents = (path) =>
  lstatSync(path).isSymbolicLink() ? Buffer.from(readlinkSync(path)) : readFileSync(path);

function readAllowlist(cwd) {
  let allowlist;
  try {
    allowlist = JSON.parse(readFileSync(join(cwd, "tooling/audit-public-allowlist.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return { paths: [], history: [] };
    throw error;
  }
  if (!Array.isArray(allowlist.paths) || !Array.isArray(allowlist.history))
    throw new Error("Audit allowlist must contain paths and history arrays");
  for (const entry of [...allowlist.paths, ...allowlist.history]) {
    if (typeof entry.path !== "string" || !entry.path)
      throw new Error("Audit allowlist entries require an exact path");
    if (typeof entry.reason !== "string" || !entry.reason.trim())
      throw new Error("Audit allowlist entries require a reason");
  }
  for (const entry of allowlist.history) {
    if (
      !Array.isArray(entry.blobs) ||
      entry.blobs.length === 0 ||
      entry.blobs.some((object) => !/^[a-f0-9]{40}$/.test(object))
    )
      throw new Error("Historical audit exceptions require exact blob IDs");
  }
  for (const entry of allowlist.productLines ?? []) {
    if (
      !entry.path ||
      !entry.reason?.trim() ||
      !Array.isArray(entry.hashes) ||
      !entry.hashes.length ||
      entry.hashes.some((hash) => !/^[a-f0-9]{64}$/.test(hash))
    )
      throw new Error("Product content exceptions require a path, reason and exact line hashes");
  }
  return allowlist;
}

function readPrivateNames(cwd) {
  const local = join(cwd, "private-names.local");
  const main = join(
    dirname(git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).trim()),
    "private-names.local",
  );
  try {
    return readFileSync(existsSync(local) ? local : main, "utf8")
      .split(/\r?\n/)
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

export function auditRepository(cwd, options = {}) {
  if (git(cwd, ["rev-parse", "--is-shallow-repository"]).trim() !== "false")
    throw new Error("Cannot audit full history in a shallow repository; fetch with depth 0");
  const allowlist = readAllowlist(cwd);
  const allowedPath = (path) => allowlist.paths.some((entry) => entry.path === path);
  const allowedBlob = (path, object) =>
    allowlist.history.some((entry) => entry.path === path && entry.blobs.includes(object));
  const productLines = new Map();
  for (const entry of allowlist.productLines ?? []) {
    const hashes = productLines.get(entry.path) ?? new Set();
    for (const hash of entry.hashes) hashes.add(hash);
    productLines.set(entry.path, hashes);
  }
  const privateNames = readPrivateNames(cwd);
  const hasPrivateName = (text) => {
    const value = text.toLowerCase();
    return privateNames.some((name) => value.includes(name));
  };
  const decoded = new Map();
  const findings = [];
  const scan = (buffer, kind, details) => {
    const text = buffer.toString("utf8");
    if (!prohibited.test(text)) return;
    text.split(/\r?\n/).forEach((line, index) => {
      if (!prohibited.test(line)) return;
      if (kind === "commit" && releaseBotTrailer.test(line.trim())) return;
      const hashes = kind === "commit" ? undefined : productLines.get(details.path);
      const hash = hashes && createHash("sha256").update(line).digest("hex");
      if (hash && hashes.has(hash)) {
        if (options.explain) decoded.set(`${details.path}:${hash}`, line);
      } else findings.push({ kind, ...details, line: index + 1 });
    });
  };
  for (const path of currentPaths(cwd)) {
    if (forbiddenPath.test(path) && !allowedPath(path)) findings.push({ kind: "path", path });
    if (hasPrivateName(path)) findings.push({ kind: "private-name", path });
    try {
      const content = contents(join(cwd, path));
      scan(content, "content", { path });
      if (privateNames.length)
        content
          .toString("utf8")
          .split(/\r?\n/)
          .forEach((line, index) => {
            if (hasPrivateName(line))
              findings.push({ kind: "private-name", path, line: index + 1 });
          });
      if (path.split("/").at(-1) === ".gitignore") {
        content
          .toString("utf8")
          .split(/\r?\n/)
          .forEach((line, index) => {
            const pattern = line
              .trim()
              .replace(/^!/, "")
              .replace(/[[\]\\*?{}]/g, "");
            if (!pattern.startsWith("#") && toolIgnore.test(pattern))
              findings.push({ kind: "ignore-entry", path, line: index + 1 });
          });
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  const commits = git(cwd, ["log", "--all", "HEAD", "--format=%H%x00%B", "-z"]).split("\0");
  if (commits.at(-1) === "") commits.pop();
  let commitCount = 0;
  for (let index = 0; index < commits.length; index += 2) {
    commitCount += 1;
    scan(commits[index + 1] ?? "", "commit", { commit: commits[index].trim() });
  }
  const changes = git(cwd, [
    "log",
    "--all",
    "HEAD",
    "--format=",
    "--raw",
    "--no-abbrev",
    "--full-history",
    "-m",
    "--no-renames",
    "--root",
    "-z",
  ]).split("\0");
  const paths = new Set();
  const blobPaths = new Map();
  for (let index = 0; index < changes.length - 1; index += 2) {
    const header = changes[index].trim().split(" ");
    if (header.length !== 5 || !header[0].startsWith(":"))
      throw new Error("Invalid history change");
    const path = changes[index + 1];
    paths.add(path);
    for (const object of header.slice(2, 4)) {
      if (!blobPaths.has(object)) blobPaths.set(object, new Set());
      blobPaths.get(object).add(path);
    }
  }
  for (const path of paths)
    if (forbiddenPath.test(path) && !allowedPath(path))
      findings.push({ kind: "history-path", path });
  const objects = git(cwd, ["rev-list", "--objects", "--all", "HEAD"]).trim().split("\n");
  const names = new Map(
    objects.map((entry) => {
      const space = entry.indexOf(" ");
      return space < 0 ? [entry, ""] : [entry.slice(0, space), entry.slice(space + 1)];
    }),
  );
  const input = `${[...names.keys()].join("\n")}\n`;
  const blobs = git(cwd, ["cat-file", "--batch-check=%(objectname) %(objecttype)"], { input })
    .trim()
    .split("\n")
    .filter((entry) => entry.endsWith(" blob"))
    .map((entry) => entry.split(" ")[0]);
  for (let start = 0; start < blobs.length; start += 100) {
    const batch = git(cwd, ["cat-file", "--batch"], {
      input: `${blobs.slice(start, start + 100).join("\n")}\n`,
      encoding: null,
    });
    let offset = 0;
    while (offset < batch.length) {
      const end = batch.indexOf(10, offset);
      const [object, type, size] = batch.subarray(offset, end).toString().split(" ");
      if (type !== "blob" || !/^\d+$/.test(size)) throw new Error("Invalid history object");
      const content = batch.subarray(end + 1, end + 1 + Number(size));
      for (const path of blobPaths.get(object) ?? [names.get(object)]) {
        if (!allowedBlob(path, object)) scan(content, "history-content", { object, path });
      }
      offset = end + 2 + Number(size);
    }
  }
  return {
    findings,
    commits: commitCount,
    blobs: blobs.length,
    ...(options.explain && {
      explanations: (allowlist.productLines ?? []).flatMap((entry) =>
        entry.hashes.map((hash) => ({
          path: entry.path,
          hash,
          line: decoded.get(`${entry.path}:${hash}`) ?? null,
          reason: entry.reason,
        })),
      ),
    }),
  };
}

function main() {
  const cwd = process.cwd();
  const result = auditRepository(cwd, { explain: process.argv.includes("--explain") });
  for (const entry of result.explanations ?? []) process.stdout.write(`${JSON.stringify(entry)}\n`);
  for (const finding of result.findings) process.stdout.write(`${JSON.stringify(finding)}\n`);
  const counts = Object.fromEntries(
    [
      "path",
      "content",
      "private-name",
      "ignore-entry",
      "commit",
      "history-path",
      "history-content",
    ].map((kind) => [kind, result.findings.filter((finding) => finding.kind === kind).length]),
  );
  process.stdout.write(
    `Public audit: ${result.commits} commits, ${result.blobs} blobs; ${JSON.stringify(counts)}\n`,
  );
  let failed = result.findings.length > 0;
  const lint = spawnSync("pnpm", ["lint"], { cwd, stdio: "inherit" });
  if (lint.status !== 0) failed = true;
  const available = spawnSync("gitleaks", ["version"], { encoding: "utf8" });
  if (available.error?.code === "ENOENT") {
    process.stderr.write(
      "WARNING: gitleaks is missing; the secret scan was NOT run. Install gitleaks and rerun pnpm audit:public. CI and --require-gitleaks fail without it.\n",
    );
    if (process.argv.includes("--require-gitleaks") || process.env.CI) failed = true;
  } else {
    if (available.status !== 0) failed = true;
    const history = spawnSync(
      "gitleaks",
      ["git", "--redact", "--no-banner", "--log-opts=--all --full-history -m --root HEAD", "."],
      { cwd, stdio: "inherit" },
    );
    if (history.status !== 0) failed = true;
    const directory = mkdtempSync(join(tmpdir(), "admigo-public-"));
    try {
      for (const path of currentPaths(cwd)) {
        try {
          const content = contents(join(cwd, path));
          mkdirSync(dirname(join(directory, path)), { recursive: true });
          writeFileSync(join(directory, path), content);
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
      }
      const working = spawnSync("gitleaks", ["dir", "--redact", "--no-banner", directory], {
        cwd,
        stdio: "inherit",
      });
      if (working.status !== 0) failed = true;
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }
  process.exitCode = failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
