import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { RecordForm } from "../../../src/features/edit-record";
import { createTestAdmin, customer } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const library = vi.hoisted(() => {
  let release = (): void => undefined;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release: () => release() };
});

vi.mock("libphonenumber-js", async () => {
  await library.ready;
  return import("libphonenumber-js/min");
});

const INVALID_PHONE = "+1607";
const PHONE_ERROR = "Enter a valid phone number";

function labelOf(field: FieldDef): string {
  return field.label;
}

describe("phone validation before the phone library loads", () => {
  it("should_show_the_phone_error_when_an_invalid_phone_is_submitted_before_the_library_loads", async () => {
    const onSubmit = vi.fn<(values: Record<string, unknown>) => Promise<undefined>>(
      async () => undefined,
    );
    const admin = createTestAdmin();
    const screen = await renderWithProviders(
      <RecordForm
        form={admin.resource("customers").form("update")}
        record={customer(1, { phone: null })}
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={onSubmit}
      />,
      { admin },
    );

    await screen.getByLabelText(/^phone/i).fill(INVALID_PHONE);
    await screen.getByRole("button", { name: "Save changes" }).click();
    library.release();

    await expect.element(screen.getByText(PHONE_ERROR).first()).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
