import { createAdmin, resolveConfig } from "@admigo/core";
import { createGraphqlAdapter } from "@admigo/core/graphql";
import { formatIssue } from "@admigo/ui";
import { overrides } from "../admin.config";
import { generated } from "../admin.generated";
import { auth } from "./session";

const config = resolveConfig(generated.config, overrides);

export const admin = createAdmin(config, {
  adapter: createGraphqlAdapter(config, {
    metadata: generated.metadata,
    issues: generated.issues,
    headers: auth.headers,
    recover: auth.refresh,
  }),
  formatIssue,
});
