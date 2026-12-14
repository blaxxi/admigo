import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { auditRepository } from "./audit-public.mjs";

test("the full repository tree and history pass the public audit", (context) => {
  const result = auditRepository(fileURLToPath(new URL("..", import.meta.url)));
  assert.ok(result.commits > 0);
  assert.ok(result.blobs > 0);
  assert.deepEqual(result.findings, []);
  context.diagnostic(`${result.commits} commits, ${result.blobs} blobs, 0 findings`);
});
