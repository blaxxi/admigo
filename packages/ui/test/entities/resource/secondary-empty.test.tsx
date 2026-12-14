import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const NOTE: FieldDef = {
  name: "note",
  label: "Note",
  type: "string",
  nullable: true,
  readOnly: false,
  required: false,
  secondary: "Ref {reference}",
  secondaryLayout: "below",
};

describe("a secondary line under an empty value", () => {
  it("should_keep_the_secondary_line_when_the_main_value_is_empty", async () => {
    const admin = createTestAdmin();
    const def = admin.resource("orders").def;
    const screen = await renderWithProviders(
      <span data-testid="value">
        <Cell
          def={{ ...def, fields: [...def.fields, NOTE] }}
          field={NOTE}
          record={{ ...order(1), note: null, reference: "R-7" }}
        />
      </span>,
      { admin },
    );

    await expect.element(screen.getByText("Ref R-7")).toBeVisible();
  });
});
