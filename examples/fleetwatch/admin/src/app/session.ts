import { createAuth } from "@admigo/ui";
import type { AuthMechanism } from "@admigo/ui";

const ISSUER = import.meta.env.VITE_FLEETWATCH_ISSUER ?? "http://localhost:8082/realms/fleetwatch";

const keycloak = createAuth({
  kind: "oidc",
  issuer: ISSUER,
  clientId: "fleetwatch-web",
  scope: "openid profile email",
  provider: "Keycloak",
  storage: "session",
  endSession: true,
});

async function sessionAuth(): Promise<AuthMechanism> {
  if (import.meta.env.DEV && import.meta.env.VITE_FLEETWATCH_AUTO_SIGN_IN === "true") {
    const { signInForAutomation } = await import("./automation-sign-in");
    return signInForAutomation().catch((error: unknown) => {
      console.warn("Automatic sign-in failed; showing the sign-in screen.", error);
      return keycloak;
    });
  }
  return keycloak;
}

export const auth = await sessionAuth();
