import { useState } from "react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { Dashboard, DashboardRow } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const WIDGETS = ["Revenue", "Orders"] as const;

afterEach(() => cleanup());

function Counter({ name }: { readonly name: string }): ReactElement {
  const [count, setCount] = useState(0);
  return (
    <button type="button" onClick={() => setCount(count + 1)}>
      {`${name} ${String(count)}`}
    </button>
  );
}

function Reorderable(): ReactElement {
  const [order, setOrder] = useState<readonly string[]>(WIDGETS);
  return (
    <>
      <button type="button" onClick={() => setOrder([...order].reverse())}>
        Swap
      </button>
      <Dashboard title="Overview">
        <DashboardRow title="Totals">
          {order.map((name) => (
            <Counter key={name} name={name} />
          ))}
        </DashboardRow>
      </Dashboard>
    </>
  );
}

describe("dashboard cell keys", () => {
  it("should_keep_a_widget_state_when_the_row_reorders_its_children", async () => {
    const screen = await renderWithProviders(<Reorderable />);

    await screen.getByRole("button", { name: "Revenue 0" }).click();
    await screen.getByRole("button", { name: "Swap" }).click();

    await expect.element(screen.getByRole("button", { name: "Revenue 1" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Orders 0" })).toBeVisible();
  });
});
