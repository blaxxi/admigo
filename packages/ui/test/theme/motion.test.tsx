import { beforeEach, describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Button } from "../../src/shared/ui/shadcn/button";
import { allowMotion } from "../motion";
import "../../src/app/styles/styles.css";

const LABEL = "Save";
const FAST = "0.12s";
const COLLAPSE = "transition-[width] duration-200";
const COLLAPSE_DURATION = "0.2s";

async function durationOf(className: string): Promise<string> {
  const screen = await render(<div data-testid="probe" className={className} />);
  const probe = screen.getByTestId("probe").element();
  return getComputedStyle(probe).transitionDuration;
}

beforeEach(allowMotion);

describe("motion tokens", () => {
  it("should_map_duration_fast_to_its_token_when_motion_is_allowed", async () => {
    expect(await durationOf("transition duration-fast")).toBe(FAST);
  });

  it("should_keep_long_durations_when_motion_is_allowed", async () => {
    expect(await durationOf(COLLAPSE)).toBe(COLLAPSE_DURATION);
  });

  it("should_transition_buttons_quickly_without_animating_everything", async () => {
    const screen = await render(<Button>{LABEL}</Button>);
    const style = getComputedStyle(screen.getByRole("button").element());

    expect(style.transitionDuration.split(", ")[0]).toBe(FAST);
    expect(style.transitionProperty).not.toBe("all");
  });

  it("should_cap_transitions_at_fast_when_user_prefers_reduced_motion", async () => {
    await commands.emulateReducedMotion("reduce");

    expect(await durationOf(COLLAPSE)).toBe(FAST);
  });

  it("should_drop_enter_translation_when_user_prefers_reduced_motion", async () => {
    await commands.emulateReducedMotion("reduce");
    const screen = await render(
      <div data-testid="overlay" className="animate-in slide-in-from-top-2 zoom-in-95" />,
    );
    const style = getComputedStyle(screen.getByTestId("overlay").element());

    expect(style.getPropertyValue("--tw-enter-translate-y").trim()).toBe("0");
    expect(style.getPropertyValue("--tw-enter-scale").trim()).toBe("1");
  });
});
