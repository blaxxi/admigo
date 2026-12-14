import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AdmigoApp } from "../src";
import "../src/app/styles/styles.css";
import { http, HttpResponse } from "msw";
import { createTestAdmin } from "./factories";
import { LUMEN_BASE_URL } from "./msw/lumen";
import { DESKTOP, emptyLists } from "./shell";

const BRAND_NAME = "Lumen Store";
const UNSHIPPED_LOCALE = "de";
const MISSING_KEY = /validation\.required/;
const UNLISTED_DEFAULT = /must include the default locale/;
const EMBEDDED_PATH = "/products";
const ISLAND = { width: 1100, height: 520 } as const;
const HOST_TITLE = "Host page";
const SHORTCUTS_TITLE = "Keyboard shortcuts";

function renderIsland() {
  const admin = createTestAdmin(emptyLists());
  return render(
    <div>
      <button type="button">Host action</button>
      <div data-testid="island" style={{ width: ISLAND.width, height: ISLAND.height }}>
        <AdmigoApp admin={admin} history={{ memory: EMBEDDED_PATH }} embedded />
      </div>
    </div>,
  );
}

describe("AdmigoApp", () => {
  it("should_render_brand_name_when_mounted_with_fake_admin", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const admin = createTestAdmin(emptyLists());

    const screen = await render(<AdmigoApp admin={admin} brand={{ name: BRAND_NAME }} />);

    await expect.element(screen.getByText(BRAND_NAME).first()).toBeVisible();
  });

  it("should_render_startup_error_when_default_locale_has_no_catalog", async () => {
    const admin = createTestAdmin();

    const screen = await render(
      <AdmigoApp admin={admin} i18n={{ defaultLocale: UNSHIPPED_LOCALE }} />,
    );

    await expect.element(screen.getByRole("alert").getByText(MISSING_KEY)).toBeVisible();
  });

  it("should_render_startup_error_when_locale_config_is_invalid", async () => {
    const admin = createTestAdmin();

    const screen = await render(<AdmigoApp admin={admin} i18n={{ locales: ["fr"] }} />);

    await expect.element(screen.getByRole("alert").getByText(UNLISTED_DEFAULT)).toBeVisible();
  });

  it("should_keep_the_page_address_when_routing_in_memory", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const admin = createTestAdmin(emptyLists());
    const before = window.location.href;

    const screen = await render(<AdmigoApp admin={admin} history={{ memory: EMBEDDED_PATH }} />);
    await expect.element(screen.getByRole("heading", { name: "Products", level: 1 })).toBeVisible();
    await screen
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Orders" })
      .click();

    await expect.element(screen.getByRole("heading", { name: "Orders", level: 1 })).toBeVisible();
    expect(window.location.href).toBe(before);
  });

  it("should_start_at_home_when_routing_in_memory_without_a_path", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const admin = createTestAdmin(emptyLists());
    const before = window.location.href;

    const screen = await render(<AdmigoApp admin={admin} history="memory" />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    await expect
      .element(nav.getByRole("link", { name: "Home" }))
      .toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Orders" }).click();

    await expect.element(screen.getByRole("heading", { name: "Orders", level: 1 })).toBeVisible();
    expect(window.location.href).toBe(before);
  });

  it("should_fill_its_container_when_embedded", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);

    const screen = await renderIsland();
    await expect.element(screen.getByRole("heading", { name: "Products", level: 1 })).toBeVisible();

    const island = screen.getByTestId("island").element().getBoundingClientRect();
    const shell = document.querySelector('[data-slot="shell"]')?.getBoundingClientRect();
    const sidebar = document
      .querySelector('[data-slot="sidebar-container"]')
      ?.getBoundingClientRect();
    expect(shell?.height).toBe(ISLAND.height);
    expect(sidebar?.top).toBe(island.top);
    expect(sidebar?.bottom).toBe(island.bottom);
  });

  it("should_ignore_shortcuts_pressed_outside_when_embedded", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const screen = await renderIsland();
    await expect.element(screen.getByRole("heading", { name: "Products", level: 1 })).toBeVisible();

    screen.getByRole("button", { name: "Host action" }).element().focus();
    await userEvent.keyboard("?");
    await expect
      .element(screen.getByRole("dialog", { name: SHORTCUTS_TITLE }))
      .not.toBeInTheDocument();
    await screen.getByRole("main").click({ position: { x: 8, y: 8 } });
    await userEvent.keyboard("?");

    await expect.element(screen.getByRole("dialog", { name: SHORTCUTS_TITLE })).toBeVisible();
  });

  it("should_keep_the_host_document_title_when_embedded", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    document.title = HOST_TITLE;

    const screen = await renderIsland();
    await expect.element(screen.getByRole("heading", { name: "Products", level: 1 })).toBeVisible();

    expect(document.title).toBe(HOST_TITLE);
  });
});

describe("navigation entries from config", () => {
  it("should_list_a_custom_page_and_a_badge_read_from_an_operation", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const counters = http.post(`${LUMEN_BASE_URL}/products/reindex`, () =>
      HttpResponse.json({ data: { queued: 4 } }),
    );
    const admin = createTestAdmin([counters, ...emptyLists()]);

    const screen = await render(
      <AdmigoApp
        admin={admin}
        history={{ memory: "/" }}
        display={{
          badges: [
            { operation: "products.reindex", interval: false, counts: { products: "data.queued" } },
          ],
        }}
        pages={[{ path: "/queue", element: <p>Queue page</p>, label: "Review queue" }]}
      />,
    );

    const queue = screen.getByRole("link", { name: "Review queue" });
    await expect.element(queue).toBeVisible();
    await expect
      .poll(() => document.querySelector('nav a[href$="/products"]')?.textContent ?? "")
      .toContain("4");
    await queue.click();
    await expect.element(screen.getByText("Queue page")).toBeVisible();
  });
});

describe("home setting", () => {
  it("should_take_the_home_page_and_its_link_from_one_object", async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
    const admin = createTestAdmin(emptyLists());

    const screen = await render(
      <AdmigoApp
        admin={admin}
        history={{ memory: "/" }}
        home={{ component: () => <p>Inbox body</p>, label: "Inbox" }}
      />,
    );

    await expect.element(screen.getByText("Inbox body")).toBeVisible();
    await expect
      .element(
        screen.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Inbox" }),
      )
      .toHaveAttribute("aria-current", "page");
  });
});
