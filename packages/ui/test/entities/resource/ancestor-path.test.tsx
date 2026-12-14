import { describe, expect, it } from "vitest";
import { AncestorPath } from "../../../src/entities/resource";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const NAMES = ["Portugal", "Lisbon district"];
const ROOMY_PX = 480;
const NARROW_PX = 60;

function Row({ width }: { readonly width: number }) {
  return (
    <div style={{ width, display: "flex" }}>
      <AncestorPath names={NAMES} tight />
    </div>
  );
}

describe("ancestor path", () => {
  it("should_show_every_ancestor_when_there_is_room", async () => {
    const screen = await renderWithProviders(<Row width={ROOMY_PX} />);

    await expect.element(screen.getByText("Lisbon district", { exact: true })).toBeVisible();
    expect(document.querySelector('[data-slot="record-path"]')?.textContent).not.toContain("…");
  });

  it("should_keep_the_path_inside_a_narrow_place", async () => {
    await renderWithProviders(<Row width={NARROW_PX} />);
    const path = document.querySelector<HTMLElement>('[data-slot="record-path"]');
    await expect.poll(() => path?.getBoundingClientRect().width ?? 0).toBeGreaterThan(0);

    expect(path?.getBoundingClientRect().width ?? 0).toBeLessThanOrEqual(NARROW_PX);
  });
});
