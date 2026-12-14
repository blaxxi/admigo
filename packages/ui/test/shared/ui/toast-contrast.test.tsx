import { describe, expect, it } from "vitest";
import { toast } from "../../../src/shared/ui/ding";
import { axeInBothSchemes } from "../../axe";
import { settled } from "../../settled";
import { renderShell } from "../../shell";
import { clearToasts, toastTitle } from "../../toast";
import "../../../src/app/styles/styles.css";

const TONES = ["success", "error", "warning", "info"] as const;

describe("toast contrast", () => {
  it.each(TONES)("should_pass_axe_in_light_and_dark_for_a_%s_toast", async (tone) => {
    await renderShell("/");
    toast[tone]("Saved the order", {
      description: "The server answered with a longer explanation.",
      meta: "2 min ago",
      secondary: { label: "Details", onClick: () => undefined },
    });
    await expect.poll(() => document.querySelector(".tst-desc")).not.toBeNull();
    await expect.poll(() => toastTitle()?.textContent).toContain("Saved the order");

    await settled();
    try {
      expect(await axeInBothSchemes()).toEqual({ light: [], dark: [] });
    } finally {
      await clearToasts();
    }
  });

  it.each(TONES)("should_pass_axe_for_a_%s_toast_that_settles_a_pending_one", async (tone) => {
    await renderShell("/");
    const id = toast.loading("Creating the order");
    toast.update(id, {
      type: tone,
      title: "Saved the order",
      description: "The server answered with a longer explanation.",
    });
    await expect.poll(() => document.querySelector(".tst-desc")).not.toBeNull();

    await settled();
    try {
      expect(await axeInBothSchemes()).toEqual({ light: [], dark: [] });
    } finally {
      await clearToasts();
    }
  });
});
