import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import en from "../../../src/shared/i18n/locales/en/admigo";
import { createTenant } from "../../../src/shared/tenancy";
import { createTestAdmin } from "../../factories";
import { lumen } from "../../msw/lumen";
import { emptyLists, renderShell } from "../../shell";

const TENANT_RESOURCE = "tags";
const ALPHA = { id: 1, name: "Alpha studio", color: "teal" };
const BETA = { id: 2, name: "Beta works", color: "amber" };
const STORAGE_KEY = `admigo:tenant:${TENANT_RESOURCE}`;
const APP_READY = "data-app-ready";

function adminWith(tags: readonly Readonly<Record<string, unknown>>[]) {
  return createTestAdmin([lumen.list(TENANT_RESOURCE, tags), ...emptyLists()]);
}

afterEach(() => {
  localStorage.removeItem(STORAGE_KEY);
});

describe("createTenant", () => {
  it("should_report_no_scope_value_when_nothing_is_chosen", () => {
    const tenant = createTenant({ resource: TENANT_RESOURCE });

    expect(tenant.value()).toBe("");
    expect(tenant.current()).toBeUndefined();
  });

  it("should_keep_the_choice_when_the_app_starts_again", () => {
    createTenant({ resource: TENANT_RESOURCE }).select("7");

    const restarted = createTenant({ resource: TENANT_RESOURCE });

    expect(restarted.value()).toBe("7");
  });
});

describe("tenant switcher", () => {
  it("should_open_the_first_tenant_when_none_was_chosen", async () => {
    const tenant = createTenant({ resource: TENANT_RESOURCE });

    const { screen } = await renderShell("/orders", { admin: adminWith([ALPHA, BETA]), tenant });

    const switcher = screen.getByRole("button", { name: ALPHA.name });
    await expect.element(switcher).toBeVisible();
    expect(tenant.value()).toBe(String(ALPHA.id));
  });

  it("should_switch_the_scope_when_another_tenant_is_picked", async () => {
    const tenant = createTenant({ resource: TENANT_RESOURCE });
    const { screen } = await renderShell("/orders", { admin: adminWith([ALPHA, BETA]), tenant });

    await userEvent.click(screen.getByRole("button", { name: ALPHA.name }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: BETA.name }));

    await expect.element(screen.getByRole("button", { name: BETA.name })).toBeVisible();
    expect(tenant.value()).toBe(String(BETA.id));
  });

  it("should_mark_the_workspace_busy_while_the_tenants_load", async () => {
    const tenant = createTenant({ resource: TENANT_RESOURCE });
    const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
    const admin = createTestAdmin([
      lumen.list(TENANT_RESOURCE, [ALPHA], () => answered),
      ...emptyLists(),
    ]);

    await renderShell("/orders", { admin, tenant });

    await expect.poll(() => document.documentElement.getAttribute(APP_READY)).toBe("true");
    expect(document.querySelector('[aria-busy="true"]')?.textContent).toBe(en.tenant.loading);
    answer();
  });

  it("should_explain_when_the_user_has_no_tenant", async () => {
    const tenant = createTenant({ resource: TENANT_RESOURCE });

    const { screen } = await renderShell("/orders", { admin: adminWith([]), tenant });

    await expect.element(screen.getByRole("heading", { name: /any tags yet/ })).toBeVisible();
    await expect.element(screen.getByText(en.tenant.noneHint)).toBeVisible();
  });
});
