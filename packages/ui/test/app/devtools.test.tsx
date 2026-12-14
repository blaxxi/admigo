import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { Devtools } from "../../src/app/router/devtools";
import { renderWithProviders } from "../render";

const FLAG = "admigo.devtools";
const MOD = navigator.platform.startsWith("Mac") ? "Meta" : "Control";

function devtoolsTrigger(): Element | null {
  return document.querySelector('[data-slot="devtools"]');
}

afterEach(() => {
  localStorage.removeItem(FLAG);
  window.history.replaceState(null, "", window.location.pathname);
});

describe("devtools", () => {
  it("should_not_render_devtools_until_enabled", async () => {
    const screen = await renderWithProviders(<Devtools />);
    await expect.element(screen.container).toBeInTheDocument();

    expect(devtoolsTrigger()).toBeNull();
  });

  it("should_render_devtools_when_url_opts_in", async () => {
    window.history.replaceState(null, "", "?devtools=1");

    await renderWithProviders(<Devtools />);

    await expect.poll(devtoolsTrigger).not.toBeNull();
    expect(localStorage.getItem(FLAG)).toBe("on");
  });

  it("should_toggle_devtools_with_the_hotkey", async () => {
    await renderWithProviders(<Devtools />);

    await userEvent.keyboard(`{${MOD}>}{Shift>}D{/Shift}{/${MOD}}`);

    await expect.poll(devtoolsTrigger).not.toBeNull();
    expect(localStorage.getItem(FLAG)).toBe("on");
  });
});
