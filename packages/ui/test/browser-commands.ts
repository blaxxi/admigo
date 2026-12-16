import type { BrowserCommand, BrowserCommandContext } from "vitest/node";

export const emulateColorScheme: BrowserCommand<["light" | "dark"]> = async (context, scheme) => {
  if (context.provider.name !== "playwright") {
    throw new Error(`emulateColorScheme needs Playwright, got ${context.provider.name}`);
  }
  await context.page.emulateMedia({ colorScheme: scheme });
};

export const emulateReducedMotion: BrowserCommand<["reduce" | "no-preference"]> = async (
  context,
  reducedMotion,
) => {
  if (context.provider.name !== "playwright") {
    throw new Error(`emulateReducedMotion needs Playwright, got ${context.provider.name}`);
  }
  await context.page.emulateMedia({ reducedMotion });
};

export const emulatePrint: BrowserCommand<[boolean]> = async (context, on) => {
  if (context.provider.name !== "playwright") {
    throw new Error(`emulatePrint needs Playwright, got ${context.provider.name}`);
  }
  await context.page.emulateMedia({ media: on ? "print" : null });
};

type Page = BrowserCommandContext["page"];
type TouchSession = Awaited<ReturnType<BrowserCommandContext["context"]["newCDPSession"]>>;

const touchSessions = new WeakMap<Page, TouchSession>();

export const emulateTouch: BrowserCommand<[boolean]> = async (context, enabled) => {
  if (context.provider.name !== "playwright") {
    throw new Error(`emulateTouch needs Playwright, got ${context.provider.name}`);
  }
  const open = touchSessions.get(context.page);
  if (!enabled) {
    touchSessions.delete(context.page);
    await open?.detach();
    return;
  }
  const session = open ?? (await context.context.newCDPSession(context.page));
  touchSessions.set(context.page, session);
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
};

const BASEMAP = "https://tiles.openfreemap.org/**";
const BLANK_STYLE = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {},
  layers: [],
};

export const stubBasemap: BrowserCommand<["blank" | "offline" | "network"]> = async (
  context,
  mode,
) => {
  if (context.provider.name !== "playwright") {
    throw new Error(`stubBasemap needs Playwright, got ${context.provider.name}`);
  }
  await context.page.unroute(BASEMAP);
  if (mode === "network") return;
  await context.page.route(BASEMAP, (route) => {
    if (mode === "offline") return route.abort();
    return route.request().url().includes("/styles/")
      ? route.fulfill({ json: BLANK_STYLE })
      : route.fulfill({ body: "" });
  });
};
