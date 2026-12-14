import type { FieldDef } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { createTestAdmin, customer } from "../../factories";
import { LUMEN_BASE_URL, lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const ANN = { id: 31, name: "Ann Archer", email: "ann@example.com" };
const BEN = { id: 32, name: "Ben Baker", email: "ben@example.com" };
const PARENTS = [
  customer(1, { name: "Acme", members: [ANN, BEN] }),
  customer(2, { name: "Globex", members: [] }),
];
const MEMBER: FieldDef = {
  name: "member_id",
  type: "relation",
  label: "Member",
  nullable: true,
  readOnly: false,
  required: false,
  relation: { resource: "customers", kind: "belongsTo" },
};
const ROWS = { rows: { customers: { children: "members", resource: "users" } } };

function Member(): ReactElement {
  const [value, setValue] = useState<unknown>(null);
  return (
    <>
      <FieldInput
        id="member"
        field={MEMBER}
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

describe("relation pickers with nested rows", () => {
  it("should_expand_a_parent_row_and_pick_only_its_children", async () => {
    const admin = createTestAdmin([
      lumen.list("customers", PARENTS),
      lumen.list("users", [BEN]),
      http.get(`${LUMEN_BASE_URL}/users/:id`, ({ params }) =>
        HttpResponse.json({ data: [ANN, BEN].find((row) => String(row.id) === params.id) ?? {} }),
      ),
    ]);
    const screen = await renderWithProviders(<Member />, { admin, settings: ROWS });

    await document.querySelector<HTMLElement>("[data-slot=record-picker]")?.click();
    const parent = screen.getByRole("treeitem", { name: /Acme/ });
    await expect.element(parent).toHaveAttribute("aria-disabled", "true");
    await expect.element(parent).toHaveAttribute("aria-expanded", "true");
    await screen.getByRole("treeitem", { name: /Ben Baker/ }).click();

    await expect.element(screen.getByTestId("value")).toHaveTextContent("32");
    await expect
      .poll(() => document.querySelector("[data-slot=record-picker]")?.textContent)
      .toContain("Ben Baker");
  });
});
