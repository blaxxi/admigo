import { createChoiceAuth } from "./choice";
import { createGatewayAuth } from "./gateway";
import { createOidcAuth } from "./oidc";
import { createSessionAuth } from "./session";
import { createApiKeyAuth, createBasicAuth } from "./static";
import { createTokenAuth } from "./token";
import type { AuthChoice, AuthConfig, AuthMechanism } from "./types";

function createOne(config: AuthConfig): AuthMechanism {
  switch (config.kind) {
    case "session":
      return createSessionAuth(config);
    case "token":
      return createTokenAuth(config);
    case "basic":
      return createBasicAuth(config);
    case "apiKey":
      return createApiKeyAuth(config);
    case "oidc":
      return createOidcAuth(config);
    case "gateway":
      return createGatewayAuth(config);
  }
}

function isChoice(config: AuthConfig | AuthChoice): config is AuthChoice {
  return Array.isArray(config);
}

function withCredentials(mechanism: AuthMechanism): AuthMechanism {
  return { ...mechanism, credentials: mechanism.credentials ?? "same-origin" };
}

export function createAuth(config: AuthConfig | AuthChoice): AuthMechanism {
  if (!isChoice(config)) return withCredentials(createOne(config));
  return withCredentials(
    createChoiceAuth(config.map((item) => ("method" in item ? item : createOne(item)))),
  );
}
