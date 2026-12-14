import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { DataTable, EmptyState } from "../../src";
import { axeViolations } from "../axe";
import { createTestAdmin } from "../factories";
import { lumen } from "../msw/lumen";
import { renderWithProviders } from "../render";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const TITLE = "All clear";
const DESCRIPTION = "Nothing needs review right now.";
const ACTION = "Open the archive";
const BASE_TITLE_PX = 14;

afterEach(() => cleanup());

function block(): HTMLElement | null {
  return document.querySelector('[data-slot="empty-state"]');
}

describe("EmptyState", () => {
  it("should_show_the_title_description_and_action_when_composed_on_a_page", async () => {
    await page.viewport(1440, 900);
    await renderWithProviders(
      <EmptyState
        title={TITLE}
        description={DESCRIPTION}
        tone="success"
        icon={<svg data-testid="mark" />}
        action={<button type="button">{ACTION}</button>}
        className="my-empty"
      />,
    );

    await expect.element(page.getByText(TITLE)).toBeVisible();
    await expect.element(page.getByText(DESCRIPTION)).toBeVisible();
    await expect.element(page.getByRole("button", { name: ACTION })).toBeVisible();
    expect(block()?.classList.contains("my-empty")).toBe(true);
    expect(
      block()?.querySelector('[data-slot="empty-state-icon"]')?.getAttribute("data-tone"),
    ).toBe("success");
    expect(await axeViolations()).toEqual([]);
  });

  it("should_frame_the_card_variant_with_a_round_icon_and_a_larger_title", async () => {
    await renderWithProviders(
      <EmptyState variant="card" title={TITLE} tone="success" icon={<svg data-testid="mark" />} />,
    );

    await expect.element(page.getByText(TITLE)).toBeVisible();
    const card = block();
    expect(card?.getAttribute("data-variant")).toBe("card");
    expect(getComputedStyle(card ?? document.body).borderTopWidth).not.toBe("0px");
    const icon = card?.querySelector<HTMLElement>('[data-slot="empty-state-icon"]');
    const round = icon?.getBoundingClientRect().width ?? 0;
    expect(
      Number.parseFloat(getComputedStyle(icon ?? document.body).borderTopLeftRadius),
    ).toBeGreaterThanOrEqual(round / 2);
    const title = card?.querySelector<HTMLElement>('[data-slot="empty-state-title"]');
    expect(Number.parseFloat(getComputedStyle(title ?? document.body).fontSize)).toBeGreaterThan(
      BASE_TITLE_PX,
    );
    expect(await axeViolations()).toEqual([]);
  });

  it("should_leave_out_the_icon_tile_when_no_icon_is_given", async () => {
    await renderWithProviders(<EmptyState title={TITLE} />);

    await expect.element(page.getByText(TITLE)).toBeVisible();
    expect(block()?.querySelector('[data-slot="empty-state-icon"]')).toBeNull();
  });

  it("should_be_the_block_a_built_in_list_shows_when_it_has_no_records", async () => {
    const admin = createTestAdmin([lumen.list("products", [])]);

    await renderShell("/products", { admin });

    await expect.poll(() => block()?.textContent ?? "").toContain("No products yet");
    expect(block()?.querySelector('[data-slot="empty-state-icon"]')).not.toBeNull();
  });

  it("should_stand_on_its_own_when_given_as_the_empty_state_of_a_data_table", async () => {
    await renderWithProviders(
      <DataTable
        label="Price lists"
        rows={[]}
        columns={[{ key: "title", label: "Title" }]}
        empty={<EmptyState title={TITLE} description={DESCRIPTION} />}
      />,
    );

    await expect.element(page.getByText(DESCRIPTION)).toBeVisible();
    expect(block()?.closest("p")).toBeNull();
  });
});
