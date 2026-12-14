import { beforeAll, beforeEach } from "vitest";
import { commands } from "vitest/browser";

beforeAll(async () => {
  await import("../packages/ui/src/shared/i18n/locales/en/admigo");
});

beforeEach(async () => {
  await commands.emulateColorScheme("light");
  await commands.emulateReducedMotion("reduce");
  globalThis.document.documentElement.style.setProperty("--admigo-duration-fast", "0ms");
});
