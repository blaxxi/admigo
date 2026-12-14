import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createTestAdmin, order } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ROWS = 12;
const PREVIEW = "Record preview";
const NARROW = { width: 1100, height: 800 };

async function overlayPeek() {
  const rows = Array.from({ length: ROWS }, (_, index) => order(index + 1));
  const { screen } = await renderShell("/orders", {
    admin: createTestAdmin([
      lumen.list("orders", rows),
      lumen.record("orders", () => rows[0] ?? {}),
      lumen.list("customers", []),
    ]),
    views: {},
    viewport: NARROW,
  });
  const cell = () => document.querySelector<HTMLElement>('tr[data-slot="row"] td:nth-child(3)');
  await expect.poll(() => cell()).not.toBeNull();
  cell()?.click();
  const dialog = screen.getByRole("dialog", { name: PREVIEW });
  await expect.element(dialog).toBeVisible();
  return { screen, dialog };
}

describe("overlay preview focus", () => {
  it("should_move_focus_into_an_overlay_preview_and_keep_the_shaded_list_out_of_reach", async () => {
    const { dialog } = await overlayPeek();

    await expect.poll(() => dialog.element().contains(document.activeElement)).toBe(true);
    expect(document.querySelector('tr[data-slot="row"]')?.closest("[inert]")).not.toBeNull();
  });

  it("should_close_an_overlay_preview_on_escape_and_free_the_list", async () => {
    const { screen } = await overlayPeek();

    await userEvent.keyboard("{Escape}");

    await expect.element(screen.getByRole("dialog", { name: PREVIEW })).not.toBeInTheDocument();
    expect(document.querySelector("[inert]")).toBeNull();
  });
});
