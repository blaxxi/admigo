import type { DataAdapter, Permission, PermissionGrant } from "../adapter/types.js";
import type { ActionDef, ResourceDef } from "../model/index.js";
import type { CreateAdminOptions, ResourcePermissions } from "./types.js";

export type PermissionSource = (
  def: ResourceDef,
  opts: { readonly signal?: AbortSignal },
) => Promise<PermissionGrant>;

const OFFERED: Permission = { allowed: true };
const UNAVAILABLE: Permission = { allowed: false };

function verdict(offered: boolean, granted: boolean | Permission | undefined): Permission {
  if (!offered) return UNAVAILABLE;
  if (granted === undefined || granted === true) return OFFERED;
  if (granted === false) return UNAVAILABLE;
  if (granted.allowed) return OFFERED;
  return granted.reason === undefined ? UNAVAILABLE : { allowed: false, reason: granted.reason };
}

export function permissionSource(
  options: Pick<CreateAdminOptions, "permissions">,
  adapter: DataAdapter,
): PermissionSource {
  const configured = options.permissions;
  if (configured !== undefined) return async (def, opts) => configured(def, opts);
  const { permissions } = adapter;
  if (permissions !== undefined) return (def, opts) => permissions.call(adapter, def, opts);
  return () => Promise.resolve({});
}

export async function resolvePermissions(
  source: PermissionSource,
  def: ResourceDef,
  actions: readonly ActionDef[],
  opts: { readonly signal?: AbortSignal } = {},
): Promise<ResourcePermissions> {
  const grant = await source(def, opts);
  const { operations } = def;
  return {
    read: verdict(true, grant.read),
    create: verdict(operations.create, grant.create),
    update: verdict(operations.update, grant.update),
    delete: verdict(operations.delete, grant.delete),
    actions: Object.fromEntries(
      actions.map((action) => [
        action.operationId,
        verdict(true, grant.actions?.[action.operationId]),
      ]),
    ),
  };
}
