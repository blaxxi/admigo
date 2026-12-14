import type { AuthMechanism } from "@admigo/ui";

async function configure(): Promise<never> {
  throw new Error("Connect your custom sign-in flow in src/app/auth.ts before making requests.");
}

export const auth: AuthMechanism = {
  method: { kind: "external" },
  login: configure,
  logout: configure,
  currentUser: async () => undefined,
  headers: configure,
  query: configure,
  refresh: configure,
};
