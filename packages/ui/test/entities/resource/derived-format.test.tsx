import { deriveValue } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const BASE = { nullable: true, readOnly: false, required: false, type: "string" } as const;
const AMOUNT: FieldDef = {
  ...BASE,
  type: "number",
  name: "amount",
  label: "Amount",
  unitField: "unit",
};
const SHOWN: FieldDef = {
  ...BASE,
  name: "shown",
  label: "Shown",
  readOnly: true,
  derive: {
    cases: [
      { when: { field: "unit", op: "eq", value: "characters" }, value: "{amount|number} chars" },
    ],
    otherwise: "{amount|money}",
  },
};

async function text(record: Readonly<Record<string, unknown>>, raw: string) {
  const admin = createTestAdmin();
  const def = admin.resource("orders").def;
  const screen = await renderWithProviders(
    <span data-testid="value">
      <Cell
        def={{ ...def, fields: [...def.fields, AMOUNT, SHOWN] }}
        field={SHOWN}
        record={{ ...order(1), ...record, shown: raw }}
        value={raw}
      />
    </span>,
    { admin },
  );
  await expect.poll(() => screen.getByTestId("value").element().textContent).not.toBe("");
  return screen.getByTestId("value").element().textContent;
}

describe("derived values in cells", () => {
  it("should_format_money_in_a_derived_case_when_the_row_holds_the_raw_text", async () => {
    expect(await text({ amount: 118.4, unit: "usd" }, "118.4")).toBe("$118.40");
  });

  it("should_group_a_number_in_a_derived_case_when_the_row_holds_the_raw_text", async () => {
    expect(await text({ amount: 46000, unit: "characters" }, "46000 chars")).toBe("46,000 chars");
  });
});

describe("row units in cells", () => {
  const UNIT: FieldDef = {
    ...BASE,
    type: "enum",
    name: "unit",
    label: "Unit",
    enumValues: ["usd", "characters"],
    enumLabels: { characters: "chars" },
  };
  const SHARED_DIGITS = 1;

  async function shown(record: Readonly<Record<string, unknown>>) {
    const admin = createTestAdmin();
    const def = admin.resource("orders").def;
    const screen = await renderWithProviders(
      <span data-testid="value">
        <Cell
          def={{ ...def, fields: [...def.fields, AMOUNT, UNIT] }}
          field={AMOUNT}
          record={{ ...order(1), ...record }}
          digits={SHARED_DIGITS}
        />
      </span>,
      { admin },
    );
    await expect.poll(() => screen.getByTestId("value").element().textContent).not.toBe("");
    return screen.getByTestId("value").element().textContent;
  }

  it("should_write_the_unit_label_of_the_unit_field_without_shared_digits", async () => {
    expect(await shown({ amount: 46000, unit: "characters" })).toBe("46,000 chars");
  });

  it("should_keep_money_rows_in_their_currency_digits", async () => {
    expect(await shown({ amount: 41.8, unit: "usd" })).toBe("$41.80");
  });
});

describe("empty values with a hint", () => {
  it("should_explain_an_empty_value_in_a_tooltip", async () => {
    const admin = createTestAdmin();
    const def = admin.resource("orders").def;
    const field: FieldDef = { ...AMOUNT, emptyText: "—", emptyHint: "Not available from {source}" };
    const screen = await renderWithProviders(
      <Cell
        def={{ ...def, fields: [...def.fields, field] }}
        field={field}
        record={{ ...order(1), amount: null, source: "API" }}
      />,
      { admin },
    );

    await screen.getByText("—").hover();

    await expect.element(screen.getByText("Not available from API")).toBeVisible();
  });

  it("should_leave_an_empty_value_plain_when_its_hint_has_nothing_to_say", async () => {
    const admin = createTestAdmin();
    const def = admin.resource("orders").def;
    const field: FieldDef = { ...AMOUNT, emptyText: "—", emptyHint: "{source}" };
    await renderWithProviders(
      <Cell
        def={{ ...def, fields: [...def.fields, field] }}
        field={field}
        record={{ ...order(1), amount: null, source: null }}
      />,
      { admin },
    );

    expect(document.querySelector('[data-slot="hint"]')).toBeNull();
  });
});

describe("lists written as text", () => {
  it("should_join_a_list_of_values_into_one_line_of_text_when_shown_as_text", async () => {
    const admin = createTestAdmin();
    const def = admin.resource("orders").def;
    const marks: FieldDef = {
      ...BASE,
      type: "list",
      name: "marks",
      label: "Marks",
      readOnly: true,
      items: {
        ...BASE,
        type: "enum",
        name: "mark",
        label: "Mark",
        enumValues: ["owned", "wanted", "tested"],
        enumLabels: { owned: "Owned", wanted: "Wants to test", tested: "Tested" },
      },
    };
    const screen = await renderWithProviders(
      <span data-testid="value">
        <Cell
          def={{ ...def, fields: [...def.fields, marks] }}
          field={marks}
          record={{ ...order(1), marks: ["owned", "wanted", "tested"] }}
        />
      </span>,
      { admin, settings: { fields: { orders: { marks: { as: "text" } } } } },
    );

    await expect
      .poll(() => screen.getByTestId("value").element().textContent)
      .toBe("Owned · Wants to test · Tested");
    expect(document.querySelector('[data-slot="tag"]')).toBeNull();
  });
});

describe("chips of a list of objects", () => {
  it.each(["url", "image"] as const)(
    "should_show_each_item_with_its_image_and_its_name_when_the_picture_is_a_%s",
    async (picture) => {
      const admin = createTestAdmin();
      const def = admin.resource("orders").def;
      const products: FieldDef = {
        ...BASE,
        type: "list",
        name: "products",
        label: "Products",
        readOnly: true,
        items: {
          ...BASE,
          type: "object",
          name: "product",
          label: "Product",
          fields: [
            { ...BASE, name: "name", label: "Name" },
            { ...BASE, type: picture, name: "thumbnail_url", label: "Thumbnail" },
          ],
        },
      };
      const PIXEL =
        "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
      const screen = await renderWithProviders(
        <Cell
          def={{ ...def, fields: [...def.fields, products] }}
          field={products}
          record={{
            ...order(1),
            products: [
              { name: "Brass", thumbnail_url: PIXEL },
              { name: "Oak Nook", thumbnail_url: PIXEL },
            ],
          }}
        />,
        {
          admin,
          settings: {
            fields: {
              orders: { products: { item: { title: "{name}", image: "{thumbnail_url}" } } },
            },
          },
        },
      );

      await expect.element(screen.getByText("Brass")).toBeVisible();
      const chip = screen.getByText("Brass").element().closest('[data-slot="tag"]');
      expect(chip?.querySelector("img")?.getAttribute("src")).toBe(PIXEL);
    },
  );
});

describe("derived summaries over a nested payload", () => {
  const MICROS = { scale: "minor", exponent: 6, encoding: "string", currency: "USD" } as const;
  const PAYLOAD: FieldDef = {
    ...BASE,
    type: "json",
    name: "payload",
    label: "Payload",
    fields: [
      {
        ...BASE,
        type: "money",
        name: "amount",
        label: "Amount",
        money: { ...MICROS, sign: "always" },
      },
      {
        ...BASE,
        type: "object",
        name: "next",
        label: "Next",
        fields: [{ ...BASE, type: "money", name: "price", label: "Price", money: MICROS }],
      },
    ],
  };
  const SUMMARY: FieldDef = {
    ...BASE,
    name: "summary",
    label: "Summary",
    readOnly: true,
    derive: {
      cases: [
        {
          when: { field: "action", op: "eq", value: "balance.adjust" },
          value: "{payload.amount|money}",
        },
        {
          when: { field: "action", op: "eq", value: "plan.set" },
          value: "{payload.plan} · {payload.next.price|money}",
        },
        {
          when: { field: "action", op: "eq", value: "load.check" },
          value: "{payload.share|percent}",
        },
      ],
      otherwise: "",
    },
  };

  async function summary(record: Readonly<Record<string, unknown>>) {
    const admin = createTestAdmin();
    const def = admin.resource("orders").def;
    const screen = await renderWithProviders(
      <span data-testid="value">
        <Cell
          def={{ ...def, fields: [...def.fields, PAYLOAD, SUMMARY] }}
          field={SUMMARY}
          record={{ ...order(1), ...record }}
        />
      </span>,
      { admin },
    );
    await expect.poll(() => screen.getByTestId("value").element().textContent).not.toBe("");
    return screen.getByTestId("value").element().textContent;
  }

  it("should_sign_exact_micro_money_read_from_a_nested_payload_path", async () => {
    expect(await summary({ action: "balance.adjust", payload: { amount: "-2500000" } })).toBe(
      "−$2.50",
    );
  });

  it("should_format_money_two_levels_deep_beside_plain_text", async () => {
    expect(
      await summary({
        action: "plan.set",
        payload: { plan: "Starter", next: { price: "19990000" } },
      }),
    ).toBe("Starter · $19.99");
  });

  it("should_format_a_percent_from_the_payload", async () => {
    expect(await summary({ action: "load.check", payload: { share: 0.042 } })).toBe("4.2%");
  });

  it("should_drop_trailing_zeros_from_a_template_percent", async () => {
    expect(await summary({ action: "load.check", payload: { share: 0 } })).toBe("0%");
  });
});

describe("derived text over micro-unit money", () => {
  const MICROS = { scale: "minor", exponent: 6, encoding: "string", currency: "USD" } as const;
  const PRICE: FieldDef = {
    ...BASE,
    type: "money",
    name: "price_micros",
    label: "Price",
    money: MICROS,
  };
  const PRICE_TEXT: FieldDef = {
    ...BASE,
    name: "price_text",
    label: "Price text",
    readOnly: true,
    derive: { cases: [], otherwise: "{price_micros}" },
  };
  const AMOUNT: FieldDef = {
    ...BASE,
    type: "money",
    name: "amount",
    label: "Amount",
    readOnly: true,
    money: { ...MICROS, sign: "always" },
    derive: { template: "{payload.amount_micros}" },
  };
  const NOTE: FieldDef = {
    ...BASE,
    name: "note",
    label: "Note",
    readOnly: true,
    derive: { template: "Adjusted by {amount|money}" },
  };
  const KIND: FieldDef = { ...BASE, name: "kind", label: "Kind", secondary: "{note}" };
  const FIELDS = [PRICE, PRICE_TEXT, AMOUNT, NOTE, KIND];

  async function shown(field: FieldDef, record: Readonly<Record<string, unknown>>) {
    const admin = createTestAdmin();
    const def = admin.resource("orders").def;
    const full = { ...def, fields: [...def.fields, ...FIELDS] };
    const row = full.fields.reduce<Readonly<Record<string, unknown>>>(
      (current, item) =>
        item.derive === undefined
          ? current
          : { ...current, [item.name]: deriveValue(item, current, { fields: full.fields }) },
      { ...order(1), ...record },
    );
    const screen = await renderWithProviders(
      <span data-testid="value">
        <Cell def={full} field={field} record={row} />
      </span>,
      { admin },
    );
    await expect.poll(() => screen.getByTestId("value").element().textContent).not.toBe("");
    return screen.getByTestId("value").element().textContent;
  }

  it("should_format_a_money_field_a_derived_template_names", async () => {
    expect(await shown(PRICE_TEXT, { price_micros: "2000" })).toBe("$0.002");
  });

  it("should_format_a_derived_money_field_inside_another_template", async () => {
    expect(await shown(NOTE, { payload: { amount_micros: "-10000" } })).toBe("Adjusted by −$0.01");
  });

  it("should_format_derived_money_in_a_secondary_line_over_a_derived_field", async () => {
    expect(await shown(KIND, { kind: "adjust", payload: { amount_micros: "-10000" } })).toContain(
      "Adjusted by −$0.01",
    );
  });

  it("should_format_a_derived_money_field_on_its_own", async () => {
    expect(await shown(AMOUNT, { payload: { amount_micros: "-10000" } })).toBe("−$0.01");
  });
});
