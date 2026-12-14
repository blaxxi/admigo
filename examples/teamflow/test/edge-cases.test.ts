import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { api, org, setup, signedToken } from "./helpers.ts";

const { owner, viewer } = setup("fixtures.sql");

test("a full leap year returns every day and status bucket without truncation", async () => {
  const result = await api<{ day: string; status: string; task_count: number }[]>(
    viewer,
    "rpc/usage_aggregates",
    "POST",
    { p_organization_id: org, p_from: "2020-01-01", p_to: "2020-12-31" },
  );
  assert.equal(result.status, 200);
  assert.equal(result.data.length, 1830);
  assert.equal(new Set(result.data.map((row) => row.day)).size, 366);
  assert.ok(result.data.every((row) => row.task_count === 1));
  assert.equal(result.data.filter((row) => row.day === "2020-12-31").length, 5);
  assert.equal(
    (
      await api(viewer, "rpc/usage_aggregates", "POST", {
        p_organization_id: org,
        p_from: "2020-01-01",
        p_to: "2021-01-01",
      })
    ).status,
    400,
  );
  const boundary = await api<{ task_count: number }[]>(viewer, "rpc/usage_aggregates", "POST", {
    p_organization_id: org,
    p_from: "2020-12-31",
    p_to: "2020-12-31",
  });
  assert.equal(
    boundary.data.reduce((sum, row) => sum + row.task_count, 0),
    5,
  );
});

test("a matching but unconfirmed email cannot consume an invitation", async () => {
  const token = "teamflow-unconfirmed-email-invitation";
  const created = await api(owner, "invitations", "POST", {
    organization_id: org,
    email: "arjun.rao@harbor.test",
    role: "member",
    token_hash: createHash("sha256").update(token).digest("hex"),
    expires_at: "2099-01-01T00:00:00Z",
  });
  assert.equal(created.status, 201);
  const unconfirmed = signedToken({
    sub: "20000000-0000-4000-8000-000000000024",
    email: "arjun.rao@harbor.test",
    email_verified: true,
  });
  assert.equal(
    (await api(unconfirmed, "rpc/accept_invitation", "POST", { p_token: token })).status,
    403,
  );
  assert.equal(
    (await api(owner, `invitations?id=eq.${created.data[0]!.id}`)).data[0]!.status,
    "pending",
  );
  assert.deepEqual((await api(unconfirmed, `organizations?id=eq.${org}`)).data, []);
});
