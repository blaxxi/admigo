import { afterEach, describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { Dashboard, DashboardRow } from "../../src";
import { createTestAdmin } from "../factories";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const WIDE = { width: 1440, height: 1000 };
const MIN_GUTTER = 16;
const ALIGN_SLACK = 0.5;
const USER_CSS = `.user-tile { display: flex; flex-direction: column; padding: 12px 0; }
.user-panel { padding: 0; margin: 0; }`;
const TILES = [
  "Requests",
  "Demand",
  "Sources",
  "Candidates",
  "Failed",
  "Guides",
  "Printing",
  "Jobs",
];

function Tile({ label }: { readonly label: string }): ReactElement {
  return (
    <div className="user-tile" data-testid="tile">
      <span>{label}</span>
      <span>{label.length * 1000}</span>
    </div>
  );
}

function UserHome(): ReactElement {
  return (
    <>
      <style>{USER_CSS}</style>
      <Dashboard title="Products">
        <DashboardRow title="Needs attention" columns={4}>
          {TILES.map((label) => (
            <Tile key={label} label={label} />
          ))}
        </DashboardRow>
        <DashboardRow columns="2fr 1fr">
          <section className="user-panel" data-testid="panel">
            <h3>Most asked products</h3>
            <p>Dune</p>
          </section>
          <section className="user-panel" data-testid="panel">
            <h3>Catalog</h3>
            <p>Products 4,437</p>
          </section>
        </DashboardRow>
      </Dashboard>
    </>
  );
}

function textLeft(element: Element): number {
  const range = document.createRange();
  range.selectNodeContents(element);
  return range.getBoundingClientRect().left;
}

function dividerGaps(items: readonly HTMLElement[]): number[] {
  return items.flatMap((item) => {
    const cell = item.closest<HTMLElement>('[data-slot="dashboard-cell"]');
    if (cell === null) return [Number.NaN];
    const width = Number.parseFloat(getComputedStyle(cell).borderInlineStartWidth);
    if (width === 0) return [];
    const divider = cell.getBoundingClientRect().left;
    const before = [...document.querySelectorAll<HTMLElement>('[data-slot="dashboard-cell"]')]
      .filter((other) => other.parentElement === cell.parentElement)
      .filter(
        (other) =>
          Math.abs(other.getBoundingClientRect().top - cell.getBoundingClientRect().top) < 1,
      )
      .filter((other) => other.getBoundingClientRect().right <= divider + 1)
      .map((other) => divider - textRight(other));
    return [textLeft(item) - divider, ...before];
  });
}

function textRight(cell: HTMLElement): number {
  return Math.max(
    ...[...cell.querySelectorAll("span, h3, p")].map((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect().right;
    }),
  );
}

afterEach(() =>
  document
    .querySelectorAll("style")
    .forEach((node) => node.textContent?.includes("user-tile") && node.remove()),
);

describe("dashboard gutters", () => {
  it("should_keep_inline_room_on_both_sides_of_every_divider_when_user_styles_reset_padding", async () => {
    const { screen } = await renderShell("/", {
      admin: createTestAdmin(),
      viewport: WIDE,
      home: UserHome,
    });
    await expect.element(screen.getByText("Products 4,437")).toBeVisible();
    const tiles = [...document.querySelectorAll<HTMLElement>('[data-testid="tile"]')];
    const panels = [...document.querySelectorAll<HTMLElement>('[data-testid="panel"]')];

    const gaps = dividerGaps([...tiles, ...panels]);

    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps.every((gap) => gap >= MIN_GUTTER)).toBe(true);
  });

  it("should_line_up_a_second_row_of_tiles_with_the_first_and_the_heading", async () => {
    const { screen } = await renderShell("/", {
      admin: createTestAdmin(),
      viewport: WIDE,
      home: UserHome,
    });
    await expect.element(screen.getByText("Jobs")).toBeVisible();
    const tiles = [...document.querySelectorAll<HTMLElement>('[data-testid="tile"]')];
    const heading = screen.getByRole("heading", { name: "Needs attention" }).element();
    const lefts = tiles.map((tile) => textLeft(tile));
    const columns = 4;

    for (let index = columns; index < tiles.length; index += 1) {
      expect(Math.abs((lefts[index] ?? 0) - (lefts[index - columns] ?? 0))).toBeLessThan(
        ALIGN_SLACK,
      );
    }
    expect(Math.abs((lefts[0] ?? 0) - textLeft(heading))).toBeLessThan(ALIGN_SLACK);
  });
});
