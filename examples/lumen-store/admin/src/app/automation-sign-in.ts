import { auth } from "./session";

const MISSING = "Set VITE_LUMEN_DEV_EMAIL and VITE_LUMEN_DEV_PASSWORD for automated sign-in.";

export async function signInForAutomation(): Promise<void> {
    const email = import.meta.env.VITE_LUMEN_DEV_EMAIL;
    const password = import.meta.env.VITE_LUMEN_DEV_PASSWORD;
    if (email === undefined || password === undefined) throw new Error(MISSING);
    if ((await auth.currentUser()) !== undefined) return;
    await auth.login({ kind: "password", identifier: email, password });
}
