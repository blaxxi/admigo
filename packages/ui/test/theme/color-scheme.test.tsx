import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AdmigoApp } from "../../src";
import { defaultTheme } from "../../src/shared/config/theme";
import { useColorScheme } from "../../src/shared/lib/color-scheme";
import { createTestAdmin } from "../factories";
import { tokenColor } from "../tokens";
import "../../src/app/styles/styles.css";

const DARK_CLASS = "dark";
const PICK_DARK = "Pick dark";
const ROW_HEIGHT = defaultTheme.heights["row-h"];
const CSS_ACCENT = "oklch(0.5 0.12 160)";
const STORAGE_DENIED = "Storage is disabled";

function SchemeProbe() {
  const { setScheme } = useColorScheme("switch");
  return (
    <button type="button" onClick={() => setScheme("dark")}>
      {PICK_DARK}
    </button>
  );
}

function rootHasDarkClass(): boolean {
  return document.documentElement.classList.contains(DARK_CLASS);
}

function rootVariable(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

beforeEach(async () => {
  localStorage.clear();
  await commands.emulateColorScheme("light");
});

afterEach(async () => {
  localStorage.clear();
  await commands.emulateColorScheme("light");
});

describe("useColorScheme", () => {
  it("should_follow_system_when_scheme_is_system", async () => {
    await render(<SchemeProbe />);

    await commands.emulateColorScheme("dark");

    await expect.poll(rootHasDarkClass).toBe(true);
    await commands.emulateColorScheme("light");
    await expect.poll(rootHasDarkClass).toBe(false);
  });

  it("should_persist_choice_when_user_picks_dark", async () => {
    const first = await render(<SchemeProbe />);

    await first.getByRole("button", { name: PICK_DARK }).click();
    await first.unmount();
    await render(<SchemeProbe />);

    await expect.poll(rootHasDarkClass).toBe(true);
  });

  it("should_apply_choice_for_the_session_when_storage_rejects_writes", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException(STORAGE_DENIED, "SecurityError");
    });
    const screen = await render(<SchemeProbe />);

    await screen.getByRole("button", { name: PICK_DARK }).click();

    await expect.poll(rootHasDarkClass).toBe(true);
    setItem.mockRestore();
    await screen.getByRole("button", { name: PICK_DARK }).click();
  });

  it("should_remove_dark_class_when_unmounted", async () => {
    const screen = await render(<SchemeProbe />);
    await screen.getByRole("button", { name: PICK_DARK }).click();

    await screen.unmount();

    expect(rootHasDarkClass()).toBe(false);
  });
});

describe("AdmigoApp theme", () => {
  it("should_apply_the_theme_row_height_when_app_mounts", async () => {
    const admin = createTestAdmin();

    await render(<AdmigoApp admin={admin} />);

    await expect.poll(() => rootVariable("--row-h")).toBe(ROW_HEIGHT);
  });

  it("should_use_dark_scheme_when_app_scheme_is_dark", async () => {
    const admin = createTestAdmin();

    await render(<AdmigoApp admin={admin} colorScheme="dark" />);

    await expect.poll(rootHasDarkClass).toBe(true);
  });

  it("should_derive_primary_states_when_theme_css_sets_the_accent", async () => {
    const admin = createTestAdmin();
    const style = document.createElement("style");
    style.textContent = `@layer admigo-theme { :root { --admigo-accent: ${CSS_ACCENT}; } }`;
    document.head.append(style);

    await render(<AdmigoApp admin={admin} colorScheme="light" />);

    await expect.poll(() => tokenColor("--primary")).toBe(tokenColor("--admigo-accent"));
    expect(tokenColor("--primary-hover")).not.toBe(tokenColor("--primary"));
    style.remove();
  });

  it("should_switch_primary_to_the_dark_accent_when_scheme_is_dark", async () => {
    const admin = createTestAdmin();

    await render(<AdmigoApp admin={admin} colorScheme="dark" />);

    await expect.poll(() => tokenColor("--primary")).toBe(tokenColor("--admigo-accent-dark"));
  });

  it("should_ignore_a_stored_choice_and_offer_no_switch_when_the_app_pins_a_scheme", async () => {
    localStorage.setItem("admigo.color-scheme", "dark");
    let switchable: boolean | undefined;
    function Pinned() {
      const state = useColorScheme("light");
      switchable = state.switchable;
      return (
        <button type="button" onClick={() => state.setScheme("dark")}>
          {PICK_DARK}
        </button>
      );
    }
    const screen = await render(<Pinned />);

    await screen.getByRole("button", { name: PICK_DARK }).click();

    expect(rootHasDarkClass()).toBe(false);
    expect(switchable).toBe(false);
  });

  it("should_follow_the_system_without_a_switch_when_the_app_pins_system", async () => {
    localStorage.setItem("admigo.color-scheme", "light");
    function Follows() {
      useColorScheme("system");
      return null;
    }
    await render(<Follows />);

    await commands.emulateColorScheme("dark");

    await expect.poll(rootHasDarkClass).toBe(true);
  });
});
