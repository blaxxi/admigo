import type { FieldDef } from "@admigo/core";
import { useState } from "react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { createTestAdmin, customer } from "../../factories";
import { http, HttpResponse } from "msw";
import { LUMEN_BASE_URL, lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const PEOPLE = [customer(1, { name: "Ada Lovelace" }), customer(2, { name: "Alan Turing" })];
const BUYERS: FieldDef = {
  name: "buyer_ids",
  type: "list",
  label: "Buyers",
  nullable: false,
  readOnly: false,
  required: false,
  items: {
    name: "buyer_ids",
    type: "relation",
    label: "Buyer",
    nullable: false,
    readOnly: false,
    required: false,
    relation: { resource: "customers", kind: "belongsTo" },
  },
};

function Buyers(): ReactElement {
  const [value, setValue] = useState<unknown>([2]);
  return (
    <>
      <FieldInput
        id="buyers"
        field={BUYERS}
        value={value}
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={setValue}
        onBlur={() => undefined}
      />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  );
}

describe("id list picker", () => {
  it("should_pick_several_records_into_an_id_list_and_remove_them", async () => {
    const admin = createTestAdmin([
      lumen.list("customers", PEOPLE),
      http.get(`${LUMEN_BASE_URL}/customers/:id`, ({ params }) =>
        HttpResponse.json({ data: PEOPLE.find((row) => String(row.id) === params.id) ?? {} }),
      ),
    ]);
    const screen = await renderWithProviders(<Buyers />, { admin });

    await expect.element(screen.getByText("Alan Turing")).toBeVisible();
    await document.querySelector<HTMLElement>("[data-slot=record-picker]")?.click();
    await screen.getByRole("option", { name: /Ada Lovelace/ }).click();
    await expect.element(screen.getByTestId("value")).toHaveTextContent("[2,1]");

    await screen.getByRole("button", { name: "Remove 2" }).click();
    await expect.element(screen.getByTestId("value")).toHaveTextContent("[1]");
  });
});
