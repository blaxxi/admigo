import { afterEach, describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Toggle, ToggleGroup, ToggleGroupItem } from "../../src/shared/ui/shadcn";
import { controlHeight, heightOf } from "../control-scale";
import "../../src/app/styles/styles.css";

const SIZES = ["sm", "default", "lg"] as const;
const TOUCH_PX = 40;

async function toggles() {
  const screen = await render(
    <div>
      {SIZES.map((size) => (
        <Toggle key={size} size={size} aria-label={`Pin ${size}`}>
          Pin
        </Toggle>
      ))}
      <ToggleGroup size="sm" aria-label="Language">
        <ToggleGroupItem value="en">EN</ToggleGroupItem>
        <ToggleGroupItem value="de">DE</ToggleGroupItem>
      </ToggleGroup>
    </div>,
  );
  return [
    ...SIZES.map((size) => screen.getByRole("button", { name: `Pin ${size}` }).element()),
    screen.getByRole("button", { name: "EN" }).element(),
  ];
}

describe("touch controls", () => {
  afterEach(async () => {
    await commands.emulateTouch(false);
  });

  it("should_grow_every_toggle_to_the_touch_height_when_the_pointer_is_a_finger", async () => {
    await commands.emulateTouch(true);

    const heights = (await toggles()).map(heightOf);

    expect(controlHeight()).toBe(TOUCH_PX);
    expect(heights).toEqual(heights.map(() => TOUCH_PX));
  });

  it("should_keep_each_toggle_size_when_the_pointer_is_a_mouse", async () => {
    const heights = (await toggles()).map(heightOf);

    expect(heights).toEqual([28, 32, 36, 28]);
  });
});
