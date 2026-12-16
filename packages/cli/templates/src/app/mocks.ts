import { setupWorker } from "msw/browser";
import type { HttpHandler } from "msw";
import { mocks } from "../shared/api";

export async function startMocks() {
  const factories: Record<string, unknown> = mocks;
  const handlers = Object.entries(factories)
    .filter(([name, factory]) => name.endsWith("MockHandler") && typeof factory === "function")
    .map(([, factory]) => (factory as () => HttpHandler)());
  if (!handlers.length) throw new Error("Orval generated no MSW handlers");
  const worker = setupWorker(...handlers);
  await worker.start({
    serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    onUnhandledFrame: "bypass",
    quiet: true,
  });
}
