import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { RecordForm } from "../../../src/features/edit-record";
import { createTestAdmin } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const HINT = "Shown on the invoice header.";
const LABEL = "Company";
const SUBMIT = "Save account";

function accountsAdmin() {
  const field = (name: string, extra: Partial<FieldDef>): FieldDef => ({
    name,
    type: "string",
    label: name,
    nullable: true,
    readOnly: false,
    required: false,
    ...extra,
  });
  return createTestAdmin([], {
    resources: {
      accounts: {
        label: "Accounts",
        path: "/accounts",
        idField: "id",
        operations: { list: true, get: true, create: true, update: true, delete: false },
        fields: [
          field("id", { type: "integer", readOnly: true }),
          field("company", { label: LABEL, required: true, nullable: false, description: HINT }),
        ],
      },
    },
  });
}

async function accountForm() {
  const admin = accountsAdmin();
  return renderWithProviders(
    <RecordForm
      form={admin.resource("accounts").form("create")}
      fieldLabel={(shown) => shown.label}
      enumLabel={(_field, value) => String(value)}
      submitLabel={SUBMIT}
      resource="accounts"
      layout="dialog"
      onSubmit={async () => undefined}
    />,
    { admin },
  );
}

function describedText(input: Element | null): string {
  const ids = input?.getAttribute("aria-describedby")?.split(" ") ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
}

describe("field hint and error", () => {
  it("should_replace_the_hint_with_the_error_when_the_field_is_invalid", async () => {
    const screen = await accountForm();
    const input = screen.getByRole("textbox", { name: LABEL });
    await expect.element(screen.getByText(HINT)).toBeVisible();

    await screen.getByRole("button", { name: SUBMIT }).click();

    await expect.element(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(HINT).query()).toBeNull();
    const described = describedText(input.element());
    expect(described).not.toContain(HINT);
    expect(described.trim()).not.toBe("");
  });

  it("should_bring_the_hint_back_when_the_error_clears", async () => {
    const screen = await accountForm();
    const input = screen.getByRole("textbox", { name: LABEL });
    await screen.getByRole("button", { name: SUBMIT }).click();
    await expect.element(input).toHaveAttribute("aria-invalid", "true");

    await input.fill("Northwind");
    await input.element().dispatchEvent(new FocusEvent("blur"));

    await expect.element(screen.getByText(HINT)).toBeVisible();
    expect(describedText(input.element())).toBe(HINT);
  });
});
