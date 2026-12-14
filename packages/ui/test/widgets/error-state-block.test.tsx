import { AdminError } from "@admigo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Dashboard, DashboardRow, DataTable, ErrorState } from "../../src";
import en from "../../src/shared/i18n/locales/en/admigo";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const SERVER_STATUS = 500;

afterEach(() => cleanup());

function block(): HTMLElement | null {
  return document.querySelector('[data-slot="error-state"]');
}

describe("ErrorState", () => {
  it("should_show_an_inline_alert_with_the_page_copy_for_that_kind", async () => {
    const retry = vi.fn();
    await renderWithProviders(
      <ErrorState
        variant="alert"
        error={new AdminError("server", "Boom", { status: SERVER_STATUS })}
        messages={{ default: { title: "The request failed. Please try again." } }}
        onRetry={retry}
      />,
    );

    const alert = page.getByRole("alert").filter({ hasText: "The request failed." });
    await expect.element(alert).toBeVisible();
    expect(alert.element().textContent).not.toContain(en.states.server.description);
    expect(block()?.dataset.variant).toBe("alert");
    await alert.getByRole("button", { name: en.states.server.action }).click();
    expect(retry).toHaveBeenCalledOnce();
  });

  it("should_word_one_kind_its_own_way_and_keep_the_rest", async () => {
    await renderWithProviders(
      <ErrorState
        error={new AdminError("network", "Offline")}
        messages={{ server: { title: "Ours" }, network: { description: "Reconnect to the VPN." } }}
      />,
    );

    await expect.element(page.getByText(en.states.network.title)).toBeVisible();
    await expect.element(page.getByText("Reconnect to the VPN.")).toBeVisible();
  });

  it("should_replace_the_dashboard_rows_with_one_failure_when_the_page_read_failed", async () => {
    const retry = vi.fn();
    await renderWithProviders(
      <Dashboard
        title="Inbox"
        error={new AdminError("server", "Boom", { status: SERVER_STATUS })}
        onRetry={retry}
      >
        <DashboardRow title="Queues">
          <p>Queue body</p>
        </DashboardRow>
      </Dashboard>,
    );

    await expect.element(page.getByRole("heading", { name: "Inbox" })).toBeVisible();
    await expect.element(page.getByText(en.states.server.title)).toBeVisible();
    expect(page.getByText("Queue body").query()).toBeNull();
    expect(document.querySelectorAll('[data-slot="error-state"]')).toHaveLength(1);
    await page.getByRole("button", { name: en.states.server.action }).click();
    expect(retry).toHaveBeenCalledOnce();
  });

  it("should_word_a_failed_page_read_by_its_kind_and_retry_when_composed_on_a_page", async () => {
    const retry = vi.fn();
    await page.viewport(1440, 900);
    await renderWithProviders(
      <ErrorState
        error={new AdminError("server", "Boom", { status: SERVER_STATUS })}
        onRetry={retry}
        className="my-failure"
      />,
    );

    await expect.element(page.getByText(en.states.server.title)).toBeVisible();
    await expect.element(page.getByText(en.states.server.description)).toBeVisible();
    await page.getByRole("button", { name: en.states.server.action }).click();
    expect(retry).toHaveBeenCalledOnce();
    expect(block()?.classList.contains("my-failure")).toBe(true);
    expect(await axeViolations()).toEqual([]);
  });

  it("should_say_the_server_is_unreachable_when_the_network_failed", async () => {
    await renderWithProviders(<ErrorState error={new AdminError("network", "offline")} />);

    await expect.element(page.getByText(en.states.network.title)).toBeVisible();
    expect(page.getByRole("button").query()).toBeNull();
  });

  it("should_replace_the_failure_of_a_data_table_when_given_as_its_error", async () => {
    const failure = new AdminError("server", "Boom", { status: SERVER_STATUS });
    await renderWithProviders(
      <DataTable
        label="Price lists"
        rows={undefined}
        status="error"
        columns={[{ key: "title", label: "Title" }]}
        error={<ErrorState error={failure} level={3} />}
      />,
    );

    await expect.element(page.getByText(en.states.server.title)).toBeVisible();
    expect(block()?.closest('[data-slot="data-table"]')).not.toBeNull();
  });
});
