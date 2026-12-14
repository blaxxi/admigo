import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AdmigoApp } from "../../src";
import type { AuthMechanism, AuthUser } from "../../src/shared/auth";
import "../../src/app/styles/styles.css";
import { createTestAdmin } from "../factories";
import { DESKTOP, emptyLists } from "../shell";

const PLANNER = "planner";
const EDITOR = "editor";
const PLANNING = "Planning";
const BILLING = "Billing";
const PLAN_TITLE = "Plan board";

function signedInAs(role: string): AuthMechanism {
  const user: AuthUser = { id: 1, name: "Pat", role };
  return {
    method: { kind: "external" },
    login: () => Promise.resolve(),
    logout: () => Promise.resolve(),
    currentUser: () => Promise.resolve(user),
    headers: () => Promise.resolve({}),
    query: () => Promise.resolve({}),
    refresh: () => Promise.resolve(false),
  };
}

async function renderAs(role: string, path = "/") {
  await page.viewport(DESKTOP.width, DESKTOP.height);
  const admin = createTestAdmin(emptyLists(), {
    resources: {
      orders: { access: { read: [EDITOR] } },
      products: { access: { read: [EDITOR, PLANNER], update: [EDITOR] } },
    },
  });
  return render(
    <AdmigoApp
      admin={admin}
      auth={signedInAs(role)}
      history={{ memory: path }}
      display={{
        navigation: [
          { label: PLANNING, items: ["products"] },
          { label: BILLING, items: ["customers"], roles: [EDITOR] },
        ],
      }}
      pages={[
        {
          path: "/plan",
          element: <h1>{PLAN_TITLE}</h1>,
          roles: [EDITOR],
          label: PLAN_TITLE,
        },
      ]}
    />,
  );
}

describe("role access", () => {
  it("should_list_only_the_resources_and_groups_a_role_may_open", async () => {
    const screen = await renderAs(PLANNER, "/products");
    const nav = screen.getByRole("navigation", { name: "Main" });

    await expect.element(nav.getByRole("link", { name: "Products" })).toBeVisible();
    await expect.element(nav.getByRole("link", { name: "Orders" })).not.toBeInTheDocument();
    await expect.element(nav.getByRole("link", { name: "Customers" })).not.toBeInTheDocument();
    await expect.element(nav.getByRole("link", { name: PLAN_TITLE })).not.toBeInTheDocument();
  });

  it("should_not_open_a_resource_the_role_may_not_read", async () => {
    const screen = await renderAs(PLANNER, "/orders");

    await expect.element(screen.getByRole("heading", { name: "Orders" })).not.toBeInTheDocument();
  });

  it("should_open_a_custom_page_only_for_its_roles", async () => {
    const planner = await renderAs(PLANNER, "/plan");
    await expect
      .element(planner.getByRole("heading", { name: PLAN_TITLE }))
      .not.toBeInTheDocument();
    await planner.unmount();

    const editor = await renderAs(EDITOR, "/plan");
    await expect.element(editor.getByRole("heading", { name: PLAN_TITLE })).toBeVisible();
  });
});
