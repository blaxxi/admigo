import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { api, login, org, otherOrg, outsiderId, ownerId, project, setup } from "./helpers.ts";
import { sql } from "../tooling/stack.ts";
import type { Row } from "./helpers.ts";

const { owner, member, viewer, outsider } = setup();

const DAY_MS = 24 * 60 * 60 * 1000;
const INVITEE = "sofia.reyes@harbor.test";

interface IssuedInvitation {
  readonly invitation: Row;
  readonly token: string;
}

function invite(token: string, body: Record<string, unknown> = {}) {
  return api<IssuedInvitation>(token, "rpc/create_invitation", "POST", {
    p_organization_id: org,
    p_email: INVITEE,
    p_role: "member",
    ...body,
  });
}

test("owners issue invitations whose token is shown once and stored only as a hash", async () => {
  const before = Date.now();
  const issued = await invite(owner, { p_email: " Sofia.Reyes@Harbor.test " });
  assert.equal(issued.status, 200, JSON.stringify(issued.data));
  const { invitation, token } = issued.data;
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(invitation.email, INVITEE);
  assert.equal(invitation.role, "member");
  assert.equal(invitation.status, "pending");
  assert.equal(invitation.invited_by, ownerId);
  assert.equal(invitation.organization_id, org);
  assert.equal("token_hash" in invitation, false);
  const expires = Date.parse(String(invitation.expires_at));
  assert.ok(expires >= before + 7 * DAY_MS - 60_000 && expires <= Date.now() + 7 * DAY_MS);
  const stored = await api(owner, `invitations?id=eq.${invitation.id}&select=token_hash`);
  assert.equal(stored.data[0]!.token_hash, createHash("sha256").update(token).digest("hex"));

  const accepted = await api<Row>(outsider, "rpc/accept_invitation", "POST", { p_token: token });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
  assert.equal(accepted.data.accepted_by, outsiderId);
  assert.equal(
    (await api(owner, `memberships?organization_id=eq.${org}&user_id=eq.${outsiderId}`, "DELETE"))
      .status,
    200,
  );
});

test("invitation issuing rejects other roles, tenants and invalid input", async () => {
  for (const token of [member, viewer, outsider])
    assert.equal((await invite(token, { p_email: "new.person@northstar.test" })).status, 403);
  assert.equal(
    (await invite(owner, { p_organization_id: otherOrg, p_email: "x@harbor.test" })).status,
    403,
  );
  for (const body of [
    { p_email: "not-an-email" },
    { p_email: "new.person@northstar.test", p_role: "admin" },
    { p_email: "new.person@northstar.test", p_expires_at: "2020-01-01T00:00:00Z" },
    { p_email: "new.person@northstar.test", p_expires_at: "2099-01-01T00:00:00Z" },
  ])
    assert.equal((await invite(owner, body)).status, 400, JSON.stringify(body));

  const first = await invite(owner, { p_email: "repeat.person@northstar.test" });
  assert.equal(first.status, 200);
  assert.equal((await invite(owner, { p_email: "repeat.person@northstar.test" })).status, 409);
  const other = await invite(owner, { p_email: "other.person@northstar.test", p_role: "viewer" });
  assert.notEqual(other.data.token, first.data.token);
  assert.equal(other.data.invitation.role, "viewer");
});

async function newTask(title: string) {
  const created = await api(member, "tasks", "POST", {
    organization_id: org,
    project_id: project,
    title,
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  return created.data[0]!;
}

async function move(id: unknown, status: string) {
  const moved = await api<Row>(member, "rpc/transition_task_status", "POST", {
    p_task_id: id,
    p_status: status,
  });
  assert.equal(moved.status, 200, JSON.stringify(moved.data));
  return moved.data;
}

test("tasks record when they were completed and clear it when reopened", async () => {
  const row = await newTask("Confirm the completion timestamp");
  assert.equal(row.completed_at, null);
  for (const status of ["todo", "in_progress", "review"])
    assert.equal((await move(row.id, status)).completed_at, null);
  const before = Date.now();
  const done = await move(row.id, "done");
  const completed = Date.parse(String(done.completed_at));
  assert.ok(completed >= before - 5_000 && completed <= Date.now() + 5_000);
  const edited = await api(member, `tasks?id=eq.${row.id}`, "PATCH", { title: "Renamed" });
  assert.equal(edited.data[0]!.completed_at, done.completed_at);
  assert.equal((await move(row.id, "todo")).completed_at, null);

  assert.equal(
    (await api(member, `tasks?id=eq.${row.id}`, "PATCH", { completed_at: done.completed_at }))
      .status,
    403,
  );
  assert.equal(
    (
      await api(member, "tasks", "POST", {
        organization_id: org,
        project_id: project,
        title: "Backdated",
        completed_at: "2026-01-01T00:00:00Z",
      })
    ).status,
    403,
  );
});

test("the seed stamps every done task with its last move to done", () => {
  assert.equal(
    sql("select count(*) from public.tasks where (status = 'done') <> (completed_at is not null);"),
    "0",
  );
  assert.equal(
    sql(`with finished as (
        select payload ->> 'task_id' as id, max(created_at) as at from public.activity_log
        where action = 'task.status_changed' and payload ->> 'to' = 'done' group by 1)
      select count(*) from public.tasks t left join finished f on f.id = t.id::text
      where t.status = 'done' and t.organization_id <> all(array[
        '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002']::uuid[])
      and t.completed_at is distinct from f.at;`),
    "0",
  );
  assert.notEqual(sql("select count(*) from public.tasks where status = 'done';"), "0");
});

test("the seed reads like real teams rather than generated rows", () => {
  const value = (query: string) => Number(sql(query));
  assert.equal(sql("select count(distinct phones[1]) = count(*) from public.profiles;"), "t");
  assert.ok(value("select count(distinct left(phones[1], 4)) from public.profiles;") >= 4);
  assert.ok(
    value(`select count(*) from (select (right(phones[1], 4)::integer - lag(right(phones[1], 4)::integer)
      over (order by id)) as step from public.profiles) steps where abs(step) = 1;`) < 10,
  );
  assert.ok(
    value(`select count(distinct item ->> 'network') from public.profiles,
      jsonb_array_elements(socials) item;`) >= 3,
  );
  assert.ok(value("select count(distinct ends_on - starts_on) from public.projects;") >= 10);
  assert.ok(value("select count(distinct starts_on) from public.projects;") >= 20);
  assert.equal(
    value("select count(*) from public.invitations where expires_at > now() + interval '1 year';"),
    0,
  );
  assert.equal(
    value("select count(*) from public.tasks where description ilike '%behaviour%';"),
    0,
  );
  assert.equal(
    value(`select count(*) from public.profiles, unnest(phones) phone
      where phone like '+1%' and substr(phone, 6, 3) = '555';`),
    0,
  );
  assert.equal(sql("select count(distinct created_at) = count(*) from public.profiles;"), "t");
  assert.equal(sql("select count(distinct created_at) = count(*) from public.organizations;"), "t");
  assert.equal(sql("select count(distinct created_at) = count(*) from public.memberships;"), "t");
  assert.ok(
    value("select count(distinct split_part(email, '@', 1)) from public.invitations;") >= 15,
  );
  assert.ok(value("select count(distinct created_at) from public.invitations;") >= 20);
  assert.equal(
    value(`select count(*) from public.invitations
      where expires_at - created_at not between interval '3 days' and interval '30 days';`),
    0,
  );
});

test("task moves accept the organization that scopes the request", async () => {
  const first = await newTask("Scope the single move");
  const second = await newTask("Scope the bulk move");
  const scoped = await api<Row>(member, "rpc/transition_task_status", "POST", {
    p_task_id: first.id,
    p_status: "todo",
    p_organization_id: org,
  });
  assert.equal(scoped.status, 200, JSON.stringify(scoped.data));
  assert.equal(scoped.data.status, "todo");
  const foreign = await api(member, "rpc/transition_task_status", "POST", {
    p_task_id: first.id,
    p_status: "in_progress",
    p_organization_id: otherOrg,
  });
  assert.equal(foreign.status, 404);

  const moved = await api<Row[]>(member, "rpc/bulk_move_tasks", "POST", {
    p_task_ids: [second.id],
    p_from_status: "backlog",
    p_to_status: "todo",
    p_organization_id: org,
  });
  assert.equal(moved.status, 200, JSON.stringify(moved.data));
  assert.equal(moved.data[0]!.status, "todo");
  assert.equal(
    (
      await api(member, "rpc/bulk_move_tasks", "POST", {
        p_task_ids: [first.id, second.id],
        p_from_status: "todo",
        p_to_status: "in_progress",
        p_organization_id: otherOrg,
      })
    ).status,
    404,
  );
  const after = await api(member, `tasks?id=in.(${first.id},${second.id})&select=status`);
  assert.deepEqual(
    after.data.map((row) => row.status),
    ["todo", "todo"],
  );
});

interface UsageRow {
  readonly organization_id: string;
  readonly name: string;
  readonly role: string;
  readonly plan: string;
  readonly seats: number;
  readonly members: number;
  readonly month: string;
  readonly tasks_created: number;
  readonly comments_created: number;
  readonly transitions: number;
}

test("usage lists every organization the caller belongs to with its plan and seats", async () => {
  const lucia = await login("lucia.moreno@cedar.test");
  const usage = await api<UsageRow[]>(lucia, "rpc/organization_usage", "POST", {
    p_month: "2026-11-09",
  });
  assert.equal(usage.status, 200, JSON.stringify(usage.data));
  assert.deepEqual(
    usage.data.map((row) => [row.name, row.role]),
    [
      ["Cedar Learning", "owner"],
      ["Fieldwork Energy", "viewer"],
      ["Juniper Health", "member"],
    ],
  );
  for (const row of usage.data) {
    assert.equal(row.month, "2026-11-01");
    const scope = `organization_id=eq.${row.organization_id}`;
    const monthly = await api(lucia, `monthly_usage?${scope}&month=eq.2026-11-01`);
    assert.equal(row.tasks_created, monthly.data[0]!.tasks_created);
    assert.equal(row.comments_created, monthly.data[0]!.comments_created);
    assert.equal(row.transitions, monthly.data[0]!.transitions);
    const plan = await api(lucia, `subscriptions?${scope}`);
    assert.equal(row.plan, plan.data[0]!.plan);
    assert.equal(row.seats, plan.data[0]!.seats);
    assert.equal(row.members, (await api(lucia, `memberships?${scope}`)).data.length);
  }
  const quiet = await api<UsageRow[]>(lucia, "rpc/organization_usage", "POST", {
    p_month: "2020-01-01",
  });
  assert.ok(quiet.data.every((row) => row.tasks_created === 0 && row.transitions === 0));
  assert.equal(quiet.data.length, 3);

  const own = await api<UsageRow[]>(owner, "rpc/organization_usage", "POST", {});
  assert.equal(own.status, 200);
  assert.deepEqual(
    own.data.map((row) => row.organization_id),
    [org],
  );
  assert.equal(own.data[0]!.month, `${new Date().toISOString().slice(0, 7)}-01`);
});

interface PermissionRow {
  readonly organization_id: string;
  readonly role: string;
  readonly resource: string;
  readonly can_create: boolean;
  readonly can_update: boolean;
  readonly can_delete: boolean;
}

const RESOURCES = [
  "activity_log",
  "comments",
  "invitations",
  "labels",
  "memberships",
  "monthly_usage",
  "organizations",
  "profiles",
  "projects",
  "subscriptions",
  "task_labels",
  "tasks",
];

async function permissions(
  token: string,
  body: Record<string, unknown> = { p_organization_id: org },
) {
  const result = await api<PermissionRow[]>(token, "rpc/my_permissions", "POST", body);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.data;
}

function granted(rows: readonly PermissionRow[]) {
  return rows.flatMap((row) =>
    (["create", "update", "delete"] as const)
      .filter((action) => row[`can_${action}`])
      .map((action) => `${row.resource}.${action}`),
  );
}

test("permissions describe what each role may change in an organization", async () => {
  const viewing = await permissions(viewer);
  assert.deepEqual(
    viewing.map((row) => row.resource),
    RESOURCES,
  );
  assert.ok(viewing.every((row) => row.role === "viewer" && row.organization_id === org));
  assert.deepEqual(granted(viewing), []);
  assert.deepEqual(granted(await permissions(member)), [
    "comments.create",
    "comments.update",
    "comments.delete",
    "profiles.update",
    "task_labels.create",
    "task_labels.delete",
    "tasks.create",
    "tasks.update",
    "tasks.delete",
  ]);
  const owning = await permissions(owner);
  assert.deepEqual(granted(owning), [
    "comments.create",
    "comments.update",
    "comments.delete",
    "invitations.create",
    "invitations.update",
    "invitations.delete",
    "labels.create",
    "labels.update",
    "labels.delete",
    "memberships.create",
    "memberships.update",
    "memberships.delete",
    "organizations.update",
    "profiles.update",
    "projects.create",
    "projects.update",
    "projects.delete",
    "subscriptions.update",
    "task_labels.create",
    "task_labels.delete",
    "tasks.create",
    "tasks.update",
    "tasks.delete",
  ]);
  const privileges = { create: "INSERT", update: "UPDATE", delete: "DELETE" } as const;
  for (const permission of granted(owning)) {
    const [resource, action] = permission.split(".") as [string, keyof typeof privileges];
    assert.equal(
      sql(
        `select ${action === "delete" ? "has_table_privilege" : "has_any_column_privilege"}('authenticated', 'public.${resource}', '${privileges[action]}');`,
      ),
      "t",
      permission,
    );
  }

  assert.deepEqual(await permissions(outsider), []);
  assert.deepEqual(
    [...new Set((await permissions(owner, {})).map((row) => row.organization_id))],
    [org],
  );
  const lucia = await permissions(await login("lucia.moreno@cedar.test"), {});
  assert.equal(lucia.length, 3 * RESOURCES.length);
  assert.deepEqual([...new Set(lucia.map((row) => row.role))].sort(), [
    "member",
    "owner",
    "viewer",
  ]);
});

test("aggregates group, sum and bucket rows on the server under a time limit", async () => {
  const scope = `organization_id=eq.${org}`;
  const where = `organization_id = '${org}'`;
  const byStatus = await api<{ status: string; count: number }[]>(
    viewer,
    `tasks?${scope}&select=status,count()&order=status`,
  );
  assert.ok(byStatus.status < 300, JSON.stringify(byStatus.data));
  assert.equal(
    byStatus.data.map((row) => `${row.status}:${row.count}`).join(","),
    sql(
      `select string_agg(status || ':' || n, ',' order by status) from (select status, count(*) n from public.tasks where ${where} group by status) s;`,
    ),
  );
  const points = await api<{ value: number }[]>(
    viewer,
    `tasks?${scope}&select=value:estimate.sum()`,
  );
  assert.equal(
    points.data[0]!.value,
    Number(sql(`select sum(estimate) from public.tasks where ${where};`)),
  );
  const daily = await api<{ day: string; value: number }[]>(
    viewer,
    `tasks?${scope}&status=eq.done&select=day:completed_at::date,value:count()`,
  );
  assert.ok(daily.status < 300, JSON.stringify(daily.data));
  assert.equal(
    daily.data.length,
    Number(
      sql(
        `select count(distinct completed_at::date) from public.tasks where ${where} and status = 'done';`,
      ),
    ),
  );
  assert.equal(
    daily.data.reduce((sum, row) => sum + row.value, 0),
    Number(sql(`select count(*) from public.tasks where ${where} and status = 'done';`)),
  );
  assert.ok(daily.data.every((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.day)));
  assert.equal((await api(outsider, `tasks?${scope}&select=count()`)).data[0]!.count, 0);
  assert.equal(
    sql(
      "select setting from pg_db_role_setting s join pg_roles r on r.oid = s.setrole, unnest(s.setconfig) setting where r.rolname = 'authenticated';",
    ),
    "statement_timeout=8s",
  );
});
