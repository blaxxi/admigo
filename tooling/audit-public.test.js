import { Buffer } from "node:buffer";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { devNull, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { auditRepository } from "./audit-public.mjs";

const directories = [];
const blocked = Buffer.from(
  "Y2xhdWRlLGFudGhyb3BpYyxjb2RleCxjaGF0Z3B0LG9wZW5haSxjb3BpbG90LGNvLWF1dGhvcmVkLWJ5",
  "base64",
)
  .toString()
  .split(",");
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" });

beforeAll(() => {
  for (const name of Object.keys(process.env))
    if (name.startsWith("GIT_")) vi.stubEnv(name, undefined);
  for (const [name, value] of Object.entries({
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: devNull,
    GIT_AUTHOR_NAME: "Release Test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "Release Test",
    GIT_COMMITTER_EMAIL: "test@example.com",
    GIT_AUTHOR_DATE: "2024-01-01T00:00:00Z",
    GIT_COMMITTER_DATE: "2024-01-01T00:00:00Z",
  }))
    vi.stubEnv(name, value);
});

afterAll(() => vi.unstubAllEnvs());

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), "admigo-audit-"));
  directories.push(cwd);
  git(cwd, "init", "--initial-branch=main", "--object-format=sha1", "--template=");
  commit(cwd, "README.md", "Admigo\n", "docs: initialize repository");
  return cwd;
}

function commit(cwd, path, text, message) {
  write(cwd, path, text);
  git(cwd, "add", ".");
  git(cwd, "commit", "-m", message);
}

function write(cwd, path, text) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), text);
}

function allow(cwd, entries) {
  mkdirSync(join(cwd, "tooling"), { recursive: true });
  writeFileSync(
    join(cwd, "tooling/audit-public-allowlist.json"),
    JSON.stringify({ paths: [], history: [], ...entries }),
  );
}

function reviewedHistory() {
  const cwd = fixture();
  const path = "vendor/demo.txt";
  commit(cwd, path, blocked[4], "chore: add demo");
  const object = git(cwd, "rev-parse", `HEAD:${path}`).trim();
  commit(cwd, path, "Northstar", "chore: neutralize demo");
  allow(cwd, { history: [{ path, blobs: [object], reason: "Reviewed third-party demo" }] });
  return { cwd, path, object };
}

afterEach(() => {
  for (const cwd of directories.splice(0)) rmSync(cwd, { recursive: true, force: true });
});

it("accepts a clean full repository", () => {
  expect(auditRepository(fixture()).findings).toEqual([]);
});

it.each(blocked)("detects prohibited content case-insensitively: %s", (term) => {
  const cwd = fixture();
  writeFileSync(join(cwd, "notes.md"), `prefix ${term.toUpperCase()} suffix`);
  expect(auditRepository(cwd).findings).toContainEqual(
    expect.objectContaining({ kind: "content", path: "notes.md" }),
  );
});

it("checks commit bodies on other branches and content deleted from HEAD", () => {
  const cwd = fixture();
  commit(cwd, "old.txt", blocked[0], `chore: add data\n\n${blocked[6]}: Test`);
  rmSync(join(cwd, "old.txt"));
  git(cwd, "add", "-u");
  git(cwd, "commit", "-m", "chore: remove data");
  git(cwd, "checkout", "-b", "side");
  git(cwd, "commit", "--allow-empty", "-m", `chore: ${blocked[1]}`);
  git(cwd, "checkout", "main");
  const result = auditRepository(cwd);
  expect(result.findings.filter(({ kind }) => kind === "commit")).toHaveLength(2);
  expect(result.findings).toContainEqual(
    expect.objectContaining({ kind: "history-content", path: "old.txt" }),
  );
});

it.each([
  ".env",
  ".env.example",
  "nested/.env.local",
  "docs/superpowers/spec.md",
  ".superpowers/state",
  "AGENTS.md",
  `${blocked[0].toUpperCase()}.md`,
  `.${blocked[0]}/settings.json`,
])("rejects forbidden paths including deleted files: %s", (path) => {
  const cwd = fixture();
  commit(cwd, path, "placeholder", "chore: add file");
  rmSync(join(cwd, path));
  git(cwd, "add", "-u");
  git(cwd, "commit", "-m", "chore: remove file");
  expect(auditRepository(cwd).findings).toContainEqual(
    expect.objectContaining({ kind: "history-path", path }),
  );
});

it("rejects a shallow clone instead of claiming to scan full history", () => {
  const cwd = fixture();
  const clone = mkdtempSync(join(tmpdir(), "admigo-shallow-"));
  directories.push(clone);
  git(cwd, "clone", "--depth=1", `file://${cwd}`, clone);
  expect(() => auditRepository(clone)).toThrow(/shallow/);
});

it("allows the GitHub Actions bot trailer that squash merges add to release commits", () => {
  const cwd = fixture();
  const trailer = `${blocked[6]}: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>`;
  git(cwd, "commit", "--allow-empty", "-m", `chore: version beta packages\n\n${trailer}`);
  expect(auditRepository(cwd).findings).toEqual([]);
});

it.each([
  "github-actions[bot] <someone@example.com>",
  "Someone <41898282+github-actions[bot]@users.noreply.github.com>",
  "github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com> extra",
])("still rejects any other co-author trailer: %s", (author) => {
  const cwd = fixture();
  git(cwd, "commit", "--allow-empty", "-m", `chore: release\n\n${blocked[6]}: ${author}`);
  expect(auditRepository(cwd).findings.filter(({ kind }) => kind === "commit")).toHaveLength(1);
});

it("does not exempt the bot trailer in file contents", () => {
  const cwd = fixture();
  const trailer = `${blocked[6]}: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>`;
  writeFileSync(join(cwd, "notes.md"), trailer);
  expect(auditRepository(cwd).findings).toContainEqual(
    expect.objectContaining({ kind: "content", path: "notes.md" }),
  );
});

it("checks messages after an empty commit message", () => {
  const cwd = fixture();
  git(cwd, "commit", "--allow-empty", "--allow-empty-message", "-m", "");
  git(cwd, "commit", "--allow-empty", "-m", `chore: ${blocked[0]}`);
  expect(auditRepository(cwd).findings.filter(({ kind }) => kind === "commit")).toHaveLength(1);
});

it.each(["examples/lumen-store/.env.example", "examples/lumen-store/admin/.env.example"])(
  "allows only the exact reviewed example path in the tree and history: %s",
  (path) => {
    const cwd = fixture();
    allow(cwd, { paths: [{ path, reason: "Public example with local placeholders" }] });
    commit(cwd, path, "APP_KEY=\n", "chore: add example");
    expect(auditRepository(cwd)).toEqual({ findings: [], commits: 2, blobs: 3 });
    rmSync(join(cwd, path));
    const unreviewed = [
      `${path}.backup`,
      `${path}/nested`,
      `copy/${path}`,
      path.replace(".env.example", ".env"),
      ".env.example",
    ];
    for (const other of unreviewed) write(cwd, other, "placeholder");
    git(cwd, "add", ".");
    git(cwd, "commit", "-m", "chore: replace example with unreviewed files");
    const result = auditRepository(cwd);
    expect(result.commits).toBe(3);
    expect(result.blobs).toBe(4);
    expect(result.findings).toHaveLength(10);
    expect(result.findings).toEqual(
      expect.arrayContaining(
        unreviewed.flatMap((other) => [
          { kind: "path", path: other },
          { kind: "history-path", path: other },
        ]),
      ),
    );
  },
);

it("does not exempt example file contents or commit messages", () => {
  const cwd = fixture();
  const path = "examples/lumen-store/.env.example";
  allow(cwd, { paths: [{ path, reason: "Public example with local placeholders" }] });
  commit(cwd, path, blocked[4], `chore: ${blocked[0]}`);
  expect(
    auditRepository(cwd)
      .findings.map(({ kind }) => kind)
      .sort(),
  ).toEqual(["commit", "content", "history-content"]);
});

it("allows a reviewed historical blob after the current contents are cleaned", () => {
  const { cwd } = reviewedHistory();
  expect(auditRepository(cwd).findings).toEqual([]);
});

it("still rejects a reviewed historical blob restored to the current tree", () => {
  const { cwd, path } = reviewedHistory();
  writeFileSync(join(cwd, path), blocked[4]);
  expect(auditRepository(cwd).findings).toEqual([{ kind: "content", path, line: 1 }]);
});

it("rejects a new historical blob at an approved path", () => {
  const { cwd, path } = reviewedHistory();
  commit(cwd, path, `${blocked[4]} changed`, "chore: change demo");
  const object = git(cwd, "rev-parse", `HEAD:${path}`).trim();
  commit(cwd, path, "Northstar", "chore: clean demo");
  expect(auditRepository(cwd).findings).toEqual([
    { kind: "history-content", object, path, line: 1 },
  ]);
});

it("rejects an approved blob copied to another historical path", () => {
  const { cwd, object } = reviewedHistory();
  commit(cwd, "copy.txt", blocked[4], "chore: copy demo");
  commit(cwd, "copy.txt", "Northstar", "chore: clean copy");
  expect(auditRepository(cwd).findings).toEqual([
    { kind: "history-content", object, path: "copy.txt", line: 1 },
  ]);
});

it("requires a reason for an audit exception", () => {
  const cwd = fixture();
  allow(cwd, { paths: [{ path: ".env.example", reason: " " }] });
  expect(() => auditRepository(cwd)).toThrow(/reason/i);
});

it.each([
  `/.${blocked[2]}`,
  "/.cursor/",
  "/.idea",
  "/.nova",
  "/.vscode",
  "/.zed/",
  ".windsurf/",
  ".superpowers/",
  "docs/superpowers/",
  `.${blocked[0].slice(0, -1)}[e]/`,
  "**/.vscode/**",
  "!.cursor/settings.json",
])("rejects current tool-specific ignore entries: %s", (entry) => {
  const cwd = fixture();
  commit(cwd, "nested/.gitignore", `${entry}\n`, "chore: add ignore rules");
  expect(auditRepository(cwd).findings).toContainEqual({
    kind: "ignore-entry",
    path: "nested/.gitignore",
    line: 1,
  });
});

it("allows build ignores and ordinary comments", () => {
  const cwd = fixture();
  commit(
    cwd,
    ".gitignore",
    "node_modules/\n.env*\n.phpunit.cache/\n# .vscode/\n",
    "chore: ignore build files",
  );
  expect(auditRepository(cwd).findings).toEqual([]);
});

it("applies editor ignore checks to current files without widening historical exceptions", () => {
  const cwd = fixture();
  commit(cwd, ".gitignore", "/.idea\n", "chore: ignore editor files");
  commit(cwd, ".gitignore", "node_modules/\n", "chore: keep build ignores");
  expect(auditRepository(cwd).findings).toEqual([]);
});

it.each([
  { ci: "", args: [], status: 0 },
  { ci: "true", args: [], status: 1 },
  { ci: "", args: ["--require-gitleaks"], status: 1 },
])("warns when Gitleaks is missing and fails when required: %j", ({ ci, args, status }) => {
  const cwd = fixture();
  const bin = mkdtempSync(join(tmpdir(), "admigo-audit-bin-"));
  directories.push(bin);
  symlinkSync(execFileSync("which", ["git"], { encoding: "utf8" }).trim(), join(bin, "git"));
  writeFileSync(join(bin, "pnpm"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("./audit-public.mjs", import.meta.url)), ...args],
    { cwd, env: { ...process.env, PATH: bin, CI: ci }, encoding: "utf8" },
  );
  expect(result.status).toBe(status);
  expect(result.stderr).toMatch(/WARNING:.*gitleaks.*missing/i);
  expect(result.stderr).toContain("secret scan was NOT run");
});

it("should_allow_exact_product_lines_when_other_content_remains_audited", async () => {
  const { createHash } = await import("node:crypto");
  const cwd = fixture();
  const path = "packages/cli/src/clients.ts";
  const line = `export const client = "${blocked[0]}-code";`;
  allow(cwd, {
    productLines: [
      {
        path,
        hashes: [createHash("sha256").update(line).digest("hex")],
        reason: "Product client identifier",
      },
    ],
  });
  commit(cwd, path, `${line}\n`, "feat: add client identifier");
  expect(auditRepository(cwd).findings).toEqual([]);
  write(cwd, path, `${line}\n${blocked[2]} wrote this\n`);
  write(cwd, "copy.ts", line);
  const result = auditRepository(cwd);
  expect(result.findings).toContainEqual({ kind: "content", path, line: 2 });
  expect(result.findings).toContainEqual({ kind: "content", path: "copy.ts", line: 1 });
});

it("should_explain_reviewed_hashes_when_content_only_remains_in_history", async () => {
  const { createHash } = await import("node:crypto");
  const cwd = fixture();
  const path = "clients.ts";
  const line = `export const client = "${blocked[0]}-code";`;
  const hash = createHash("sha256").update(line).digest("hex");
  allow(cwd, { productLines: [{ path, hashes: [hash], reason: "Supported client" }] });
  commit(cwd, path, `${line}\n`, "feat: add client");
  commit(cwd, path, "export const clients = [];\n", "refactor: simplify clients");
  expect(auditRepository(cwd, { explain: true }).explanations).toEqual([
    { path, hash, line, reason: "Supported client" },
  ]);
});

it("should_report_local_private_names_in_current_paths_and_contents_only", () => {
  const cwd = fixture();
  commit(cwd, ".gitignore", "*.local\n", "chore: ignore local files");
  commit(cwd, "old.txt", "Birchwood", "chore: add data");
  commit(cwd, "old.txt", "Northstar", "chore: neutralize data");
  write(cwd, "private-names.local", "birchwood\n\nCedar Hall\n");
  expect(auditRepository(cwd).findings).toEqual([]);

  write(cwd, "notes.md", "First line\nmyBirchwoodApp\n");
  write(cwd, "fixtures/cedar hall/app.css", "body {}\n");

  const { findings } = auditRepository(cwd);
  expect(findings).toHaveLength(2);
  expect(findings).toEqual(
    expect.arrayContaining([
      { kind: "private-name", path: "notes.md", line: 2 },
      { kind: "private-name", path: "fixtures/cedar hall/app.css" },
    ]),
  );
});

it("should_read_the_private_names_of_the_main_checkout_when_run_in_a_linked_worktree", () => {
  const cwd = fixture();
  commit(cwd, ".gitignore", "*.local\n", "chore: ignore local files");
  write(cwd, "private-names.local", "birchwood\n");
  const linked = join(mkdtempSync(join(tmpdir(), "admigo-audit-worktree-")), "linked");
  git(cwd, "worktree", "add", "-b", "linked", linked);
  write(linked, "notes.md", "myBirchwoodApp\n");
  expect(auditRepository(linked).findings).toEqual([
    { kind: "private-name", path: "notes.md", line: 1 },
  ]);
});

it("should_report_the_private_name_list_when_git_does_not_ignore_it", () => {
  const cwd = fixture();
  write(cwd, "private-names.local", "birchwood\n");
  expect(auditRepository(cwd).findings).toEqual([
    { kind: "private-name", path: "private-names.local", line: 1 },
  ]);
});
