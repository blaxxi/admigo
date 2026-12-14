import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ACCOUNT_ID, accountHandlers, accountsAdmin, accountsState } from "../fixtures/accounts";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const ADJUST = "Adjust credit";
const HINT = "Positive amounts add credit, negative amounts take it back from the balance.";
const FULL = 0.98;
const WIDE = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
const PHONE_CONTENT = 326;
const PHONE_MARGINS = 32;
const DIALOG_WIDTHS = { sm: 448, md: 576, lg: 672 } as const;
const PAIRED = { sections: [{ title: "Change", fields: [["deltaMicros", "note"]] }] };

async function openDialog(form: object = {}, viewport: { width: number; height: number } = WIDE) {
  const { screen } = await renderShell(`/accounts/${ACCOUNT_ID}`, {
    viewport,
    admin: accountsAdmin(accountHandlers(accountsState()), {
      resources: { accounts: { relations: { entries: { showEmpty: true } } } },
      operations: {
        adjustAccount: {
          label: ADJUST,
          resource: "accounts-entries",
          placement: ["list"],
          input: { kind: "adjustment" },
          fields: { deltaMicros: { label: "Amount", description: HINT } },
          form,
        },
      },
    }),
  });
  await screen.getByRole("button", { name: ADJUST }).click();
  await expect.element(page.getByRole("dialog").getByLabelText(/^Amount/)).toBeVisible();
}

function width(element: Element | null | undefined): number {
  return element?.getBoundingClientRect().width ?? 0;
}

function dialogParts() {
  const dialog = document.querySelector('[role="dialog"]');
  const form = dialog?.querySelector("form");
  const shells = [...(form?.querySelectorAll('[data-slot="field-shell"], input') ?? [])].map(
    (control) => control.closest('[data-slot="field-shell"]') ?? control,
  );
  return { dialog, form, shells: [...new Set(shells)] };
}

describe("fields inside a dialog", () => {
  it("should_give_a_short_field_and_its_hint_the_full_content_width", async () => {
    await openDialog();
    const form = document.querySelector('[role="dialog"] form');
    const row = form?.querySelector('[data-field="deltaMicros"]');
    const hint = [...(row?.querySelectorAll("p, span") ?? [])].find(
      (node) => node.textContent === HINT,
    );

    expect(width(row)).toBeGreaterThan(width(form) * FULL);
    expect(width(hint)).toBeGreaterThan(width(form) * FULL);
  });

  it.each([
    ["wide", WIDE],
    ["phone", PHONE],
  ] as const)(
    "should_stretch_every_lone_control_to_the_content_width_on_a_%s_screen",
    async (_name, viewport) => {
      await openDialog({}, viewport);
      const { form, shells } = dialogParts();

      expect(shells.length).toBeGreaterThan(1);
      for (const shell of shells) expect(width(shell)).toBeGreaterThan(width(form) * FULL);
    },
  );

  it("should_leave_the_phone_dialog_content_at_the_screen_width_minus_its_insets", async () => {
    await openDialog({}, PHONE);
    const { form } = dialogParts();

    expect(Math.round(width(form))).toBe(PHONE_CONTENT);
  });

  it("should_pair_two_short_fields_on_one_line_of_the_dialog", async () => {
    await openDialog(PAIRED);
    const form = document.querySelector('[role="dialog"] form');
    const amount = form?.querySelector('[data-field="deltaMicros"]')?.getBoundingClientRect();
    const note = form?.querySelector('[data-field="note"]')?.getBoundingClientRect();

    expect(amount?.top).toBe(note?.top);
    expect((amount?.width ?? 0) + (note?.width ?? 0)).toBeGreaterThan(width(form) * 0.9);
  });

  it("should_fill_each_half_of_a_pair_with_its_control", async () => {
    await openDialog(PAIRED);
    const form = document.querySelector('[role="dialog"] form');
    for (const name of ["deltaMicros", "note"]) {
      const row = form?.querySelector(`[data-field="${name}"]`);
      const shell = row?.querySelector('[data-slot="field-shell"]') ?? row?.querySelector("input");
      expect(width(shell)).toBeGreaterThan(width(row) * FULL);
    }
  });
});

describe("dialog width", () => {
  it("should_keep_a_form_without_sections_small", async () => {
    await openDialog();

    expect(width(dialogParts().dialog)).toBe(DIALOG_WIDTHS.sm);
  });

  it("should_widen_a_form_with_paired_fields_to_the_large_width", async () => {
    await openDialog(PAIRED);

    expect(width(dialogParts().dialog)).toBe(DIALOG_WIDTHS.lg);
  });

  it("should_widen_a_form_with_sections_but_no_pairs_to_the_medium_width", async () => {
    await openDialog({ sections: [{ title: "Change", fields: ["deltaMicros", "note"] }] });

    expect(width(dialogParts().dialog)).toBe(DIALOG_WIDTHS.md);
  });

  it.each(Object.entries(DIALOG_WIDTHS))(
    "should_use_the_%s_width_the_operation_asks_for",
    async (size, pixels) => {
      await openDialog({ ...PAIRED, width: size });

      expect(width(dialogParts().dialog)).toBe(pixels);
    },
  );

  it("should_keep_the_phone_dialog_inside_the_screen_whatever_the_width", async () => {
    await openDialog({ ...PAIRED, width: "lg" }, PHONE);

    expect(width(dialogParts().dialog)).toBe(PHONE.width - PHONE_MARGINS);
  });
});
