import type { FieldDef } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { createTestAdmin, customer } from "../../factories";
import { LUMEN_BASE_URL, lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const CATEGORIES = [{ id: 7, name: "Beta testers", parent_id: null }];
const MEMBER_IDS = [3, 4];
const FOUND = [
  customer(11, { name: "Parcel 11 · archived", vip: true }),
  customer(12, { name: "Parcel 12 · live", vip: false }),
];

function audience(pick: FieldDef["pick"]): FieldDef {
  return {
    name: "user_ids",
    type: "list",
    label: "Users",
    nullable: false,
    readOnly: false,
    required: false,
    items: {
      name: "item",
      type: "integer",
      label: "User",
      nullable: false,
      readOnly: false,
      required: false,
    },
    pick,
  };
}

const GROUP = audience([
  {
    label: "Add a group's members",
    operationId: "categories.show",
    from: { resource: "categories", param: "category" },
    path: "data.member_ids",
  },
]);
const LOOKUP = audience([
  {
    label: "Find by SKU",
    operationId: "customers.index",
    search: "filter[search]",
    path: "data",
    valueField: "id",
    labelField: "name",
    preselectWhen: { field: "vip", op: "eq", value: true },
  },
]);

function Field({
  field,
  start,
}: {
  readonly field: FieldDef;
  readonly start: unknown;
}): ReactElement {
  const [value, setValue] = useState<unknown>(start);
  return (
    <>
      <FieldInput
        id="users"
        field={field}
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

describe("pick sources on list fields", () => {
  it("should_add_every_member_of_a_picked_group_once", async () => {
    const admin = createTestAdmin([
      lumen.list("categories", CATEGORIES),
      http.get(`${LUMEN_BASE_URL}/categories/7`, () =>
        HttpResponse.json({ data: { ...CATEGORIES[0], member_ids: MEMBER_IDS } }),
      ),
    ]);
    const screen = await renderWithProviders(<Field field={GROUP} start={[1, 3]} />, { admin });

    await screen.getByRole("button", { name: "Add a group's members" }).click();
    await document.querySelector<HTMLElement>("[role=dialog] [data-slot=record-picker]")?.click();
    await screen.getByRole("option", { name: /Beta testers/ }).click();

    await expect.element(screen.getByTestId("value")).toHaveTextContent("[1,3,4]");
  });

  it("should_look_up_then_pick_with_preselected_rows_and_select_all", async () => {
    const admin = createTestAdmin([lumen.list("customers", FOUND)]);
    const screen = await renderWithProviders(<Field field={LOOKUP} start={[]} />, { admin });

    await screen.getByRole("button", { name: "Find by SKU" }).click();
    await userEvent.fill(screen.getByRole("textbox", { name: "Search term" }), "LMP123");
    await screen.getByRole("button", { name: "Search" }).click();

    await expect.element(screen.getByText("2 found · 1 selected")).toBeVisible();
    await screen.getByRole("button", { name: "Select all" }).click();
    await screen.getByRole("button", { name: "Add 2" }).click();

    await expect.element(screen.getByTestId("value")).toHaveTextContent("[11,12]");
  });
});
