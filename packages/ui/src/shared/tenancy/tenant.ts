import { storedSetting } from "@/shared/lib";

export interface Tenant {
  readonly resource: string;
  readonly value: () => string;
  readonly current: () => string | undefined;
  readonly select: (id: string) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export interface TenantConfig {
  readonly resource: string;
  readonly key?: string;
}

const PREFIX = "admigo:tenant:";

function isChosen(value: string): value is string {
  return value !== "";
}

export function createTenant(config: TenantConfig): Tenant {
  const setting = storedSetting(`${PREFIX}${config.key ?? config.resource}`, isChosen);
  return {
    resource: config.resource,
    value: () => setting.read() ?? "",
    current: setting.read,
    select: setting.write,
    subscribe: setting.subscribe,
  };
}
