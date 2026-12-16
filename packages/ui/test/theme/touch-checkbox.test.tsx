import { afterEach, describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Checkbox } from "../../src/shared/ui/shadcn";
import "../../src/app/styles/styles.css";

const MOUSE_BOX_PX = 16;
const TOUCH_BOX_PX = 20;
const TOUCH_TARGET_PX = 40;

async function measure(): Promise<{ readonly box: number; readonly target: number }> {
  const screen = await render(
    <div style={{ padding: 48 }}>
      <Checkbox aria-label="Select row" />
    </div>,
  );
  const box = screen.getByRole("checkbox", { name: "Select row" }).element();
  const after = getComputedStyle(box, "::after");
  const width = box.getBoundingClientRect().width;
  return { box: width, target: width - 2 * Number.parseFloat(after.left) };
}

describe("touch checkbox", () => {
  afterEach(async () => {
    await commands.emulateTouch(false);
  });

  it("should_grow_the_box_and_its_target_when_the_pointer_is_a_finger", async () => {
    await commands.emulateTouch(true);

    const { box, target } = await measure();

    expect(box).toBe(TOUCH_BOX_PX);
    expect(target).toBeGreaterThanOrEqual(TOUCH_TARGET_PX);
  });

  it("should_keep_the_small_box_when_the_pointer_is_a_mouse", async () => {
    const { box } = await measure();

    expect(box).toBe(MOUSE_BOX_PX);
  });
});
