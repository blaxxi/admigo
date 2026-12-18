import type { ConfigOverrides } from "@admigo/core";

export const policy = {
  resources: {
    activity_log: { hiddenFields: [] },
    comments: { hiddenFields: [] },
    invitations: { hiddenFields: [] },
    labels: { hiddenFields: [] },
    memberships: { hiddenFields: [] },
    monthly_usage: { hiddenFields: [] },
    organizations: { hiddenFields: [] },
    profiles: { hiddenFields: [] },
    projects: { hiddenFields: [] },
    subscriptions: { hiddenFields: [] },
    task_labels: { hiddenFields: [] },
    tasks: { hiddenFields: [] },
  },
  operations: {},
} satisfies ConfigOverrides;
