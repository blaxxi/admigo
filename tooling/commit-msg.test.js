import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { checkCommitMessage, cleanCommitMessage } from "./commit-msg.mjs";

const script = fileURLToPath(new URL("commit-msg.mjs", import.meta.url));
const directories = [];
const SUBJECT_LIMIT = 50;
const BODY_LIMIT = 72;

function message(...lines) {
  return `${lines.join("\n")}\n`;
}

function words(length) {
  return "x".repeat(length);
}

function commitFile(text) {
  const directory = mkdtempSync(join(tmpdir(), "admigo-commit-msg-"));
  directories.push(directory);
  const path = join(directory, "COMMIT_EDITMSG");
  writeFileSync(path, text);
  return path;
}

function runHook(path) {
  try {
    execFileSync(process.execPath, [script, path], { stdio: "pipe", encoding: "utf8" });
    return { code: 0, stderr: "" };
  } catch (error) {
    return { code: error.status, stderr: String(error.stderr) };
  }
}

afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

describe("checkCommitMessage", () => {
  it("should_accept_a_scoped_subject_with_a_wrapped_body", () => {
    const text = message(
      "fix(ui): keep table columns aligned",
      "",
      "Spare width goes to text columns.",
    );

    expect(checkCommitMessage(text)).toEqual([]);
  });

  it("should_accept_a_subject_of_exactly_the_limit", () => {
    const prefix = "fix: ";
    const text = message(prefix + words(SUBJECT_LIMIT - prefix.length));

    expect(checkCommitMessage(text)).toEqual([]);
  });

  it("should_reject_a_subject_one_character_over_the_limit", () => {
    const prefix = "fix(ui): ";
    const text = message(prefix + words(SUBJECT_LIMIT + 1 - prefix.length));

    expect(checkCommitMessage(text)).toEqual([expect.stringContaining("51")]);
  });

  it.each([
    "Fix generated authentication",
    "fixed(ui): things",
    "fix(ui) missing colon",
    "fix(UI): upper scope",
    "fix(ui):",
  ])("should_reject_a_non_conventional_subject_when_given_%s", (subject) => {
    expect(checkCommitMessage(message(subject))).not.toEqual([]);
  });

  it.each([
    "feat",
    "fix",
    "test",
    "refactor",
    "chore",
    "build",
    "docs",
    "ci",
    "style",
    "perf",
    "revert",
  ])("should_accept_the_%s_type", (type) => {
    expect(checkCommitMessage(message(`${type}: short summary`))).toEqual([]);
  });

  it("should_accept_a_breaking_change_marker", () => {
    expect(checkCommitMessage(message("feat(core)!: drop the old adapter"))).toEqual([]);
  });

  it("should_reject_a_body_line_over_the_limit", () => {
    const text = message("fix: short", "", words(BODY_LIMIT + 1));

    expect(checkCommitMessage(text)).toEqual([expect.stringContaining("73")]);
  });

  it("should_accept_a_body_line_of_exactly_the_limit", () => {
    expect(checkCommitMessage(message("fix: short", "", words(BODY_LIMIT)))).toEqual([]);
  });

  it("should_reject_a_body_without_a_blank_line_after_the_subject", () => {
    expect(checkCommitMessage(message("fix: short", "body right away"))).not.toEqual([]);
  });

  it.each([
    "Signed-off-by: Someone <someone@example.com>",
    "Reviewed-by: Someone",
    "Change-Id: I1234",
  ])("should_reject_the_trailer_%s", (trailer) => {
    expect(checkCommitMessage(message("fix: short", "", "Body.", "", trailer))).toEqual([
      expect.stringContaining("trailer"),
    ]);
  });

  it("should_accept_a_body_sentence_that_contains_a_colon", () => {
    expect(
      checkCommitMessage(message("fix: short", "", "Root cause: the sizer ignored caps.")),
    ).toEqual([]);
  });

  it("should_reject_an_empty_message", () => {
    expect(checkCommitMessage("\n\n")).not.toEqual([]);
  });

  it("should_accept_a_git_merge_subject_of_any_length", () => {
    const text = message(
      "Merge remote-tracking branch 'origin/main' into fix/a-very-long-branch-name",
    );

    expect(checkCommitMessage(text)).toEqual([]);
  });

  it("should_ignore_comment_lines_and_the_scissors_section", () => {
    const text = message(
      "fix: short",
      "# Please enter the commit message for your changes.",
      "# ------------------------ >8 ------------------------",
      words(BODY_LIMIT * 2),
    );

    expect(checkCommitMessage(text)).toEqual([]);
  });
});

describe("cleanCommitMessage", () => {
  it("should_drop_the_conflicts_block_of_a_merge", () => {
    const text = message(
      "Merge remote-tracking branch 'origin/main' into fix/leftovers",
      "",
      "# Conflicts:",
      "#\tpackages/ui/src/a.ts",
      "#\tpackages/ui/src/b.ts",
    );

    expect(cleanCommitMessage(text)).toBe(
      message("Merge remote-tracking branch 'origin/main' into fix/leftovers"),
    );
  });

  it("should_keep_a_message_without_conflicts_unchanged", () => {
    const text = message("fix: short", "", "Body.");

    expect(cleanCommitMessage(text)).toBe(text);
  });
});

describe("commit-msg hook", () => {
  it("should_be_installed_from_the_root_manifest", () => {
    const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

    expect(manifest["simple-git-hooks"]["commit-msg"]).toBe('node tooling/commit-msg.mjs "$1"');
  });

  it("should_exit_with_an_error_when_the_subject_is_too_long", () => {
    const result = runHook(commitFile(message(`fix(ui): ${words(SUBJECT_LIMIT)}`)));

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("Subject");
  });

  it("should_exit_cleanly_for_a_valid_message", () => {
    expect(runHook(commitFile(message("fix(ui): keep columns aligned"))).code).toBe(0);
  });

  it("should_rewrite_the_file_without_the_conflicts_block", () => {
    const path = commitFile(message("Merge branch 'main'", "", "# Conflicts:", "#\tpackage.json"));

    expect(runHook(path).code).toBe(0);
    expect(readFileSync(path, "utf8")).toBe(message("Merge branch 'main'"));
  });
});
