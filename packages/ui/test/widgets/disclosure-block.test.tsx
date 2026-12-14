import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { Disclosure } from "../../src";
import { axeViolations } from "../axe";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const KEY = "importer-input";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

async function show(node: React.ReactNode) {
  await page.viewport(1440, 900);
  await renderWithProviders(<div style={{ padding: 16 }}>{node}</div>);
}

describe("Disclosure", () => {
  it("should_toggle_its_content_from_the_trigger_with_aria_expanded", async () => {
    await show(
      <Disclosure title="Input" defaultOpen>
        <p>Pasted identifiers</p>
      </Disclosure>,
    );
    const trigger = page.getByRole("button", { name: "Input" });

    await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
    await expect.element(page.getByText("Pasted identifiers")).toBeVisible();
    await trigger.click();
    await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
    await expect.element(page.getByText("Pasted identifiers")).not.toBeInTheDocument();
  });

  it("should_open_from_the_keyboard", async () => {
    await show(
      <Disclosure title="Input">
        <p>Pasted identifiers</p>
      </Disclosure>,
    );

    page.getByRole("button", { name: "Input" }).element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("Pasted identifiers")).toBeVisible();
  });

  it("should_remember_the_open_state_under_its_key", async () => {
    await show(
      <Disclosure title="Input" defaultOpen remember={KEY}>
        <p>Pasted identifiers</p>
      </Disclosure>,
    );
    await page.getByRole("button", { name: "Input" }).click();
    cleanup();

    await show(
      <Disclosure title="Input" defaultOpen remember={KEY}>
        <p>Pasted identifiers</p>
      </Disclosure>,
    );
    await expect
      .element(page.getByRole("button", { name: "Input" }))
      .toHaveAttribute("aria-expanded", "false");
  });

  it("should_work_controlled_and_place_actions_beside_the_title", async () => {
    function Controlled() {
      const [open, setOpen] = useState(false);
      return (
        <Disclosure
          title="Input"
          open={open}
          onOpenChange={setOpen}
          actions={<span>20 lines</span>}
          className="custom-disclosure"
        >
          <p>Pasted identifiers</p>
        </Disclosure>
      );
    }
    await show(<Controlled />);

    await expect.element(page.getByText("20 lines")).toBeVisible();
    await page.getByRole("button", { name: "Input" }).click();
    await expect.element(page.getByText("Pasted identifiers")).toBeVisible();
    expect(document.querySelector('[data-slot="disclosure"].custom-disclosure')).not.toBeNull();
    expect(document.querySelector('[data-slot="disclosure-chevron"]')).not.toBeNull();
    expect(await axeViolations()).toEqual([]);
  });
});
