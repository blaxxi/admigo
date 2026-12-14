import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Button } from "../../src";
import { Section } from "../../src/widgets/record-view/ui/record-header";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const PHONE = { width: 390, height: 844 } as const;
const TITLE = "Service assignments & activity";
const ACTION = `Add to ${TITLE}`;

afterEach(() => cleanup());

describe("record section header", () => {
  it("should_keep_a_long_section_action_inside_the_section_on_a_phone", async () => {
    await page.viewport(PHONE.width, PHONE.height);
    const screen = await renderWithProviders(
      <main style={{ inlineSize: PHONE.width, padding: 16 }}>
        <Section title={TITLE} count={1} action={<Button variant="ghost">{ACTION}</Button>}>
          <p>Proxy service usage</p>
        </Section>
      </main>,
    );
    const action = screen.getByRole("button", { name: ACTION });
    await expect.element(action).toBeVisible();

    const section = screen.getByRole("region", { name: TITLE }).element().getBoundingClientRect();
    const button = action.element().getBoundingClientRect();
    expect(button.right).toBeLessThanOrEqual(section.right);
    const heading = screen.getByRole("heading", { name: TITLE }).element();
    expect(heading.getBoundingClientRect().height).toBeLessThan(
      2 * Number.parseFloat(getComputedStyle(heading).lineHeight),
    );
  });
});
