import type { AuthMechanism } from "@admigo/ui";

const MISSING = "Set VITE_TEAMFLOW_DEV_EMAIL and VITE_TEAMFLOW_DEV_PASSWORD for automated sign-in.";

export async function signInForAutomation(
  auth: AuthMechanism,
  email: string | undefined,
  password: string | undefined,
): Promise<void> {
  if (email === undefined || password === undefined) throw new Error(MISSING);
  const current = await auth.currentUser().catch(() => undefined);
  if (current?.email === email) return;
  if (current !== undefined) await auth.logout();
  await auth.login({ kind: "password", identifier: email, password });
}
