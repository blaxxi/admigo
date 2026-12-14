import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { useState } from "react";
import type { ReactElement } from "react";
import { Dialog, useShortcut } from "../../../src";
import { renderShell } from "../../shell";
import "../../../src/app/styles/styles.css";

function NotePage(): ReactElement {
  const [saved, setSaved] = useState(0);
  useShortcut("Shift+S", () => setSaved((count) => count + 1), { label: "Save the note" });
  return <p data-testid="saved">{saved}</p>;
}

function PictureStepper(): ReactElement {
  const [index, setIndex] = useState(0);
  useShortcut("ArrowRight", () => setIndex((value) => value + 1), { label: "Next picture" });
  return <p data-testid="picture">{index}</p>;
}

describe("useShortcut", () => {
  it("should_run_the_handler_when_bound_inside_an_open_dialog", async () => {
    const { screen } = await renderShell("/pictures", {
      pages: [
        {
          path: "/pictures",
          element: (
            <Dialog title="Picture" open onOpenChange={() => undefined}>
              <PictureStepper />
            </Dialog>
          ),
        },
      ],
    });
    await expect.element(screen.getByTestId("picture")).toHaveTextContent("0");

    await userEvent.keyboard("{ArrowRight}");
    await expect.element(screen.getByTestId("picture")).toHaveTextContent("1");
  });

  it("should_leave_the_key_to_a_text_field_inside_the_dialog", async () => {
    const { screen } = await renderShell("/pictures", {
      pages: [
        {
          path: "/pictures",
          element: (
            <Dialog title="Picture" open onOpenChange={() => undefined}>
              <PictureStepper />
              <input aria-label="Note" />
            </Dialog>
          ),
        },
      ],
    });
    await userEvent.click(screen.getByRole("textbox", { name: "Note" }));

    await userEvent.keyboard("{ArrowRight}");
    await userEvent.keyboard("{Shift>}S{/Shift}");
    await expect.element(screen.getByRole("textbox", { name: "Note" })).toHaveValue("S");
    await expect.element(screen.getByTestId("picture")).toHaveTextContent("0");
  });

  it("should_run_the_handler_and_list_the_shortcut_in_the_sheet", async () => {
    const { screen } = await renderShell("/notes", {
      pages: [{ path: "/notes", element: <NotePage /> }],
    });
    await expect.element(screen.getByTestId("saved")).toHaveTextContent("0");

    await userEvent.keyboard("{Shift>}S{/Shift}");
    await expect.element(screen.getByTestId("saved")).toHaveTextContent("1");

    await userEvent.keyboard("?");
    await expect.element(screen.getByRole("dialog").getByText("Save the note")).toBeVisible();
  });
});
