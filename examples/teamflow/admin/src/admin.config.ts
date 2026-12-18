import { createQuery, defineConfig } from "@admigo/core";
import type { PostgrestAdapterOptions } from "@admigo/core/postgrest";

const PER_PAGE = 50;
const page = { kind: "offset", page: 1, perPage: PER_PAGE } as const;
const people = { type: "relation", relation: { resource: "profiles", kind: "belongsTo" } } as const;
const tenantColumn = "organization_id";
const hidden = [tenantColumn];
const created = { label: "Created", readOnly: true } as const;
const readOnly = { create: false, update: false, delete: false } as const;
const fixed = { create: false, delete: false } as const;
const updated = { label: "Updated", readOnly: true } as const;

function choice(labels: Readonly<Record<string, string>>) {
  return { type: "enum", enumValues: Object.keys(labels), enumLabels: labels } as const;
}

const taskStatus = choice({
  backlog: "Backlog",
  todo: "To do",
  in_progress: "In progress",
  review: "In review",
  done: "Done",
});
const priority = choice({ low: "Low", medium: "Medium", high: "High", urgent: "Urgent" });
const role = choice({ owner: "Owner", member: "Member", viewer: "Viewer" });
const taskColumns = [
  "title",
  "status",
  "priority",
  "assignee_id",
  "labels",
  "project_id",
  "due_on",
];
const newestFirst = [{ field: "created_at", dir: "desc" }] as const;
const open = {
  field: "status",
  op: "in",
  value: ["backlog", "todo", "in_progress", "review"],
} as const;

const labels = {
  type: "list",
  label: "Labels",
  nullable: false,
  readOnly: true,
  required: false,
  sortable: false,
  filterOps: ["hasAny", "hasAll", "hasNone"],
  items: {
    name: "label",
    type: "object",
    label: "Label",
    nullable: false,
    readOnly: true,
    required: false,
    fields: [
      { name: "id", type: "string", label: "Id", nullable: false, readOnly: true, required: true },
      {
        name: "name",
        type: "string",
        label: "Name",
        nullable: false,
        readOnly: true,
        required: true,
      },
    ],
  },
} as const;

const scoped = [
  "tasks",
  "projects",
  "memberships",
  "invitations",
  "labels",
  "task_labels",
  "comments",
  "activity_log",
  "monthly_usage",
] as const;

export const tenantScope = {
  field: tenantColumn,
  resources: {
    organizations: null,
    profiles: { through: "memberships" as const },
    ...Object.fromEntries(scoped.map((name) => [name, tenantColumn])),
  },
  rpc: {
    usage_aggregates: "p_organization_id",
    create_invitation: "p_organization_id",
    transition_task_status: "p_organization_id",
    bulk_move_tasks: "p_organization_id",
    my_permissions: "p_organization_id",
    organization_usage: null,
  },
};

export const restOptions = {
  aggregates: true,
  resources: {
    activity_log: {
      primaryKey: ["id"],
      foreignKeys: [
        { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
        { columns: ["actor_id"], resource: "profiles", referencedColumns: ["id"] },
      ],
      jsonFields: ["payload"],
    },
    comments: {
      primaryKey: ["id"],
      foreignKeys: [
        {
          columns: ["organization_id", "task_id"],
          resource: "tasks",
          referencedColumns: ["organization_id", "id"],
        },
        { columns: ["author_id"], resource: "profiles", referencedColumns: ["id"] },
      ],
      jsonFields: [],
    },
    invitations: {
      primaryKey: ["id"],
      foreignKeys: [
        { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
        { columns: ["invited_by"], resource: "profiles", referencedColumns: ["id"] },
        { columns: ["accepted_by"], resource: "profiles", referencedColumns: ["id"] },
      ],
      jsonFields: [],
    },
    labels: {
      primaryKey: ["id"],
      foreignKeys: [
        { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
      ],
      jsonFields: [],
    },
    memberships: {
      primaryKey: ["organization_id", "user_id"],
      foreignKeys: [
        { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
        { columns: ["user_id"], resource: "profiles", referencedColumns: ["id"] },
      ],
      jsonFields: [],
    },
    monthly_usage: {
      primaryKey: ["organization_id", "month"],
      foreignKeys: [
        { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
      ],
      jsonFields: [],
    },
    organizations: { primaryKey: ["id"], foreignKeys: [], jsonFields: [] },
    profiles: { primaryKey: ["id"], foreignKeys: [], jsonFields: ["socials"] },
    projects: {
      primaryKey: ["id"],
      foreignKeys: [
        { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
        {
          columns: ["organization_id", "lead_id"],
          resource: "memberships",
          referencedColumns: ["organization_id", "user_id"],
        },
      ],
      jsonFields: [],
    },
    subscriptions: {
      primaryKey: ["organization_id"],
      foreignKeys: [
        { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
      ],
      jsonFields: [],
    },
    task_labels: {
      primaryKey: ["task_id", "label_id"],
      foreignKeys: [
        {
          columns: ["organization_id", "task_id"],
          resource: "tasks",
          referencedColumns: ["organization_id", "id"],
        },
        {
          columns: ["organization_id", "label_id"],
          resource: "labels",
          referencedColumns: ["organization_id", "id"],
        },
      ],
      jsonFields: [],
    },
    tasks: {
      select: "*,labels:task_labels(...labels(id,name))",
      primaryKey: ["id"],
      foreignKeys: [
        {
          columns: ["organization_id", "project_id"],
          resource: "projects",
          referencedColumns: ["organization_id", "id"],
        },
        {
          columns: ["organization_id", "assignee_id"],
          resource: "memberships",
          referencedColumns: ["organization_id", "user_id"],
        },
        { columns: ["created_by"], resource: "profiles", referencedColumns: ["id"] },
      ],
      jsonFields: [],
    },
  },
} as const satisfies PostgrestAdapterOptions;

export const overrides = defineConfig({
  order: [
    "tasks",
    "projects",
    "memberships",
    "invitations",
    "labels",
    "comments",
    "activity_log",
    "organizations",
    "profiles",
    "subscriptions",
    "monthly_usage",
  ],
  resources: {
    tasks: {
      hiddenFields: hidden,
      relations: {
        task_labels_task_id: { hidden: true },
        labels_via_task_labels: { hidden: true },
      },
      globalSearch: { title: "title" },
      writes: {
        transitions: [
          {
            field: "status",
            operation: "transition_task_status",
            input: { id: "p_task_id", value: "p_status" },
            bulk: {
              operation: "bulk_move_tasks",
              input: { ids: "p_task_ids", value: "p_to_status", from: "p_from_status" },
            },
          },
        ],
      },
      fields: {
        id: { label: "Task" },
        status: taskStatus,
        priority,
        project_id: { label: "Project" },
        assignee_id: { ...people, label: "Assignee" },
        due_on: { label: "Due" },
        estimate: { label: "Estimate (hours)" },
        created_by: { label: "Created by", readOnly: true },
        created_at: created,
        updated_at: updated,
        completed_at: { label: "Completed", readOnly: true },
        labels,
      },
      views: [
        {
          id: "all",
          resource: "tasks",
          name: "All",
          scope: "global",
          isDefault: true,
          columns: taskColumns,
          query: createQuery({ sort: newestFirst, page }),
        },
        {
          id: "open",
          resource: "tasks",
          name: "Open",
          scope: "global",
          columns: taskColumns,
          query: createQuery({ filters: [open], sort: [{ field: "due_on", dir: "asc" }], page }),
        },
        {
          id: "urgent",
          resource: "tasks",
          name: "Urgent",
          scope: "global",
          columns: taskColumns,
          query: createQuery({
            filters: [open, { field: "priority", op: "in", value: ["high", "urgent"] }],
            sort: [{ field: "due_on", dir: "asc" }],
            page,
          }),
        },
        {
          id: "review",
          resource: "tasks",
          name: "In review",
          scope: "global",
          columns: taskColumns,
          query: createQuery({
            filters: [{ field: "status", op: "eq", value: "review" }],
            sort: [{ field: "updated_at", dir: "desc" }],
            page,
          }),
        },
      ],
    },
    projects: {
      globalSearch: { title: "name" },
      hiddenFields: hidden,
      fields: {
        id: { label: "Project" },
        status: choice({ planned: "Planned", active: "Active", paused: "Paused", done: "Done" }),
        lead_id: { ...people, label: "Lead" },
        starts_on: { label: "Starts" },
        ends_on: { label: "Ends" },
        created_at: created,
      },
    },
    memberships: {
      label: "Members",
      hiddenFields: hidden,
      fields: {
        user_id: { label: "Member" },
        role,
        created_at: { label: "Joined", readOnly: true },
      },
      views: [
        {
          id: "all",
          resource: "memberships",
          name: "All",
          scope: "global",
          isDefault: true,
          columns: ["user_id", "role", "created_at"],
          query: createQuery({ sort: [{ field: "created_at", dir: "asc" }], page }),
        },
      ],
    },
    invitations: {
      hiddenFields: [...hidden, "token_hash"],
      writes: {
        create: {
          operation: "create_invitation",
          input: { email: "p_email", role: "p_role", expires_at: "p_expires_at" },
        },
      },
      globalSearch: { title: "email" },
      views: [
        {
          id: "all",
          resource: "invitations",
          name: "All",
          scope: "global",
          isDefault: true,
          columns: ["email", "role", "status", "invited_by", "expires_at", "created_at"],
          query: createQuery({ sort: [{ field: "created_at", dir: "desc" }], page }),
        },
        {
          id: "pending",
          resource: "invitations",
          name: "Pending",
          scope: "global",
          columns: ["email", "role", "status", "invited_by", "expires_at", "created_at"],
          query: createQuery({
            filters: [{ field: "status", op: "eq", value: "pending" }],
            sort: [{ field: "expires_at", dir: "asc" }],
            page,
          }),
        },
      ],
      fields: {
        email: { type: "email" },
        role: { ...role, default: "viewer" },
        status: {
          ...choice({
            pending: "Pending",
            accepted: "Accepted",
            revoked: "Revoked",
            expired: "Expired",
          }),
          readOnly: true,
        },
        expires_at: { label: "Expires", required: false, secondary: "{expires_at|relative}" },
        invited_by: { label: "Invited by", readOnly: true },
        accepted_by: { label: "Accepted by", readOnly: true },
        accepted_at: { label: "Accepted", readOnly: true },
        created_at: { label: "Sent", readOnly: true },
      },
    },
    labels: {
      globalSearch: { title: "name" },
      hiddenFields: hidden,
      relations: { task_labels_label_id: { hidden: true } },
      views: [
        {
          id: "all",
          resource: "labels",
          name: "All",
          scope: "global",
          isDefault: true,
          columns: ["name"],
          query: createQuery({ sort: [{ field: "name", dir: "asc" }], page }),
        },
      ],
      fields: { color: { type: "string" } },
    },
    comments: {
      hiddenFields: hidden,
      fields: {
        task_id: { label: "Task" },
        author_id: { label: "Author", readOnly: true },
        body: { label: "Comment" },
        created_at: { label: "Posted", readOnly: true },
        updated_at: updated,
      },
    },
    activity_log: {
      label: "Activity",
      operations: readOnly,
      hiddenFields: hidden,
      fields: {
        id: { label: "Event" },
        actor_id: { label: "Actor" },
        action: {
          label: "Action",
          ...choice({
            "tasks.insert": "Created a task",
            "tasks.update": "Edited a task",
            "tasks.delete": "Deleted a task",
            "task.status_changed": "Moved a task",
            "comments.insert": "Commented",
            "comments.update": "Edited a comment",
            "comments.delete": "Deleted a comment",
            "projects.insert": "Created a project",
            "projects.update": "Edited a project",
            "projects.delete": "Deleted a project",
            "memberships.insert": "Added a member",
            "memberships.update": "Changed a role",
            "memberships.delete": "Removed a member",
            "invitations.insert": "Sent an invitation",
            "invitations.update": "Updated an invitation",
            "invitations.delete": "Deleted an invitation",
            "subscriptions.update": "Changed the plan",
          }),
        },
        payload: { label: "Details" },
        created_at: { label: "When", readOnly: true },
      },
      views: [
        {
          id: "all",
          resource: "activity_log",
          name: "All",
          scope: "global",
          isDefault: true,
          query: createQuery({ sort: [{ field: "created_at", dir: "desc" }], page }),
        },
      ],
    },
    organizations: {
      operations: fixed,
      fields: { created_at: created },
    },
    profiles: {
      label: "People",
      globalSearch: { title: "name" },
      operations: fixed,
      fields: {
        avatar_url: { type: "image", label: "Avatar" },
        socials: {
          type: "list",
          label: "Socials",
          items: {
            name: "social",
            type: "object",
            label: "Social",
            nullable: false,
            readOnly: false,
            required: false,
            fields: [
              {
                name: "network",
                type: "enum",
                label: "Network",
                enumValues: ["linkedin", "github", "x"],
                enumLabels: { linkedin: "LinkedIn", github: "GitHub", x: "X" },
                nullable: false,
                readOnly: false,
                required: true,
              },
              {
                name: "url",
                type: "url",
                label: "URL",
                nullable: false,
                readOnly: false,
                required: true,
              },
            ],
          },
        },
        created_at: { label: "Joined", readOnly: true },
      },
    },
    subscriptions: {
      label: "Plan",
      operations: fixed,
      fields: {
        organization_id: {
          label: "Organization",
          type: "relation",
          relation: { resource: "organizations", kind: "belongsTo" },
        },
        plan: choice({ free: "Free", team: "Team", business: "Business" }),
        created_at: { label: "Started", readOnly: true },
      },
      views: [
        {
          id: "all",
          resource: "subscriptions",
          name: "All",
          scope: "global",
          isDefault: true,
          columns: ["organization_id", "plan", "seats", "created_at"],
          query: createQuery({ page }),
        },
      ],
    },
    monthly_usage: {
      label: "Usage",
      operations: readOnly,
      hiddenFields: hidden,
      fields: {
        month: { label: "Month" },
        tasks_created: { label: "Tasks created" },
        comments_created: { label: "Comments" },
        transitions: { label: "Status changes" },
      },
    },
    task_labels: {
      operations: { list: false, get: false, update: false },
    },
  },
});

export const installation = {
  version: 1,
  source: {
    kind: "postgrest",
    input: "packages/core/test/fixtures/teamflow.postgrest.json",
    baseUrl: "/rest",
    recipe: "./examples/teamflow/admin/scripts/recipe.ts",
  },
  directory: "examples/teamflow/admin",
  workspace: "member",
  audience: "Teamflow members managing projects, tasks and invitations",
  auth: "bearer",
  tenancy: "Each organization sees only its own rows, scoped by organization_id",
  sensitiveFields: ["password", "password_hash", "token", "secret", "api_key"],
  dangerousActions: "confirm",
  environment: "development",
  liveRead: false,
  defaults: {
    url: "http://localhost:5174",
    deploy: "Static hosting with the existing auth domain",
    languages: ["en"],
    currency: "USD",
    timezone: "UTC",
    look: "switch",
    favicons: "off",
    resources: [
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
    ],
    dataSize: "Server pagination; 25 rows per page",
  },
  starHintShown: false,
};
