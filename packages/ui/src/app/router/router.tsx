import type { Admin } from "@admigo/core";
import {
  createBrowserHistory,
  createHashHistory,
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";
import { useState } from "react";
import type { ComponentType, ReactElement } from "react";
import type { AdmigoLayoutProps } from "@/widgets/app-shell";
import { LayoutProvider } from "./layout";
import { buildRouteTree } from "./routes";
import type { CustomPage, RouteRedirects } from "./routes";
import { parseSearch, stringifySearch } from "./search";
import { routeSlugs } from "@/shared/lib";
import { useAdmin } from "@/shared/api";

export type HistoryMode = "browser" | "hash" | "memory" | { readonly memory: string };

export interface AdmigoRouterOptions {
  readonly admin: Admin;
  readonly layout?: ComponentType<AdmigoLayoutProps>;
  readonly pages?: readonly CustomPage[] | undefined;
  readonly basePath?: string;
  readonly history?: RouterHistory | HistoryMode | undefined;
  readonly slugs?: Readonly<Record<string, string>> | undefined;
  readonly redirects?: RouteRedirects | undefined;
}

function routerHistory(mode: RouterHistory | HistoryMode | undefined): RouterHistory | undefined {
  if (mode === undefined) return undefined;
  if (mode === "browser") return createBrowserHistory();
  if (mode === "hash") return createHashHistory();
  if (mode === "memory") return createMemoryHistory();
  if ("memory" in mode) return createMemoryHistory({ initialEntries: [mode.memory] });
  return mode;
}

export function createAdmigoRouter({
  admin,
  basePath,
  history,
  pages,
  slugs,
  redirects,
}: AdmigoRouterOptions) {
  const defs = admin.resources.map(({ def }) => def);
  const names = defs.map((def) => def.name);
  return createRouter({
    routeTree: buildRouteTree(routeSlugs(names, slugs), pages, defs, redirects),
    context: { admin },
    basepath: basePath,
    history: routerHistory(history),
    parseSearch,
    stringifySearch,
    defaultPreload: "intent",
  });
}

function RouterInstance(options: AdmigoRouterOptions): ReactElement {
  const [router] = useState(() => createAdmigoRouter(options));
  const admin = useAdmin();
  return (
    <LayoutProvider value={options.layout}>
      <RouterProvider router={router} context={{ admin }} />
    </LayoutProvider>
  );
}

export function AppRouter(options: AdmigoRouterOptions): ReactElement {
  return <RouterInstance key={options.basePath ?? ""} {...options} />;
}
