import type { Admin } from "@admigo/core";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { vi } from "vitest";
import { render } from "vitest-browser-react";
import { parseSearch, stringifySearch } from "../src/app/router/search";
import { SessionProvider } from "../src/entities/session";
import { AdminProvider, createQueryClient, createSessionEvents } from "../src/shared/api";
import { BUILT_IN_KINDS } from "../src/app/kinds";
import { composeKinds, ROUTE_PATHS, SettingsProvider } from "../src/shared/config";
import type { Settings } from "../src/shared/config";
import { LocaleProvider } from "../src/shared/i18n";
import { AppearanceProvider } from "../src/shared/lib";
import { createTestAdmin } from "./factories";

interface ProviderOptions {
  readonly admin?: Admin;
  readonly client?: QueryClient;
  readonly onUnauthorized?: () => void;
  readonly path?: string;
  readonly settings?: Partial<Settings>;
}

const BUILT_IN = composeKinds([], BUILT_IN_KINDS);

const APPEARANCE = {
  scheme: "light",
  resolved: "light",
  switchable: true,
  setScheme: () => undefined,
} as const;

export function renderWithProviders(ui: ReactNode, options: ProviderOptions = {}) {
  const { admin = createTestAdmin(), onUnauthorized = vi.fn(), path = "/" } = options;
  const client = options.client ?? createQueryClient({ onUnauthorized });
  const rootRoute = createRootRoute();
  const routes = Object.values(ROUTE_PATHS).map((routePath) =>
    createRoute({ getParentRoute: () => rootRoute, path: routePath, component: () => ui }),
  );
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [path] }),
    parseSearch,
    stringifySearch,
  });
  return render(
    <QueryClientProvider client={client}>
      <SessionProvider events={createSessionEvents()}>
        <AdminProvider admin={admin} onUnauthorized={onUnauthorized}>
          <LocaleProvider>
            <SettingsProvider
              value={{
                brand: { name: "Admigo" },
                title: { separator: " · ", suffix: false },
                statuses: {},
                marks: {},
                attribution: true,
                attention: {},
                boards: {},
                icons: {},
                kinds: BUILT_IN,
                ...options.settings,
              }}
            >
              <AppearanceProvider value={APPEARANCE}>
                <RouterProvider router={router} />
              </AppearanceProvider>
            </SettingsProvider>
          </LocaleProvider>
        </AdminProvider>
      </SessionProvider>
    </QueryClientProvider>,
  );
}
