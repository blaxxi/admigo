import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { act } from "../act";
import { createTestAdmin, product, products } from "../factories";
import type { PermissionSource } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const PRODUCT_COUNT = 2;
const READ_ONLY = "Viewers can only read products";
const VIEWER: PermissionSource = (resource) =>
  resource.name === "products"
    ? {
        create: { allowed: false, reason: READ_ONLY },
        update: { allowed: false, reason: READ_ONLY },
        delete: { allowed: false, reason: READ_ONLY },
      }
    : {};

function adminFor(permissions?: PermissionSource) {
  return createTestAdmin(
    [
      lumen.list("products", products(PRODUCT_COUNT)),
      lumen.list("categories", []),
      lumen.record("products", () => product(1)),
    ],
    {},
    {},
    undefined,
    permissions === undefined ? {} : { permissions },
  );
}

async function productsPage(permissions?: PermissionSource) {
  const shell = await renderShell("/products", { admin: adminFor(permissions) });
  await expect.element(shell.screen.getByText("Product 1")).toBeVisible();
  return shell;
}

async function selectFirstRow(): Promise<void> {
  const box = document.querySelector<HTMLElement>('tr[data-row-id="1"] [role="checkbox"]');
  if (box === null) throw new Error("No checkbox for row 1.");
  await act(() => userEvent.click(box));
}

describe("role permissions", () => {
  it("should_disable_new_and_explain_why_when_the_role_cannot_create", async () => {
    const { screen } = await productsPage(VIEWER);

    const create = screen.getByRole("button", { name: /^New/ });
    await expect.element(create).toBeDisabled();
    const trigger = create.element().closest<HTMLElement>('[data-slot="denied"]');
    if (trigger === null) throw new Error("The disabled button has no reason.");
    await act(() => userEvent.hover(trigger));
    await expect.element(page.getByText(READ_ONLY)).toBeVisible();
    expect(screen.getByRole("link", { name: /^New/ }).query()).toBeNull();
  });

  it("should_disable_writes_in_the_row_menu_when_the_role_cannot_change_records", async () => {
    const { screen } = await productsPage(VIEWER);

    await act(() => screen.getByRole("button", { name: "Actions for Product 1" }).click());

    await expect
      .element(page.getByRole("menuitem", { name: "Delete" }))
      .toHaveAttribute("aria-disabled", "true");
    await expect
      .element(page.getByRole("menuitem", { name: "Duplicate" }))
      .toHaveAttribute("aria-disabled", "true");
    await expect
      .element(page.getByRole("menuitem", { name: "Copy ID" }))
      .not.toHaveAttribute("aria-disabled");
  });

  it("should_disable_bulk_delete_when_the_role_cannot_delete", async () => {
    const { screen } = await productsPage(VIEWER);
    await selectFirstRow();

    await expect.element(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("should_disable_edit_on_the_record_page_when_the_role_cannot_update", async () => {
    const { screen } = await renderShell("/products/1", { admin: adminFor(VIEWER) });

    await expect.element(screen.getByRole("button", { name: "Edit" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Edit" }).query()).toBeNull();
  });

  it("should_keep_writes_enabled_when_no_permission_source_is_configured", async () => {
    const { screen } = await productsPage();

    await expect.element(screen.getByRole("link", { name: /^New/ })).toBeVisible();
    await selectFirstRow();
    await expect.element(screen.getByRole("button", { name: "Delete" })).toBeEnabled();
  });
});
