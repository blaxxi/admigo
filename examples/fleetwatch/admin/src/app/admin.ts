import { defu } from "defu";
import { createAdmin, resolveConfig } from "@admigo/core";
import type { ResourceDef } from "@admigo/core";
import { createGraphqlAdapter } from "@admigo/core/graphql";
import { formatIssue } from "@admigo/ui";
import { overrides, restOptions } from "../admin.config";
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

export const admin = createAdmin(config, {
  adapter: createGraphqlAdapter(config, {
    ...restOptions,
    headers: auth.headers,
    recover: auth.refresh,
  }),
  formatIssue,
});
