import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "vitest-browser-react";
import { Dashboard, DashboardRow, Text } from "../../src";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const NONE = "rgba(0, 0, 0, 0)";

afterEach(() => cleanup());

function frameOf(title: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(
    `[data-slot="dashboard-row"][aria-label="${title}"]`,
  );
  const frame = row?.querySelector<HTMLElement>('[data-slot="dashboard-row-panel"]');
  if (row === null || row === undefined || frame === null || frame === undefined)
    throw new Error(`No panel for ${title}.`);
  return frame;
}

describe("toned dashboard rows", () => {
  it("should_frame_a_toned_row_as_a_panel_in_its_tone", async () => {
    await renderWithProviders(
      <Dashboard title="Review">
        <DashboardRow title="Blocked" description="Two pages need a look." tone="danger">
          <Text>Page 3</Text>
        </DashboardRow>
        <DashboardRow title="Plain">
          <Text>Page 4</Text>
        </DashboardRow>
      </Dashboard>,
    );

    const toned = frameOf("Blocked");
    expect(toned.dataset.tone).toBe("danger");
    expect(getComputedStyle(toned).backgroundColor).not.toBe(NONE);
    expect(getComputedStyle(toned).borderTopStyle).toBe("solid");
    expect(getComputedStyle(frameOf("Plain")).display).toBe("contents");
  });
});
