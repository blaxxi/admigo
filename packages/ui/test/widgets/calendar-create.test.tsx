import { format } from "date-fns";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { FIXED_NOW, fixClock, freeClock } from "../clock";
import { teamflowAdmin } from "../msw/teamflow";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const DAY_NUMBER = "d";

describe("calendar day creation", () => {
  beforeEach(() => fixClock());
  afterEach(() => freeClock());

  it("should_open_a_quick_create_from_the_keyboard_on_a_day", async () => {
    const { screen } = await renderShell("/tasks?view=calendar", {
      admin: teamflowAdmin({ tasks: [] }),
      views: {},
    });
    const add = screen.getByRole("button", {
      name: new RegExp(`^Add task on .*\\b${format(FIXED_NOW, DAY_NUMBER)},`),
    });
    await expect.element(add.first()).toBeInTheDocument();

    add.first().element().focus();
    await userEvent.keyboard("{Enter}");

    await expect.element(screen.getByRole("dialog")).toBeVisible();
  });
});
