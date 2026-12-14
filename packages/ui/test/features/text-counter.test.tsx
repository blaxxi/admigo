import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const HINT = "Visible to admins only.";

describe("bounded prose in an action form", () => {
  it("should_count_trimmed_text_beside_the_hint", async () => {
    await renderShell(`/accounts/${ACCOUNT_ID}?action=adjustAccount`, {
      admin: accountsAdmin(accountHandlers(accountsState()), {
        operations: {
          adjustAccount: {
            fields: {
              note: { format: "multiline", description: HINT, constraints: { maxLength: 500 } },
            },
          },
        },
      }),
    });
    const dialog = page.getByRole("dialog");
    const count = () =>
      document.querySelector<HTMLElement>('[data-field="note"] [data-slot="field-count"]');

    await expect.element(dialog.getByText(HINT)).toBeVisible();
    await expect.poll(() => count()?.textContent).toBe("0/500");
    await expect
      .poll(() => {
        const shown = count();
        return shown === null ? undefined : getComputedStyle(shown).visibility;
      })
      .toBe("visible");
    await dialog.getByLabelText(/^Note/).fill("  hi  ");

    await expect.poll(() => count()?.textContent).toBe("2/500");
  });

  it("should_write_the_count_into_the_hint_where_it_names_it", async () => {
    await renderShell(`/accounts/${ACCOUNT_ID}?action=adjustAccount`, {
      admin: accountsAdmin(accountHandlers(accountsState()), {
        operations: {
          adjustAccount: {
            fields: {
              note: {
                format: "multiline",
                description: `{count} / {limit}. ${HINT}`,
                constraints: { maxLength: 500 },
              },
            },
          },
        },
      }),
    });
    const dialog = page.getByRole("dialog");

    await expect.element(dialog.getByText(`0 / 500. ${HINT}`)).toBeVisible();
    expect(document.querySelectorAll('[data-field="note"] [data-slot="field-count"]')).toHaveLength(
      0,
    );
    await dialog.getByLabelText(/^Note/).fill("  hi  ");

    await expect.element(dialog.getByText(`2 / 500. ${HINT}`)).toBeVisible();
  });
});
