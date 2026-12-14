import assert from "node:assert/strict";
import { test } from "node:test";
import {
  api,
  setup,
  restUrl,
  authUrl,
  login,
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

const { owner, member, viewer, outsider } = setup();

test("GoTrue authenticates seeded users and rejects incorrect passwords", async () => {
  const token = await login("maya.chen@northstar.test");
  const authenticated = await api(token, `profiles?id=eq.${ownerId}`);
  assert.equal(authenticated.status, 200);
  assert.equal(authenticated.data[0]!.id, ownerId);
  const response = await fetch(`${authUrl}/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "maya.chen@northstar.test", password: "wrong" }),
  });
  assert.equal(response.status, 400);
});

test("runner credentials identify each seeded organization role", async () => {
  for (const [token, id, organization, role] of [
    [owner, ownerId, org, "owner"],
    [member, memberId, org, "member"],
    [viewer, viewerId, org, "viewer"],
    [outsider, outsiderId, otherOrg, "owner"],
  ] as const) {
    const result = await api(
      token,
      `memberships?user_id=eq.${id}&organization_id=eq.${organization}`,
    );
    assert.equal(result.status, 200);
    assert.equal(result.data.length, 1);
    assert.equal(result.data[0]!.role, role);
  }
});

test("every tenant table isolates rows for every role", async () => {
  const tables = {
    organizations: 1,
    memberships: 12,
    invitations: 4,
    projects: 8,
    tasks: 600,
    labels: 6,
    task_labels: 600,
    comments: 1200,
    activity_log: 1800,
    subscriptions: 1,
    monthly_usage: 2,
  };
  for (const token of [owner, member, viewer]) {
    for (const [table, count] of Object.entries(tables)) {
      const result = await api(
        token,
        `${table}?select=${table === "organizations" ? "id" : "organization_id"}`,
      );
      assert.ok([200, 206].includes(result.status), `${table}: HTTP ${result.status}`);
      assert.equal(result.data.length, count, table);
      assert.equal(result.headers.get("content-range")?.split("/")[1], String(count), table);
      for (const row of result.data)
        assert.equal(table === "organizations" ? row.id : row.organization_id, org, table);
      const foreign = await api(
        token,
        `${table}?${table === "organizations" ? "id" : "organization_id"}=eq.${otherOrg}`,
      );
      assert.deepEqual(foreign.data, [], table);
    }
    const profiles = await api(token, "profiles");
    assert.equal(profiles.status, 200);
    assert.equal(profiles.data.length, 12);
    assert.ok(profiles.data.every((row) => Number(row.id.slice(-12)) <= 12));
  }
  const foreignTasks = await api(outsider, `tasks?id=eq.${task}`);
  assert.deepEqual(foreignTasks.data, []);
});

test("anonymous, expired, forged and seeder JWTs cannot access tenant data", async () => {
  assert.equal((await fetch(`${restUrl}/tasks`)).status, 401);
  assert.equal((await api(signedToken({ sub: ownerId, exp: 1 }), "tasks")).status, 401);
  assert.equal((await api(signedToken({ sub: ownerId }, "incorrect-secret"), "tasks")).status, 401);
  assert.equal(
    (await api(signedToken({ sub: ownerId, role: "service_role" }), "tasks")).status,
    403,
  );
  assert.equal((await api(signedToken({ sub: ownerId, aud: "wrong" }), "tasks")).status, 401);
});

test("viewers cannot write any tenant resources", async () => {
  for (const [table, patch] of Object.entries({
    organizations: { name: "Changed" },
    memberships: { role: "owner" },
    invitations: { status: "revoked" },
    projects: { name: "Changed" },
    tasks: { title: "Changed" },
    labels: { name: "Changed" },
    comments: { body: "Changed" },
    subscriptions: { plan: "business" },
    monthly_usage: { tasks_created: 0 },
    profiles: { name: "Changed" },
    activity_log: { action: "changed" },
  })) {
    const result = await api(viewer, table, "PATCH", patch);
    assert.ok(result.status === 403 || (result.status === 200 && result.data.length === 0), table);
  }
  assert.equal(
    (
      await api(viewer, "tasks", "POST", {
        organization_id: org,
        project_id: project,
        title: "Review access",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api(viewer, "comments", "POST", {
        organization_id: org,
        task_id: task,
        body: "Read only",
      })
    ).status,
    403,
  );
  assert.deepEqual((await api(viewer, `task_labels?organization_id=eq.${org}`, "DELETE")).data, []);
});

test("members write tasks and their own comments but cannot administer", async () => {
  const created = await api(member, "tasks", "POST", {
    organization_id: org,
    project_id: project,
    title: "Confirm release checklist",
    assignee_id: memberId,
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data[0]!.id;
  assert.equal((await api(member, `tasks?id=eq.${id}`, "PATCH", { priority: "high" })).status, 200);
  const comment = await api(member, "comments", "POST", {
    organization_id: org,
    task_id: id,
    body: "Checklist reviewed with **support**.",
  });
  assert.equal(comment.status, 201, JSON.stringify(comment.data));
  assert.equal(comment.data[0]!.author_id, memberId);
  const edited = await api(member, `comments?id=eq.${comment.data[0]!.id}`, "PATCH", {
    body: "Checklist approved.",
  });
  assert.equal(edited.status, 200);
  assert.ok(String(edited.data[0]!.updated_at) > String(comment.data[0]!.updated_at));
  assert.equal(
    (
      await api(member, "comments", "POST", {
        organization_id: org,
        task_id: id,
        author_id: ownerId,
        body: "Forged author",
      })
    ).status,
    403,
  );
  assert.deepEqual(
    (await api(member, `comments?author_id=eq.${ownerId}`, "PATCH", { body: "Edited" })).data,
    [],
  );
  for (const [table, patch] of Object.entries({
    memberships: { role: "owner" },
    invitations: { status: "revoked" },
    projects: { name: "Edited" },
    subscriptions: { plan: "business" },
  })) {
    const result = await api(member, `${table}?organization_id=eq.${org}`, "PATCH", patch);
    assert.ok(result.status === 403 || (result.status === 200 && result.data.length === 0), table);
  }
  assert.equal(
    (
      await api(member, `profiles?id=eq.${memberId}`, "PATCH", {
        locale: "pt-PT",
        phones: ["+351210555012"],
        socials: [{ network: "github", url: "https://github.com/leomartins" }],
      })
    ).status,
    200,
  );
  assert.deepEqual(
    (await api(member, `profiles?id=eq.${viewerId}`, "PATCH", { name: "Edited" })).data,
    [],
  );
  assert.equal(
    (await api(member, `profiles?id=eq.${memberId}`, "PATCH", { socials: [{ network: "github" }] }))
      .status,
    400,
  );
  assert.equal((await api(member, `tasks?id=eq.${id}`, "DELETE")).status, 200);
});

test("composite foreign keys reject cross-organization relationships", async () => {
  const foreignProject = "30000000-0000-4000-8000-000000000009";
  for (const patch of [
    { project_id: foreignProject },
    { assignee_id: outsiderId },
    { organization_id: otherOrg, project_id: foreignProject },
  ]) {
    const result = await api(member, `tasks?id=eq.${task}`, "PATCH", patch);
    assert.ok([400, 403, 409].includes(result.status), JSON.stringify(result));
  }
  assert.equal(
    (
      await api(member, "task_labels", "POST", {
        organization_id: org,
        task_id: task,
        label_id: "50000000-0000-4000-8000-000000000007",
      })
    ).status,
    409,
  );
  assert.equal(
    (await api(owner, `projects?id=eq.${project}`, "PATCH", { lead_id: outsiderId })).status,
    409,
  );
});

test("owners manage plans and memberships without changing other tenants", async () => {
  const updated = await api(owner, `subscriptions?organization_id=eq.${org}`, "PATCH", {
    plan: "business",
    seats: 30,
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data[0]!.seats, 30);
  assert.deepEqual(
    (await api(owner, `subscriptions?organization_id=eq.${otherOrg}`, "PATCH", { seats: 99 })).data,
    [],
  );
  const promoted = await api(
    owner,
    `memberships?organization_id=eq.${org}&user_id=eq.${viewerId}`,
    "PATCH",
    { role: "member" },
  );
  assert.equal(promoted.data[0]!.role, "member");
  assert.equal(
    (
      await api(owner, `memberships?organization_id=eq.${org}&user_id=eq.${viewerId}`, "PATCH", {
        role: "viewer",
      })
    ).status,
    200,
  );
  assert.equal(
    (await api(owner, `memberships?organization_id=eq.${org}&user_id=eq.${ownerId}`, "DELETE"))
      .status,
    400,
  );
  assert.equal(
    (
      await api(owner, "activity_log", "POST", {
        organization_id: org,
        actor_id: ownerId,
        action: "forged",
        payload: {},
      })
    ).status,
    403,
  );
  assert.equal(
    (await api(owner, `monthly_usage?organization_id=eq.${org}`, "PATCH", { tasks_created: 0 }))
      .status,
    403,
  );
});

test("only owners manage organizations, projects and labels", async () => {
  for (const token of [owner, member, viewer, outsider]) {
    const allowed = token === owner;
    const organization = await api(token, `organizations?id=eq.${org}`, "PATCH", {
      name: "Northstar Design",
    });
    assert.equal(organization.status, 200);
    assert.equal(organization.data.length, allowed ? 1 : 0);
    for (const [table, body] of [
      ["projects", { organization_id: org, name: "Access review", lead_id: ownerId }],
      ["labels", { organization_id: org, name: "Access review", color: "#123456" }],
    ] as const) {
      const created = await api(token, table, "POST", body);
      assert.equal(created.status, allowed ? 201 : 403, JSON.stringify(created.data));
      if (!allowed) continue;
      const path = `${table}?id=eq.${created.data[0]!.id}`;
      for (const denied of [member, viewer, outsider]) {
        const updated = await api(denied, path, "PATCH", { name: "Unauthorized" });
        assert.equal(updated.status, 200);
        assert.deepEqual(updated.data, []);
        const deleted = await api(denied, path, "DELETE");
        assert.equal(deleted.status, 200);
        assert.deepEqual(deleted.data, []);
      }
      const updated = await api(owner, path, "PATCH", { name: "Reviewed" });
      assert.equal(updated.status, 200);
      assert.equal(updated.data[0]!.name, "Reviewed");
      const deleted = await api(owner, path, "DELETE");
      assert.equal(deleted.status, 200);
      assert.equal(deleted.data.length, 1);
      assert.deepEqual((await api(owner, path)).data, []);
    }
  }
});

test("task labels and comment moderation respect role and authorship", async () => {
  const created = await api(member, "tasks", "POST", {
    organization_id: org,
    project_id: project,
    title: "Check label and comment permissions",
  });
  assert.equal(created.status, 201);
  const taskId = created.data[0]!.id;
  const label = {
    organization_id: org,
    task_id: taskId,
    label_id: "50000000-0000-4000-8000-000000000001",
  };
  for (const token of [viewer, outsider]) {
    assert.equal((await api(token, "task_labels", "POST", label)).status, 403);
  }
  for (const token of [owner, member]) {
    assert.equal((await api(token, "task_labels", "POST", label)).status, 201);
    for (const denied of [viewer, outsider]) {
      const result = await api(denied, `task_labels?task_id=eq.${taskId}`, "DELETE");
      assert.equal(result.status, 200);
      assert.deepEqual(result.data, []);
    }
    const removed = await api(token, `task_labels?task_id=eq.${taskId}`, "DELETE");
    assert.equal(removed.status, 200);
    assert.equal(removed.data.length, 1);
  }
  const comment = await api(member, "comments", "POST", {
    organization_id: org,
    task_id: taskId,
    body: "Ready for owner review",
  });
  assert.equal(comment.status, 201);
  const path = `comments?id=eq.${comment.data[0]!.id}`;
  for (const denied of [viewer, outsider]) {
    assert.deepEqual((await api(denied, path, "PATCH", { body: "Unauthorized" })).data, []);
    assert.deepEqual((await api(denied, path, "DELETE")).data, []);
  }
  const moderated = await api(owner, path, "PATCH", { body: "Reviewed by owner" });
  assert.equal(moderated.status, 200);
  assert.equal(moderated.data[0]!.body, "Reviewed by owner");
  assert.equal((await api(owner, path, "DELETE")).data.length, 1);
  const ownerComment = await api(owner, "comments", "POST", {
    organization_id: org,
    task_id: taskId,
    body: "Owner review complete",
  });
  assert.equal(ownerComment.status, 201);
  assert.deepEqual(
    (await api(member, `comments?id=eq.${ownerComment.data[0]!.id}`, "DELETE")).data,
    [],
  );
  for (const denied of [viewer, outsider]) {
    assert.deepEqual((await api(denied, `tasks?id=eq.${taskId}`, "DELETE")).data, []);
  }
  assert.equal((await api(owner, `tasks?id=eq.${taskId}`, "DELETE")).data.length, 1);
});

test("seat changes and concurrent joins cannot exceed capacity", async () => {
  assert.equal(
    (await api(owner, `subscriptions?organization_id=eq.${org}`, "PATCH", { seats: 11 })).status,
    400,
  );
  assert.equal(
    (await api(owner, `subscriptions?organization_id=eq.${org}`, "PATCH", { seats: 13 })).status,
    200,
  );
  const joins = await Promise.all(
    [outsiderId, "20000000-0000-4000-8000-000000000014"].map((user_id) =>
      api(owner, "memberships", "POST", { organization_id: org, user_id, role: "member" }),
    ),
  );
  assert.deepEqual(joins.map((result) => result.status).sort(), [201, 400]);
  assert.equal((await api(owner, `memberships?organization_id=eq.${org}`)).data.length, 13);
  const joined = joins.find((result) => result.status === 201)!.data[0]!;
  assert.equal(
    (
      await api(
        owner,
        `memberships?organization_id=eq.${org}&user_id=eq.${joined.user_id}`,
        "DELETE",
      )
    ).status,
    200,
  );
  assert.equal(
    (await api(owner, `subscriptions?organization_id=eq.${org}`, "PATCH", { seats: 20 })).status,
    200,
  );
});

test("concurrent demotions always retain an owner", async () => {
  assert.equal(
    (
      await api(owner, `memberships?organization_id=eq.${org}&user_id=eq.${memberId}`, "PATCH", {
        role: "owner",
      })
    ).status,
    200,
  );
  const results = await Promise.all(
    [ownerId, memberId].map((userId) =>
      api(owner, `memberships?organization_id=eq.${org}&user_id=eq.${userId}`, "PATCH", {
        role: "member",
      }),
    ),
  );
  assert.equal(
    results.filter((result) => result.status === 200 && result.data.length === 1).length,
    1,
  );
  const owners = await api(member, `memberships?organization_id=eq.${org}&role=eq.owner`);
  assert.equal(owners.data.length, 1);
  if (owners.data[0]!.user_id === memberId) {
    assert.equal(
      (
        await api(member, `memberships?organization_id=eq.${org}&user_id=eq.${ownerId}`, "PATCH", {
          role: "owner",
        })
      ).status,
      200,
    );
  }
  assert.equal(
    (
      await api(owner, `memberships?organization_id=eq.${org}&user_id=eq.${memberId}`, "PATCH", {
        role: "member",
      })
    ).status,
    200,
  );
});
