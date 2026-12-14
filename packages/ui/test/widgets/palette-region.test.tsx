import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { act } from "../act";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const palette = vi.hoisted(() => ({ failing: true }));

vi.mock(
  import("../../src/features/search-global/ui/command-palette.tsx"),
  async (importOriginal) => {
    const original = await importOriginal();
    return {
      ...original,
      CommandPalette: (props: ComponentProps<typeof original.CommandPalette>) => {
        if (palette.failing) throw new Error("Palette failed");
        return <original.CommandPalette {...props} />;
      },
    };
  },
);

const FAILED = { name: "Something went wrong" } as const;
const SEARCH = { name: "Search" } as const;
const RETRY = { name: "Try again" } as const;

async function openFailingPalette() {
  palette.failing = true;
  const shell = await renderShell("/orders");
  await expect.element(shell.screen.getByRole("navigation", { name: "Main" })).toBeVisible();
  await act(() => userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}"));
  await expect.element(shell.screen.getByRole("dialog", FAILED)).toBeVisible();
  return shell;
}

describe("command palette region", () => {
  it("should_show_retry_when_palette_fails_to_load", async () => {
    const { screen } = await openFailingPalette();
    palette.failing = false;

    await act(() => screen.getByRole("button", RETRY).click());

    await expect.element(screen.getByRole("dialog", SEARCH)).toBeVisible();
    await expect.element(screen.getByRole("combobox")).toHaveFocus();
  });

  it("should_open_palette_again_when_reopened_after_failure", async () => {
    const { screen } = await openFailingPalette();
    await act(() => userEvent.keyboard("{Escape}"));
    await expect.element(screen.getByRole("dialog", FAILED)).not.toBeInTheDocument();
    palette.failing = false;

    await act(() => userEvent.keyboard("{ControlOrMeta>}k{/ControlOrMeta}"));

    await expect.element(screen.getByRole("dialog", SEARCH)).toBeVisible();
  });
});
