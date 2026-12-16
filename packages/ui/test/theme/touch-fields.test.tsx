import { afterEach, describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Input, Textarea } from "../../src/shared/ui/shadcn";
import "../../src/app/styles/styles.css";

const ZOOM_FREE_PX = 16;
const DESKTOP_PX = 13;

function fontSize(element: Element): number {
  return Number.parseFloat(getComputedStyle(element).fontSize);
}

async function fields() {
  const screen = await render(
    <div>
      <Input aria-label="Name" defaultValue="Lune floor lamp" />
      <Textarea aria-label="Notes" defaultValue="Ships in two boxes" />
      <select aria-label="Status" className="text-sm">
        <option>Active</option>
      </select>
      <input type="checkbox" aria-label="Featured" className="text-sm" />
    </div>,
  );
  return {
    typed: ["Name", "Notes", "Status"].map((name) => screen.getByLabelText(name).element()),
    checkbox: screen.getByRole("checkbox", { name: "Featured" }).element(),
  };
}

describe("touch fields", () => {
  afterEach(async () => {
    await commands.emulateTouch(false);
  });

  it("should_keep_typed_fields_at_16px_or_more_when_the_pointer_is_a_finger", async () => {
    await commands.emulateTouch(true);

    const { typed } = await fields();

    expect(Math.min(...typed.map(fontSize))).toBeGreaterThanOrEqual(ZOOM_FREE_PX);
  });

  it("should_keep_the_dense_text_size_when_the_pointer_is_a_mouse", async () => {
    const { typed } = await fields();

    expect(fontSize(typed[0] as Element)).toBe(DESKTOP_PX);
  });

  it("should_leave_a_checkbox_at_its_own_text_size_when_the_pointer_is_a_finger", async () => {
    await commands.emulateTouch(true);

    const { checkbox } = await fields();

    expect(fontSize(checkbox)).toBeLessThan(ZOOM_FREE_PX);
  });
});
