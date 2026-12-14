import { createHttp, userSource } from "./http";
import { unsupportedInput } from "./password";
import type { AuthMechanism, GatewayAuthConfig, RequestValues } from "./types";

const NOTHING: RequestValues = {};

export function createGatewayAuth(config: GatewayAuthConfig): AuthMechanism {
  const http = createHttp(config.baseUrl, config.fetch, { credentials: "include" });
  const source = userSource(config.me);
  return {
    method: {
      kind: "external",
      ...(config.signOutUrl === undefined ? {} : { signOutUrl: config.signOutUrl }),
      ...(config.label === undefined ? {} : { label: config.label }),
      ...(config.ended === undefined ? {} : { ended: config.ended }),
    },
    credentials: "include",
    login: (input) => Promise.reject(unsupportedInput(input)),
    logout: () => Promise.resolve(),
    currentUser: () => http.user(source),
    headers: () => Promise.resolve(NOTHING),
    query: () => Promise.resolve(NOTHING),
    refresh: () => Promise.resolve(false),
  };
}
