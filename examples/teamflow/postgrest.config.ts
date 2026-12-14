import type { PostgrestIntrospectionOptions } from "@admigo/core/postgrest";

export const teamflowPostgrestResources = {
  memberships: {
    foreignKeys: [
      { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
      { columns: ["user_id"], resource: "profiles", referencedColumns: ["id"] },
    ],
  },
  invitations: {
    foreignKeys: [
      { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
      { columns: ["invited_by"], resource: "profiles", referencedColumns: ["id"] },
      { columns: ["accepted_by"], resource: "profiles", referencedColumns: ["id"] },
    ],
  },
  projects: {
    foreignKeys: [
      { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
      {
        columns: ["organization_id", "lead_id"],
        resource: "memberships",
        referencedColumns: ["organization_id", "user_id"],
      },
    ],
  },
  tasks: {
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
  },
  labels: {
    foreignKeys: [
      { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
    ],
  },
  task_labels: {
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
  },
  comments: {
    foreignKeys: [
      {
        columns: ["organization_id", "task_id"],
        resource: "tasks",
        referencedColumns: ["organization_id", "id"],
      },
      { columns: ["author_id"], resource: "profiles", referencedColumns: ["id"] },
    ],
  },
  activity_log: {
    foreignKeys: [
      { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
      { columns: ["actor_id"], resource: "profiles", referencedColumns: ["id"] },
    ],
  },
  subscriptions: {
    foreignKeys: [
      { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
    ],
  },
  monthly_usage: {
    foreignKeys: [
      { columns: ["organization_id"], resource: "organizations", referencedColumns: ["id"] },
    ],
  },
} as const satisfies NonNullable<PostgrestIntrospectionOptions["resources"]>;
