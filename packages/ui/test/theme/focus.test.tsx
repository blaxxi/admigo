import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { defaultTheme } from "../../src/shared/config/theme";
import { Button } from "../../src/shared/ui/shadcn/button";
import { Input } from "../../src/shared/ui/shadcn/input";
import "../../src/app/styles/styles.css";

const SAVE = "Save";
const EMAIL = "Email";
const SOLID = "solid";

function outline(element: Element) {
  const style = getComputedStyle(element);
  return { width: style.outlineWidth, offset: style.outlineOffset, style: style.outlineStyle };
}

describe("focus ring", () => {
  it("should_draw_the_theme_ring_on_buttons_and_over_the_border_on_fields", async () => {
    const screen = await render(
      <>
        <Button>{SAVE}</Button>
        <Input aria-label={EMAIL} />
      </>,
    );
    const expected = {
      width: defaultTheme.focus.width,
      offset: defaultTheme.focus.offset,
      style: SOLID,
    };

    await userEvent.tab();
    const button = outline(screen.getByRole("button", { name: SAVE }).element());
    await userEvent.tab();
    const field = screen.getByRole("textbox", { name: EMAIL }).element();
    const input = outline(field);

    expect(button).toEqual(expected);
    expect(input).toEqual({ ...expected, offset: `-${getComputedStyle(field).borderTopWidth}` });
  });
});
