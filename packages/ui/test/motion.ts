import { commands } from "vitest/browser";

export async function allowMotion(): Promise<void> {
  document.documentElement.style.removeProperty("--admigo-duration-fast");
  await commands.emulateReducedMotion("no-preference");
}
