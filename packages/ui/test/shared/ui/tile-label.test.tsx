import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { TileLabel } from "@/shared/ui/data";
import "../../../src/app/styles/styles.css";

describe("tile label", () => {
  it("should_mark_the_page_scope_chip_when_a_tile_measures_only_loaded_rows", async () => {
    const screen = await render(<TileLabel text="Average price" scope="page" />);

    expect(screen.container.querySelector("[data-scope=page]")).not.toBeNull();
  });

  it("should_leave_the_scope_unmarked_when_a_tile_measures_every_row", async () => {
    const screen = await render(<TileLabel text="Average price" scope="all" />);

    expect(screen.container.querySelector("[data-scope]")).toBeNull();
  });
});
