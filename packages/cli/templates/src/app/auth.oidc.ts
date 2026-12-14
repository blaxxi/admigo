import { createAuth } from "@admigo/ui";
import { devFetch } from "./dev-request";

export const auth = createAuth({
  kind: "oidc",
  issuer: "https://identity.example.com",
  clientId: "admin",
  fetch: devFetch,
});
