import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { Metric } from "../../src";
import { FlowNumber } from "../../src/shared/ui/data";
import { renderWithProviders } from "../render";

const SPEND = 0.0068554072;
const SHARE = 0.054;

afterEach(() => cleanup());

async function bigNumber(metric: ReactElement): Promise<HTMLElement> {
  const screen = await renderWithProviders(metric);
  await expect.element(screen.getByText("AI spend today")).toBeVisible();
  const node = document.querySelector<HTMLElement>('[data-slot="big-number"]');
  if (node === null) throw new Error("No big number.");
  return node;
}

describe("Metric money digits", () => {
  it("should_show_two_significant_digits_when_a_money_amount_is_under_one", async () => {
    const node = await bigNumber(<Metric label="AI spend today" value={SPEND} format="money" />);

    expect(node.textContent).toBe("$0.0069");
    expect(node.querySelector("[title]")?.getAttribute("title")).toBe("$0.0068554072");
  });

  it("should_keep_the_digits_it_is_given", async () => {
    const node = await bigNumber(
      <Metric label="AI spend today" value={SHARE} format="money" digits={4} />,
    );

    expect(node.textContent).toBe("$0.0540");
  });
});

describe("FlowNumber spoken amounts", () => {
  it("should_speak_an_averaged_amount_without_binary_float_noise", async () => {
    const screen = await renderWithProviders(
      <span data-testid="flow">
        <FlowNumber value={0.00039288130399999996} kind="money" currency="USD" digits={4} />
      </span>,
    );
    await expect.element(screen.getByTestId("flow")).toBeInTheDocument();

    expect(screen.getByTestId("flow").element().textContent).not.toContain("99999");
  });
});
