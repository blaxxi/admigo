import { AdminError } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { ListError } from "../../src/widgets/resource-table/ui/list-error";
import { renderWithProviders } from "../render";
import "../../src/app/styles/styles.css";

const RETRY = { name: "Try again" } as const;
const RESET = { name: "Reset view" } as const;
const MESSAGE = "Sort is not allowed";

const LABELS: Readonly<Record<string, string>> = { status: "Status" };

function renderError(kind: AdminError["kind"], fieldErrors?: Readonly<Record<string, string[]>>) {
  return renderWithProviders(
    <ListError
      error={
        new AdminError(kind, MESSAGE, {
          formError: MESSAGE,
          ...(fieldErrors === undefined ? {} : { fieldErrors }),
        })
      }
      resourceLabel="orders"
      fieldLabel={(name) => LABELS[name]}
      onRetry={() => undefined}
      onReset={() => undefined}
    />,
  );
}

describe("list error", () => {
  it.each(["validation", "notFound", "unsupported"] as const)(
    "should_offer_only_reset_when_retrying_%s_would_fail_again",
    async (kind) => {
      const screen = await renderError(kind);

      await expect.element(screen.getByRole("button", RESET)).toBeVisible();
      await expect.element(screen.getByRole("button", RETRY)).not.toBeInTheDocument();
    },
  );

  it.each(["server", "conflict"] as const)(
    "should_offer_retry_and_reset_when_%s_may_pass_on_retry",
    async (kind) => {
      const screen = await renderError(kind);

      await expect.element(screen.getByRole("button", RETRY)).toBeVisible();
      await expect.element(screen.getByRole("button", RESET)).toBeVisible();
    },
  );

  it("should_name_the_rejected_filter_by_its_label_and_hide_the_backend_message", async () => {
    const screen = await renderError("validation", {
      "filter.status": ["The selected filter.status is invalid."],
    });

    await expect
      .element(screen.getByText("The Status filter can’t be applied here."))
      .toBeVisible();
    await expect.element(screen.getByText("Couldn’t load orders")).toBeVisible();
    expect(document.body.textContent).not.toContain(MESSAGE);
    expect(document.body.textContent).not.toContain("filter.status");
  });

  it.each(["server", "validation", "unsupported"] as const)(
    "should_show_a_friendly_text_instead_of_the_backend_message_when_%s_fails",
    async (kind) => {
      const screen = await renderError(kind);

      await expect.element(screen.getByText("Couldn’t load orders")).toBeVisible();
      expect(document.body.textContent).not.toContain(MESSAGE);
    },
  );
});
