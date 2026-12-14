import { createAdmin, resolveConfig } from "@admigo/core";
import { createRestAdapter } from "@admigo/core/openapi";
import { formatIssue } from "@admigo/ui";
import { overrides, restOptions } from "../admin.config";
import { generated } from "../admin.generated";
import { devRequestHeaders } from "./dev-request";
import { auth, LUMEN_URL } from "./session";

const config = resolveConfig(generated, {
    ...overrides,
    dataSource: { baseUrl: `${LUMEN_URL}/api` },
});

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
