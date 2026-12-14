import type { BrowserCommand } from "vitest/node";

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
