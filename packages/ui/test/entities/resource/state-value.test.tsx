import { describe, expect, it } from "vitest";
import { StateValue } from "../../../src/entities/resource/ui/cells/state-value";
import { renderWithProviders } from "../../render";

describe("StateValue", () => {
  it("should_label_an_unknown_state_like_any_other_name", async () => {
    const change = { from: "inReview", to: "onHold" };

    const screen = await renderWithProviders(
      <StateValue resource={undefined} change={change} state={change.from} />,
      { path: "/" },
    );

    await expect.element(screen.getByText("In review", { exact: true })).toBeVisible();
  });
});
