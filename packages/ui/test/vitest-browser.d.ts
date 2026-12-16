import "vitest/browser";

declare module "vitest/browser" {
  interface BrowserCommands {
    emulateColorScheme(scheme: "light" | "dark"): Promise<void>;
    emulateReducedMotion(reducedMotion: "reduce" | "no-preference"): Promise<void>;
    emulatePrint(on: boolean): Promise<void>;
    emulateTouch(enabled: boolean): Promise<void>;
    stubBasemap(mode: "blank" | "offline" | "network"): Promise<void>;
  }
}
