import type { Admin } from "@admigo/core";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { Providers } from "../../src/app/providers/providers";
import { AppRouter, createAdmigoRouter } from "../../src/app/router/router";
import en from "../../src/shared/i18n/locales/en/admigo";
import { createTestAdmin, withResources } from "../factories";

const FIRST_LISTABLE = "api-keys";
const BASE_PATH = "/admin";
const RAW_SEARCH = "?f.status.eq=active&sort=-name&page=2";
const NEXT_LISTABLE = "categories";
const OTHER_BASE_PATH = "/backoffice";

function withoutFirstResource(admin: Admin): Admin {
  return withResources(admin, (resource) =>
    resource.def.name === FIRST_LISTABLE ? undefined : resource,
  );
}

const DASHBOARD_OFF = { dashboard: false } as const;

async function renderAppRouter(admin: Admin, basePath?: string) {
  const history = createMemoryHistory({ initialEntries: [basePath ?? "/"] });
  const screen = await render(
    <Providers admin={admin} settings={DASHBOARD_OFF}>
      <AppRouter admin={admin} basePath={basePath} history={history} />
    </Providers>,
  );
  const rerender = (next: Admin, nextBasePath?: string) =>
    screen.rerender(
      <Providers admin={next} settings={DASHBOARD_OFF}>
        <AppRouter admin={next} basePath={nextBasePath} history={history} />
      </Providers>,
    );
  return { history, rerender };
}

async function renderRouter(
  admin: Admin,
  path: string,
  basePath?: string,
  settings: { readonly dashboard?: false } = DASHBOARD_OFF,
) {
  const router = createAdmigoRouter({
    admin,
    basePath,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const screen = await render(
    <Providers admin={admin} settings={settings}>
      <RouterProvider router={router} />
    </Providers>,
  );
  return { router, screen };
}

function renamed(admin: Admin, from: string, to: string): Admin {
  return withResources(admin, (resource) =>
    resource.def.name === from ? { ...resource, def: { ...resource.def, name: to } } : resource,
  );
}

const SNAKE = "api_keys";

describe("resource slugs", () => {
  it("should_link_to_a_kebab_case_slug_for_a_snake_case_resource", async () => {
    const { router } = await renderRouter(renamed(createTestAdmin(), FIRST_LISTABLE, SNAKE), "/");

    expect(router.buildLocation({ to: "/$resource", params: { resource: SNAKE } }).pathname).toBe(
      `/${FIRST_LISTABLE}`,
    );
  });

  it("should_redirect_the_raw_resource_name_to_its_slug", async () => {
    const { router } = await renderRouter(
      renamed(createTestAdmin(), FIRST_LISTABLE, SNAKE),
      `${BASE_PATH}/${SNAKE}/1?view=table`,
      BASE_PATH,
    );

    await expect.poll(() => router.state.location.pathname).toBe(`/${FIRST_LISTABLE}/1`);
    expect(router.state.location.searchStr).toBe("?view=table");
  });
});

describe("router", () => {
  it("should_open_the_dashboard_when_visiting_root", async () => {
    const { router, screen } = await renderRouter(createTestAdmin(), "/", undefined, {});

    await expect
      .element(screen.getByRole("heading", { level: 1, name: en.dashboard.title }))
      .toBeVisible();
    expect(router.state.location.pathname).toBe("/");
  });

  it("should_redirect_to_first_resource_when_the_dashboard_is_off", async () => {
    const { router } = await renderRouter(createTestAdmin(), "/");

    await expect.poll(() => router.state.location.pathname).toBe(`/${FIRST_LISTABLE}`);
  });

  it("should_render_not_found_when_resource_is_unknown", async () => {
    const { screen } = await renderRouter(createTestAdmin(), "/unknown-things");

    await expect
      .element(screen.getByRole("heading", { level: 1, name: en.states.missingPage.title }))
      .toBeVisible();
  });

  it("should_keep_raw_search_string_when_navigating", async () => {
    const { router } = await renderRouter(createTestAdmin(), "/");
    await expect.poll(() => router.state.location.pathname).toBe(`/${FIRST_LISTABLE}`);

    await router.navigate({ href: `/products${RAW_SEARCH}` });

    expect(router.state.location.searchStr).toBe(RAW_SEARCH);
    expect(router.state.location.search).toEqual({
      "f.status.eq": "active",
      sort: "-name",
      page: "2",
    });
  });

  it.each(["/categories/new", "/categories/1/edit", "/orders/new"])(
    "should_render_not_found_when_operation_is_unavailable (%s)",
    async (path) => {
      const { screen } = await renderRouter(createTestAdmin(), path);

      await expect.element(screen.getByText(en.states.missingPage.title)).toBeVisible();
    },
  );

  it("should_explain_empty_admin_when_no_resource_is_listable", async () => {
    const admin = createTestAdmin();

    const { screen } = await renderRouter({ ...admin, resources: [] }, "/");

    await expect
      .element(screen.getByRole("heading", { name: en.states.noResources.title }))
      .toBeVisible();
  });

  it("should_respect_base_path_when_mounted_under_admin", async () => {
    const { router } = await renderRouter(createTestAdmin(), BASE_PATH, BASE_PATH);

    await expect
      .poll(() => router.history.location.pathname)
      .toBe(`${BASE_PATH}/${FIRST_LISTABLE}`);
  });

  it("should_use_new_admin_when_admin_prop_changes", async () => {
    const admin = createTestAdmin();
    const { history, rerender } = await renderAppRouter(admin);
    await expect.poll(() => history.location.pathname).toBe(`/${FIRST_LISTABLE}`);

    await rerender(withoutFirstResource(admin));
    history.push("/");

    await expect.poll(() => history.location.pathname).toBe(`/${NEXT_LISTABLE}`);
  });

  it("should_use_new_base_path_when_base_path_prop_changes", async () => {
    const admin = createTestAdmin();
    const { history, rerender } = await renderAppRouter(admin, BASE_PATH);
    await expect.poll(() => history.location.pathname).toBe(`${BASE_PATH}/${FIRST_LISTABLE}`);

    await rerender(admin, OTHER_BASE_PATH);
    history.push(OTHER_BASE_PATH);

    await expect.poll(() => history.location.pathname).toBe(`${OTHER_BASE_PATH}/${FIRST_LISTABLE}`);
  });
});

describe("route redirects", () => {
  async function redirected(path: string, redirects: Readonly<Record<`/${string}`, `/${string}`>>) {
    const router = createAdmigoRouter({
      admin: createTestAdmin(),
      history: createMemoryHistory({ initialEntries: [path] }),
      redirects,
    });
    await render(
      <Providers admin={createTestAdmin()} settings={DASHBOARD_OFF}>
        <RouterProvider router={router} />
      </Providers>,
    );
    return router;
  }

  it("should_send_an_old_path_to_its_new_place_and_keep_the_search", async () => {
    const router = await redirected(`/shop${RAW_SEARCH}`, { "/shop": "/products" });

    await expect.poll(() => router.state.location.pathname).toBe("/products");
    expect(router.state.location.searchStr).toBe(RAW_SEARCH);
  });

  it("should_carry_path_params_into_the_new_path", async () => {
    const router = await redirected("/catalog/7", { "/catalog/$id": "/products/$id" });

    await expect.poll(() => router.state.location.pathname).toBe("/products/7");
  });
});
