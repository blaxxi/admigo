import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, customer, order } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const OWNER: FieldDef = {
  name: "ownerEmail",
  label: "Owner",
  type: "email",
  nullable: true,
  readOnly: true,
  required: false,
};

async function shown(
  resource: "orders" | "customers",
  value: string,
  field: FieldDef = OWNER,
): Promise<HTMLElement> {
  const admin = createTestAdmin();
  const record = resource === "orders" ? order(1) : customer(1);
  const screen = await renderWithProviders(
    <span data-testid="cell" className="block w-80">
      <Cell
        def={admin.resource(resource).def}
        field={field}
        record={{ ...record, [field.name]: value }}
      />
    </span>,
    { admin },
  );
  await expect.element(screen.getByTestId("cell")).toBeInTheDocument();
  return screen.getByTestId("cell").element() as HTMLElement;
}

describe("email cells", () => {
  it("should_show_a_person_chip_when_an_email_names_someone_other_than_the_record", async () => {
    const cell = await shown("orders", "dana.ruiz@cedar.test");

    expect(cell.querySelector('[data-shape="person"]')?.textContent).toBe("D");
    expect(cell.querySelector("a")?.getAttribute("href")).toBe("mailto:dana.ruiz@cedar.test");
  });

  it("should_not_repeat_the_avatar_when_the_record_is_the_person", async () => {
    const cell = await shown("customers", "dana.ruiz@cedar.test", { ...OWNER, name: "email" });

    expect(cell.querySelector('[data-shape="person"]')).toBeNull();
  });

  it("should_show_a_masked_address_as_plain_text_without_a_mail_link", async () => {
    const cell = await shown("orders", "d•••@cedar.test");

    expect(cell.querySelector("a")).toBeNull();
    expect(cell.textContent).toContain("d•••@cedar.test");
  });
});
