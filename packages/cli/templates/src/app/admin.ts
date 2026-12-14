import { defu } from "defu";
import { createAdmin, resolveConfig } from "@admigo/core";
import type { ResourceDef } from "@admigo/core";
import { createRestAdapter } from "@admigo/core/openapi";
import { formatIssue } from "@admigo/ui";
import { installation, overrides, restOptions } from "../admin.config";
import { generated } from "../admin.generated";
import { policy } from "../admin.policy";
import { auth } from "./auth";
import { devRequestHeaders } from "./dev-request";

function runtimeResource({ source, ...resource }: ResourceDef & { source: string }): ResourceDef {
  if (!source) throw new Error("Missing source provenance");
  return resource;
}

const effective = defu(overrides, policy);
const config = resolveConfig(
  { ...generated, resources: generated.resources.map(runtimeResource) },
  {
    ...effective,
    dataSource: {
      ...effective.dataSource,
      baseUrl:
        import.meta.env.VITE_API_URL ||
        effective.dataSource?.baseUrl ||
        installation.source.baseUrl,
    },
  },
);

export const admin = createAdmin(config, {
  adapter: createRestAdapter(config, {
    ...restOptions,
    credentials: auth.credentials,
    headers: async () => ({ ...(await auth.headers?.()), ...devRequestHeaders() }),
    query: auth.query,
    recover: auth.refresh,
  }),
  formatIssue,
});
