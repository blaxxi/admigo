import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  api,
  setup,
  restUrl,
  memberId,
  org,
  otherOrg,
  outsiderId,
  ownerId,
  project,
  signedToken,
  task,
  viewerId,
} from "./helpers.ts";
import type { Row } from "./helpers.ts";

const { owner, member, viewer, outsider } = setup();

async function invitation(name: string, overrides: Record<string, unknown> = {}) {
  const token = `teamflow-integration-invitation-${name}-secret`;
  const body = {
    organization_id: org,
    email: "sofia.reyes@harbor.test",
    role: "member",
    token_hash: createHash("sha256").update(token).digest("hex"),
    expires_at: "2099-01-01T00:00:00Z",
    ...overrides,
  };
  const result = await api(owner, "invitations", "POST", body);
  assert.equal(result.status, 201, JSON.stringify(result.data));
  return { token, row: result.data[0]!, body };
}

async function newTask(token = member) {
  const result = await api(token, "tasks", "POST", {
    organization_id: org,
    project_id: project,
    title: "Verify the release handoff",
  });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  return result.data[0]!;
}

test("dashboard counts match seeded tasks by UTC creation day and current status", async () => {
  for (const token of [owner, member, viewer]) {
    const result = await api<{ day: string; status: string; task_count: number }[]>(
      token,
      "rpc/usage_aggregates",
      "POST",
      { p_organization_id: org, p_from: "2026-10-01", p_to: "2026-11-30" },
    );
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(
      result.data.reduce((total, row) => total + row.task_count, 0),
      600,
    );
    for (const status of ["backlog", "todo", "in_progress", "review", "done"]) {
      assert.equal(
        result.data
          .filter((row) => row.status === status)
          .reduce((total, row) => total + row.task_count, 0),
        120,
      );
    }
    assert.equal(
      result.data
        .filter((row) => row.day === "2026-10-01")
        .reduce((total, row) => total + row.task_count, 0),
      10,
    );
  }
  assert.equal(
    (
      await api(outsider, "rpc/usage_aggregates", "POST", {
        p_organization_id: org,
        p_from: "2026-10-01",
        p_to: "2026-11-30",
      })
    ).status,
    403,
  );
  for (const dates of [
    { p_from: "2026-12-01", p_to: "2026-10-01" },
    { p_from: "2020-01-01", p_to: "2026-10-01" },
    { p_from: null, p_to: "2026-10-01" },
  ]) {
    assert.equal(
      (await api(owner, "rpc/usage_aggregates", "POST", { p_organization_id: org, ...dates }))
        .status,
      400,
    );
  }
  assert.deepEqual(
    (
      await api(owner, "rpc/usage_aggregates", "POST", {
        p_organization_id: org,
        p_from: "2020-01-01",
        p_to: "2020-01-01",
      })
    ).data,
    [],
  );
});

test("viewers can accept another organization's invitation without elevating their original role", async () => {
  const token = "teamflow-viewer-cross-organization-invitation";
  const created = await api(outsider, "invitations", "POST", {
    organization_id: otherOrg,
    email: "amara.okafor@northstar.test",
    role: "member",
    token_hash: createHash("sha256").update(token).digest("hex"),
    expires_at: "2099-01-01T00:00:00Z",
  });
  assert.equal(created.status, 201);
  assert.equal(
    (await api(viewer, "rpc/accept_invitation", "POST", { p_token: token })).status,
    200,
  );
  assert.equal(
    (await api(viewer, `memberships?organization_id=eq.${org}&user_id=eq.${viewerId}`)).data[0]!
      .role,
    "viewer",
  );
  assert.deepEqual(
    (await api(viewer, `tasks?id=eq.${task}`, "PATCH", { title: "Unwanted change" })).data,
    [],
  );
  const foreignTask = await api(viewer, "tasks", "POST", {
    organization_id: otherOrg,
    project_id: "30000000-0000-4000-8000-000000000009",
    title: "Review partner onboarding",
  });
  assert.equal(foreignTask.status, 201);
  assert.equal((await api(viewer, `tasks?id=eq.${foreignTask.data[0]!.id}`, "DELETE")).status, 200);
  assert.equal(
    (
      await api(
        outsider,
        `memberships?organization_id=eq.${otherOrg}&user_id=eq.${viewerId}`,
        "DELETE",
      )
    ).status,
    200,
  );
});

test("only owners issue invitations and acceptance binds to the confirmed auth email", async () => {
  const invite = await invitation("accept");
  for (const token of [member, viewer, outsider]) {
    assert.equal(
      (
        await api(token, "invitations", "POST", {
          ...invite.body,
          email: "another@northstar.test",
          token_hash: "a".repeat(64),
        })
      ).status,
      403,
    );
  }
  assert.equal(
    (await api(member, "rpc/accept_invitation", "POST", { p_token: invite.token })).status,
    403,
  );
  const forgedEmail = signedToken({ sub: memberId, email: "sofia.reyes@harbor.test" });
  assert.equal(
    (await api(forgedEmail, "rpc/accept_invitation", "POST", { p_token: invite.token })).status,
    403,
  );
  assert.equal(
    (
      await api(outsider, "rpc/accept_invitation", "POST", {
        p_token: "wrong-token-with-more-than-thirty-two-characters",
      })
    ).status,
    404,
  );
  assert.equal(
    (await api(owner, `invitations?id=eq.${invite.row.id}`, "PATCH", { status: "accepted" }))
      .status,
    400,
  );
  const result = await api<Row>(outsider, "rpc/accept_invitation", "POST", {
    p_token: invite.token,
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.status, "accepted");
  assert.equal(result.data.accepted_by, outsiderId);
  assert.equal((await api(outsider, `organizations?id=eq.${org}`)).data.length, 1);
  const membership = await api(
    outsider,
    `memberships?organization_id=eq.${org}&user_id=eq.${outsiderId}`,
  );
  assert.equal(membership.data[0]!.role, "member");
  assert.equal(
    (await api(outsider, "rpc/accept_invitation", "POST", { p_token: invite.token })).status,
    409,
  );
  assert.equal(
    (await api(owner, `memberships?organization_id=eq.${org}&user_id=eq.${outsiderId}`, "DELETE"))
      .status,
    200,
  );
  assert.deepEqual((await api(outsider, `tasks?id=eq.${task}`)).data, []);
});

test("expired and revoked invitations cannot add membership or be reopened", async () => {
  const expired = await invitation("expired", { expires_at: "2020-01-01T00:00:00Z" });
  const result = await api<Row>(outsider, "rpc/accept_invitation", "POST", {
    p_token: expired.token,
  });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.status, "expired");
  assert.equal(
    (await api(owner, `invitations?id=eq.${expired.row.id}`)).data[0]!.status,
    "expired",
  );
  assert.equal(
    (await api(outsider, "rpc/accept_invitation", "POST", { p_token: expired.token })).status,
    409,
  );
  const revoked = await invitation("revoked");
  assert.equal(
    (await api(owner, `invitations?id=eq.${revoked.row.id}`, "PATCH", { status: "revoked" }))
      .status,
    200,
  );
  assert.equal(
    (await api(outsider, "rpc/accept_invitation", "POST", { p_token: revoked.token })).status,
    409,
  );
  assert.equal(
    (await api(owner, `invitations?id=eq.${revoked.row.id}`, "PATCH", { status: "pending" }))
      .status,
    400,
  );
  assert.deepEqual((await api(outsider, `organizations?id=eq.${org}`)).data, []);
});

test("acceptance preserves existing roles and enforces seat capacity atomically", async () => {
  const existing = await invitation("existing", {
    email: "leo.martins@northstar.test",
    role: "viewer",
  });
  assert.equal(
    (await api(member, "rpc/accept_invitation", "POST", { p_token: existing.token })).status,
    200,
  );
  assert.equal(
    (await api(member, `memberships?organization_id=eq.${org}&user_id=eq.${memberId}`)).data[0]!
      .role,
    "member",
  );
  const full = await invitation("capacity");
  assert.equal(
    (await api(owner, `subscriptions?organization_id=eq.${org}`, "PATCH", { seats: 12 })).status,
    200,
  );
  assert.equal(
    (await api(outsider, "rpc/accept_invitation", "POST", { p_token: full.token })).status,
    400,
  );
  assert.equal((await api(owner, `invitations?id=eq.${full.row.id}`)).data[0]!.status, "pending");
  assert.equal(
    (await api(owner, `subscriptions?organization_id=eq.${org}`, "PATCH", { seats: 20 })).status,
    200,
  );
  const accepted = await Promise.all(
    [1, 2].map(() => api(outsider, "rpc/accept_invitation", "POST", { p_token: full.token })),
  );
  assert.deepEqual(accepted.map((result) => result.status).sort(), [200, 409]);
  assert.equal(
    (await api(owner, `memberships?organization_id=eq.${org}&user_id=eq.${outsiderId}`)).data
      .length,
    1,
  );
  assert.equal(
    (await api(owner, `memberships?organization_id=eq.${org}&user_id=eq.${outsiderId}`, "DELETE"))
      .status,
    200,
  );
});

test("transitions enforce the graph, optimistic status checks, activity and usage", async () => {
  const row = await newTask();
  const month = new Date().toISOString().slice(0, 7) + "-01";
  const usagePath = `monthly_usage?organization_id=eq.${org}&month=eq.${month}`;
  const beforeUsage = (await api(member, usagePath)).data[0]!;
  for (const [from, to] of [
    ["backlog", "todo"],
    ["todo", "in_progress"],
    ["in_progress", "review"],
    ["review", "done"],
    ["done", "todo"],
    ["todo", "backlog"],
  ]) {
    const result = await api<Row>(member, "rpc/transition_task_status", "POST", {
      p_task_id: row.id,
      p_status: to,
      p_expected_status: from,
    });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.status, to);
  }
  const activity = await api(
    member,
    `activity_log?payload->>task_id=eq.${row.id}&action=eq.task.status_changed&order=id`,
  );
  assert.equal(activity.data.length, 6);
  assert.ok(activity.data.every((entry) => entry.actor_id === memberId));
  assert.deepEqual(activity.data[0]!.payload, { task_id: row.id, from: "backlog", to: "todo" });
  assert.equal(
    (await api(member, usagePath)).data[0]!.transitions,
    Number(beforeUsage.transitions) + 6,
  );
  assert.equal(
    (
      await api(member, "rpc/transition_task_status", "POST", {
        p_task_id: row.id,
        p_status: "done",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await api(member, "rpc/transition_task_status", "POST", {
        p_task_id: row.id,
        p_status: "todo",
        p_expected_status: "review",
      })
    ).status,
    409,
  );
  assert.equal(
    (await api(member, `tasks?id=eq.${row.id}`, "PATCH", { status: "done" })).status,
    400,
  );
  assert.equal(
    (
      await api(member, "tasks", "POST", {
        organization_id: org,
        project_id: project,
        title: "Skip workflow",
        status: "done",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await api(viewer, "rpc/transition_task_status", "POST", {
        p_task_id: row.id,
        p_status: "todo",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api(outsider, "rpc/transition_task_status", "POST", {
        p_task_id: row.id,
        p_status: "todo",
      })
    ).status,
    404,
  );
  assert.equal(
    (await api(member, `activity_log?payload->>task_id=eq.${row.id}&action=eq.task.status_changed`))
      .data.length,
    6,
  );
});

test("concurrent transitions detect stale state and audit exactly once", async () => {
  const row = await newTask();
  const results = await Promise.all(
    [1, 2].map(() =>
      api(member, "rpc/transition_task_status", "POST", {
        p_task_id: row.id,
        p_status: "todo",
        p_expected_status: "backlog",
      }),
    ),
  );
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal(
    (await api(member, `activity_log?payload->>task_id=eq.${row.id}&action=eq.task.status_changed`))
      .data.length,
    1,
  );
});

test("owners and members enforce every allowed and rejected status pair", async () => {
  const statuses = ["backlog", "todo", "in_progress", "review", "done"];
  const allowed = new Set([
    "backlog:todo",
    "todo:backlog",
    "todo:in_progress",
    "in_progress:todo",
    "in_progress:review",
    "review:in_progress",
    "review:done",
    "done:todo",
  ]);
  for (const token of [owner, member]) {
    for (const [index, from] of statuses.entries()) {
      for (const to of statuses) {
        const row = await newTask(token);
        for (const status of statuses.slice(1, index + 1)) {
          const prepared = await api(token, "rpc/transition_task_status", "POST", {
            p_task_id: row.id,
            p_status: status,
          });
          assert.equal(prepared.status, 200);
        }
        const result = await api<Row>(token, "rpc/transition_task_status", "POST", {
          p_task_id: row.id,
          p_status: to,
          p_expected_status: from,
        });
        const valid = allowed.has(`${from}:${to}`);
        assert.equal(result.status, valid ? 200 : from === to ? 409 : 400, `${from} -> ${to}`);
        assert.equal(
          (await api(token, `tasks?id=eq.${row.id}`)).data[0]!.status,
          valid ? to : from,
        );
      }
    }
  }
});

test("usage counts creations and transitions without subtracting deletions", async () => {
  const day = new Date().toISOString().slice(0, 10);
  const month = day.slice(0, 7) + "-01";
  const usagePath = `monthly_usage?organization_id=eq.${org}&month=eq.${month}`;
  const before = (await api(member, usagePath)).data[0]!;
  const aggregate = () =>
    api<{ day: string; status: string; task_count: number }[]>(
      viewer,
      "rpc/usage_aggregates",
      "POST",
      { p_organization_id: org, p_from: day, p_to: day },
    );
  const initial = await aggregate();
  assert.equal(initial.status, 200);
  const count = (rows: typeof initial.data, status: string) =>
    rows.find((row) => row.status === status)?.task_count ?? 0;
  const row = await newTask();
  const comment = await api(member, "comments", "POST", {
    organization_id: org,
    task_id: row.id,
    body: "Count this creation once",
  });
  assert.equal(comment.status, 201);
  const created = await aggregate();
  assert.equal(count(created.data, "backlog"), count(initial.data, "backlog") + 1);
  assert.equal(
    (
      await api(member, "rpc/transition_task_status", "POST", {
        p_task_id: row.id,
        p_status: "todo",
        p_expected_status: "backlog",
      })
    ).status,
    200,
  );
  const moved = await aggregate();
  assert.equal(count(moved.data, "backlog"), count(initial.data, "backlog"));
  assert.equal(count(moved.data, "todo"), count(initial.data, "todo") + 1);
  assert.equal(
    (await api(member, `comments?id=eq.${comment.data[0]!.id}`, "DELETE")).data.length,
    1,
  );
  assert.equal((await api(member, `tasks?id=eq.${row.id}`, "DELETE")).data.length, 1);
  const after = (await api(viewer, usagePath)).data[0]!;
  assert.equal(after.tasks_created, Number(before.tasks_created) + 1);
  assert.equal(after.comments_created, Number(before.comments_created) + 1);
  assert.equal(after.transitions, Number(before.transitions) + 1);
  assert.deepEqual((await aggregate()).data, initial.data);
});

test("bulk moves validate every selected task and roll back all changes on failure", async () => {
  const first = await newTask();
  const second = await newTask();
  const month = new Date().toISOString().slice(0, 7) + "-01";
  const usagePath = `monthly_usage?organization_id=eq.${org}&month=eq.${month}`;
  const before = (await api(member, usagePath)).data[0]!;
  const move = (ids: (string | null)[], from = "backlog", to = "todo", token = member) =>
    api(token, "rpc/bulk_move_tasks", "POST", {
      p_task_ids: ids,
      p_from_status: from,
      p_to_status: to,
    });
  assert.equal((await move([first.id, "40000000-0000-4000-8000-000000000601"])).status, 404);
  assert.equal((await move([first.id, "40000000-0000-4000-8000-999999999999"])).status, 404);
  assert.equal((await move([first.id, second.id], "backlog", "done")).status, 400);
  assert.equal((await move([first.id, second.id], "todo", "in_progress")).status, 409);
  assert.equal((await move([first.id], "backlog", "todo", viewer)).status, 403);
  assert.equal((await move([first.id], "backlog", "todo", outsider)).status, 404);
  for (const ids of [[], [first.id, first.id], [null], Array<string>(101).fill(first.id)]) {
    assert.equal((await move(ids)).status, 400);
  }
  assert.equal((await api(member, `tasks?id=eq.${first.id}`)).data[0]!.status, "backlog");
  assert.equal((await api(member, `tasks?id=eq.${second.id}`)).data[0]!.status, "backlog");
  assert.equal((await api(member, usagePath)).data[0]!.transitions, before.transitions);
  assert.equal(
    (
      await api(
        member,
        `activity_log?payload->>task_id=eq.${first.id}&action=eq.task.status_changed`,
      )
    ).data.length,
    0,
  );
  const moved = await move([second.id, first.id]);
  assert.equal(moved.status, 200, JSON.stringify(moved.data));
  assert.equal(moved.data.length, 2);
  assert.ok(moved.data.every((row) => row.status === "todo"));
  assert.deepEqual(moved.data.map((row) => row.id).sort(), [first.id, second.id].sort());
  assert.equal((await api(member, usagePath)).data[0]!.transitions, Number(before.transitions) + 2);
  assert.equal(
    (
      await api(owner, "rpc/transition_task_status", "POST", {
        p_task_id: second.id,
        p_status: "in_progress",
        p_expected_status: "todo",
      })
    ).status,
    200,
  );
  const beforeFailure = (await api(member, usagePath)).data[0]!;
  assert.equal((await move([first.id, second.id], "todo", "in_progress")).status, 409);
  assert.equal((await api(member, `tasks?id=eq.${first.id}`)).data[0]!.status, "todo");
  assert.equal((await api(member, `tasks?id=eq.${second.id}`)).data[0]!.status, "in_progress");
  assert.equal((await api(member, usagePath)).data[0]!.transitions, beforeFailure.transitions);
  assert.equal(
    (
      await api(
        member,
        `activity_log?payload->>task_id=eq.${first.id}&action=eq.task.status_changed`,
      )
    ).data.length,
    1,
  );
  assert.equal(
    (await api(owner, `subscriptions?organization_id=eq.${otherOrg}`, "PATCH", { plan: "free" }))
      .data.length,
    0,
  );
});

test("the API exposes only tenant tables and the intended RPCs", async () => {
  const response = await fetch(`${restUrl}/`, {
    headers: { Authorization: `Bearer ${owner}` },
  });
  assert.equal(response.status, 200);
  const spec = (await response.json()) as {
    paths: Record<string, unknown>;
    definitions: Record<string, unknown>;
  };
  assert.deepEqual(
    Object.keys(spec.paths)
      .filter((path) => path.startsWith("/rpc/"))
      .sort(),
    [
      "/rpc/accept_invitation",
      "/rpc/bulk_move_tasks",
      "/rpc/create_invitation",
      "/rpc/my_permissions",
      "/rpc/organization_usage",
      "/rpc/transition_task_status",
      "/rpc/usage_aggregates",
    ],
  );
  assert.equal(Object.keys(spec.definitions).length, 12);
  assert.equal((await api(owner, "rpc/has_role", "POST", { org_id: org })).status, 404);
  assert.equal((await api(owner, "users")).status, 404);
  assert.equal(
    (
      await api(
        signedToken({ sub: ownerId, role: "service_role" }),
        "rpc/accept_invitation",
        "POST",
        { p_token: "unavailable" },
      )
    ).status,
    403,
  );
});
