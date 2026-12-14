import { useResumeJobs, ActionDialogsProvider, EditDialogHost } from "@/features/edit-record";
import type { Admin, ResourceDef } from "@admigo/core";
import {
  createRootRouteWithContext,
  createRoute,
  Navigate,
  notFound,
  Outlet,
  redirect,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { createElement, lazy, Suspense, useEffect, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { hasStatusPage, idOfSegment, idSegment, STATUS_PATH } from "@/entities/resource";
import { StatusBoard } from "@/widgets/insights";
import { useCurrentUser, useSession } from "@/entities/session";
import { TenantGate } from "@/entities/tenant";
import { ReauthDialog } from "@/features/sign-in";
import { ErrorPage } from "@/pages/error";
import { HomePage } from "@/pages/home";
import { NotFoundPage } from "@/pages/not-found";
import { RecordPage } from "@/pages/record";
import { RecordFormPage } from "@/pages/record-form";
import { SessionScreen } from "@/pages/session";
import { SignInCallbackPage, SignInPage } from "@/pages/sign-in";
import { useLayout } from "./layout";
import { ListRoute } from "./list-route";
import { CustomPageFrame } from "./page-peek";
import { REDIRECT_PARAM, ROUTE_PATHS } from "@/shared/config";
import type { RouteSlugs } from "@/shared/lib";

export interface RouterContext {
  readonly admin: Admin;
}

declare const process: { readonly env: { readonly NODE_ENV?: string } };

const Devtools =
  process.env.NODE_ENV === "development"
    ? lazy(() => import("./devtools").then((module) => ({ default: module.Devtools })))
    : () => null;

function SessionGate(): ReactElement {
  const { status } = useSession();
  switch (status.kind) {
    case "checking":
    case "ended":
    case "failed":
      return <SessionScreen status={status} />;
    default:
      return <Outlet />;
  }
}

const READY = "data-app-ready";

function AppReady(): null {
  const { status } = useSession();
  const idle = useRouterState({ select: (state) => state.status === "idle" && !state.isLoading });
  const ready = idle && status.kind !== "checking";
  useEffect(() => {
    const root = document.documentElement;
    if (ready) root.setAttribute(READY, "true");
    else root.removeAttribute(READY);
  }, [ready]);
  useEffect(() => () => document.documentElement.removeAttribute(READY), []);
  return null;
}

function RootLayout(): ReactElement {
  return (
    <>
      <AppReady />
      <SessionGate />
      <Suspense fallback={null}>
        <Devtools />
      </Suspense>
    </>
  );
}

function ToSignIn(): ReactElement {
  const router = useRouter();
  const [from] = useState(() => router.state.location.href);
  return (
    <Navigate to={ROUTE_PATHS.signIn} search={{ [REDIRECT_PARAM]: from }} replace ignoreBlocker />
  );
}

function ResumeJobs(): null {
  useResumeJobs();
  return null;
}

function AppFrame({ children }: { readonly children: ReactNode }): ReactElement {
  const { status } = useSession();
  const layout = useLayout();
  if (status.kind === "signedOut") return <ToSignIn />;
  return (
    <TenantGate>
      <ActionDialogsProvider>
        {createElement(
          layout,
          null,
          <>
            {children}
            <ResumeJobs />
            <ReauthDialog />
            <EditDialogHost />
          </>,
        )}
      </ActionDialogsProvider>
    </TenantGate>
  );
}

function AppLayout(): ReactElement {
  return (
    <AppFrame>
      <Outlet />
    </AppFrame>
  );
}

function MissingPage(): ReactElement {
  return (
    <AppFrame>
      <NotFoundPage />
    </AppFrame>
  );
}

type Operation = keyof ResourceDef["operations"];

function ensureOperation(admin: Admin, resource: string, operation: Operation): void {
  const found = admin.findResource(resource);
  if (found === undefined || !found.def.operations[operation]) {
    throw notFound();
  }
}

export interface CustomPage {
  readonly path: string;
  readonly element: ReactNode;
  readonly roles?: readonly string[];
}

function RoleGate({
  roles,
  children,
}: {
  readonly roles: readonly string[] | undefined;
  readonly children: ReactNode;
}): ReactNode {
  const role = useCurrentUser()?.role;
  if (roles === undefined || (role !== undefined && roles.includes(role))) return children;
  return <NotFoundPage />;
}

export type RouteRedirects = Readonly<Record<`/${string}`, `/${string}`>>;

function routeParams(slugs: RouteSlugs, defs: readonly ResourceDef[]) {
  const resourceParams = {
    parse: (raw: { readonly resource: string }) => ({
      resource: slugs.name(raw.resource) ?? raw.resource,
    }),
    stringify: (parsed: { readonly resource: string }) => ({
      resource: slugs.slug(parsed.resource),
    }),
  };
  const defOf = (name: string) => defs.find((def) => def.name === name);
  const recordParams = {
    parse: (raw: { readonly resource: string; readonly id: string }) => {
      const resource = slugs.name(raw.resource) ?? raw.resource;
      const def = defOf(resource);
      return { id: def === undefined ? raw.id : idOfSegment(def, raw.id), resource };
    },
    stringify: (parsed: { readonly resource: string; readonly id: string }) => {
      const def = defOf(parsed.resource);
      return {
        id: def === undefined ? parsed.id : idSegment(def, parsed.id),
        resource: slugs.slug(parsed.resource),
      };
    },
  };
  return { resourceParams, recordParams };
}

function slugGuard(slugs: RouteSlugs) {
  return (operation: Operation) =>
    ({
      context,
      params: parsed,
      location,
    }: {
      readonly context: RouterContext;
      readonly params: { readonly resource: string };
      readonly location: { readonly pathname: string; readonly search: unknown };
    }) => {
      const slug = slugs.slug(parsed.resource);
      const segments = location.pathname.split("/").map((part) => decodeURIComponent(part));
      const index = segments.indexOf(parsed.resource);
      if (slug !== parsed.resource && index !== -1) {
        throw redirect({
          to: segments.map((part, at) => (at === index ? slug : part)).join("/"),
          search: location.search,
          replace: true,
        });
      }
      ensureOperation(context.admin, parsed.resource, operation);
    };
}

export function buildRouteTree(
  slugs: RouteSlugs,
  pages: readonly CustomPage[] = [],
  defs: readonly ResourceDef[] = [],
  redirects: RouteRedirects = {},
) {
  const root = createRootRouteWithContext<RouterContext>()({
    component: RootLayout,
    notFoundComponent: MissingPage,
    errorComponent: ErrorPage,
  });
  const signIn = createRoute({
    getParentRoute: () => root,
    path: ROUTE_PATHS.signIn,
    component: SignInPage,
  });
  const signInCallback = createRoute({
    getParentRoute: () => root,
    path: ROUTE_PATHS.signInCallback,
    component: SignInCallbackPage,
  });
  const app = createRoute({
    getParentRoute: () => root,
    id: "app",
    component: AppLayout,
  });
  const home = createRoute({
    getParentRoute: () => app,
    path: ROUTE_PATHS.home,
    loader: () => HomePage.preload?.(),
    component: () => (
      <CustomPageFrame>
        <HomePage />
      </CustomPageFrame>
    ),
  });
  const { resourceParams, recordParams } = routeParams(slugs, defs);
  const guard = slugGuard(slugs);
  const list = createRoute({
    getParentRoute: () => app,
    path: ROUTE_PATHS.list,
    params: resourceParams,
    component: ListRoute,
    beforeLoad: guard("list"),
  });
  const create = createRoute({
    getParentRoute: () => app,
    path: ROUTE_PATHS.create,
    params: resourceParams,
    loader: () => RecordFormPage.preload?.(),
    component: () => <RecordFormPage mode="create" />,
    beforeLoad: guard("create"),
  });
  const record = createRoute({
    getParentRoute: () => app,
    path: ROUTE_PATHS.record,
    params: recordParams,
    component: RecordPage,
    beforeLoad: guard("get"),
  });
  const edit = createRoute({
    getParentRoute: () => app,
    path: ROUTE_PATHS.edit,
    params: recordParams,
    loader: () => RecordFormPage.preload?.(),
    component: () => <RecordFormPage mode="edit" />,
    beforeLoad: guard("update"),
  });
  const custom = pages.map((page) =>
    createRoute({
      getParentRoute: () => app,
      path: page.path,
      component: () => (
        <RoleGate roles={page.roles}>
          <CustomPageFrame>{page.element}</CustomPageFrame>
        </RoleGate>
      ),
    }),
  );
  const status = hasStatusPage(
    defs,
    pages.map((page) => page.path),
  )
    ? [
        createRoute({
          getParentRoute: () => app,
          path: STATUS_PATH,
          component: () => (
            <CustomPageFrame>
              <StatusBoard />
            </CustomPageFrame>
          ),
        }),
      ]
    : [];
  const moved = Object.entries(redirects).map(([from, to]) =>
    createRoute({
      getParentRoute: () => root,
      path: from,
      beforeLoad: ({ params, location }) => {
        throw redirect({ to, params, search: location.search, hash: location.hash, replace: true });
      },
    }),
  );
  return root.addChildren([
    ...moved,
    signIn,
    signInCallback,
    app.addChildren([home, ...custom, ...status, list, create, record, edit]),
  ]);
}
