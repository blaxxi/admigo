import { defu } from "defu";
import { createAdmin, resolveConfig } from "@admigo/core";
import type { ResourceDef } from "@admigo/core";
import { createPostgrestAdapter } from "@admigo/core/postgrest";
import { createTenant, formatIssue } from "@admigo/ui";
import { overrides, restOptions, tenantScope } from "../admin.config";
import { generated } from "../admin.generated";
import { policy } from "../admin.policy";
import { auth } from "./session";

function runtimeResource({ source, ...resource }: ResourceDef & { source: string }): ResourceDef {
  if (!source) throw new Error("Missing source provenance");
  return resource;
}

const config = resolveConfig(
  { ...generated, resources: generated.resources.map(runtimeResource) },
  defu(overrides, policy),
);

export const tenant = createTenant({ resource: "organizations" });

interface RolePermission {
  readonly resource: string;
  readonly role: string;
  readonly can_create: boolean;
  readonly can_update: boolean;
  readonly can_delete: boolean;
}

function isRolePermission(value: unknown): value is RolePermission {
  if (typeof value !== "object" || value === null) return false;
  const text = (key: string) => typeof Reflect.get(value, key) === "string";
  const flag = (key: string) => typeof Reflect.get(value, key) === "boolean";
  return text("resource") && text("role") && ["can_create", "can_update", "can_delete"].every(flag);
}

const adapter = createPostgrestAdapter(config, {
  ...restOptions,
  headers: auth.headers,
  recover: auth.refresh,
  scope: { kind: "filter", ...tenantScope, value: tenant.value },
});
const permissionsRpc = config.operations.find((operation) => operation.id === "my_permissions");
let pendingPermissions: Promise<readonly RolePermission[]> | undefined;

function rolePermissions(): Promise<readonly RolePermission[]> {
  if (permissionsRpc === undefined || tenant.value() === "") return Promise.resolve([]);
  pendingPermissions ??= adapter
    .invoke(permissionsRpc, { body: {} })
    .then((rows) => (Array.isArray(rows) ? rows.filter(isRolePermission) : []))
    .finally(() => {
      pendingPermissions = undefined;
    });
  return pendingPermissions;
}

export const admin = createAdmin(config, {
  adapter,
  formatIssue,
  permissions: async (resource) => {
    const row = (await rolePermissions()).find((entry) => entry.resource === resource.name);
    if (row === undefined) return {};
    const reason = `Your ${row.role} role can’t change ${resource.label.toLocaleLowerCase()} here`;
    const verdict = (allowed: boolean) => (allowed ? true : { allowed, reason });
    return {
      create: verdict(row.can_create),
      update: verdict(row.can_update),
      delete: verdict(row.can_delete),
    };
  },
});
