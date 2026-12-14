import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SUBJECT_LIMIT = 50;
const BODY_LIMIT = 72;
const TYPES = [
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
];
const CONVENTIONAL = new RegExp(`^(?:${TYPES.join("|")})(?:\\([a-z0-9][a-z0-9-]*\\))?!?: \\S`);
const MERGE = /^Merge /;
const SCISSORS = /^# -+ >8 -+$/;
const TRAILER = /^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+: \S/;

function contentLines(text) {
  const lines = text.split("\n");
  const scissors = lines.findIndex((line) => SCISSORS.test(line));
  return (scissors === -1 ? lines : lines.slice(0, scissors)).filter(
    (line) => !line.startsWith("#"),
  );
}

export function cleanCommitMessage(text) {
  const lines = text.split("\n");
  const start = lines.indexOf("# Conflicts:");
  if (start === -1) return text;
  let end = start + 1;
  while (end < lines.length && lines[end].startsWith("#")) end += 1;
  const kept = [...lines.slice(0, start), ...lines.slice(end)];
  return `${kept.join("\n").trimEnd()}\n`;
}

export function checkCommitMessage(text) {
  const lines = contentLines(text);
  while (lines.length > 0 && lines.at(-1).trim() === "") lines.pop();
  const [subject = "", second, ...body] = lines;
  if (subject.trim() === "") return ["Commit message is empty."];
  const problems = [];
  const merge = MERGE.test(subject);
  if (!merge && subject.length > SUBJECT_LIMIT)
    problems.push(`Subject is ${subject.length} characters; the limit is ${SUBJECT_LIMIT}.`);
  if (!merge && !CONVENTIONAL.test(subject))
    problems.push(`Subject must read "type(scope): summary" with a type of ${TYPES.join(", ")}.`);
  if (second !== undefined && second.trim() !== "")
    problems.push("Leave one blank line between the subject and the body.");
  for (const line of body) {
    if (TRAILER.test(line)) problems.push(`Remove the trailer "${line}".`);
    else if (line.length > BODY_LIMIT)
      problems.push(
        `Body line is ${line.length} characters; the limit is ${BODY_LIMIT}: "${line}".`,
      );
  }
  return problems;
}

function main(path) {
  const original = readFileSync(path, "utf8");
  const cleaned = cleanCommitMessage(original);
  if (cleaned !== original) writeFileSync(path, cleaned);
  const problems = checkCommitMessage(cleaned);
  if (problems.length === 0) return 0;
  for (const problem of problems) process.stderr.write(`commit-msg: ${problem}\n`);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv[2]);
