import type { Admin } from "@admigo/core";
import { describe, expect, it } from "vitest";
import { Cell } from "../../../src/entities/resource";
import type { StatusStyles } from "../../../src/shared/config";
import { createTestAdmin, customer, order, product } from "../../factories";
import { LUMEN_BASE_URL } from "../../msw/lumen";
import { teamflowAdmin } from "../../msw/teamflow";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const ORDERS = "orders";
const MONEY_OVERRIDES = {
  resources: { orders: { fields: { total: { type: "money" as const } } } },
};
const STATUSES: StatusStyles = { "orders.status": { paid: { glyph: "half", hue: "blue" } } };
const TOTAL = 1234.5;
const OLD_DATE = "2025-03-04";
const CUSTOMER_NAME = "Amara Okafor";
const CUSTOMER_EMAIL = "amara@fastmail.com";
const MARK_LABEL = "amex-mark";
const CHIP_HEIGHT = 20;
const EMERALD = "#059669";
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function AmexMark({ variant }: { readonly variant?: "default" | "mono" }) {
  return <svg data-testid={MARK_LABEL} data-variant={variant} />;
}
const RAW_PHONE = "+16078557250";
const FORMATTED_PHONE = "(607) 855-7250";
const CARD_UNION = {
  union: {
    discriminator: "method",
    variants: [
      {
        value: "card",
        label: "Card",
        fields: [
          {
            name: "brand",
            type: "enum" as const,
            label: "Brand",
            nullable: false,
            readOnly: false,
            required: true,
            enumValues: ["visa", "mastercard", "amex"],
            enumLabels: { amex: "American Express" },
          },
          {
            name: "last4",
            type: "string" as const,
            label: "Last four",
            nullable: false,
            readOnly: false,
            required: true,
            constraints: { pattern: "^\\d{4}$" },
          },
        ],
      },
    ],
  },
};

function cell(admin: Admin, fieldName: string, record: Readonly<Record<string, unknown>>) {
  const def = admin.resource(ORDERS).def;
  const field = def.fields.find((candidate) => candidate.name === fieldName);
  if (field === undefined) throw new Error(`orders has no ${fieldName} field`);
  return <Cell def={def} field={field} record={record} />;
}

describe("cells", () => {
  it("should_never_print_an_object_as_text_when_a_text_field_holds_one", async () => {
    const admin = createTestAdmin();
    const def = admin.resource(ORDERS).def;
    const field = {
      name: "summary",
      label: "Summary",
      type: "string" as const,
      nullable: true,
      readOnly: true,
      required: false,
    };
    const record = { ...order(1), summary: { id: 7, name: "Northwind" }, tags: [{ id: 1 }] };

    await renderWithProviders(
      <>
        <Cell def={def} field={field} record={record} />
        <Cell def={def} field={{ ...field, name: "tags" }} record={record} />
      </>,
      { admin },
    );

    expect(document.body.textContent).toContain("Northwind");
    expect(document.body.textContent).not.toContain("[object Object]");
  });

  it("should_mark_every_empty_cell_the_same_way_whatever_the_field_kind", async () => {
    const admin = createTestAdmin([], {
      resources: { orders: { fields: { payment: CARD_UNION } } },
    });
    const FIELDS = ["placed_on", "total", "payment", "status"];
    const record = { ...order(1), placed_on: null, total: null, payment: null };
    const screen = await renderWithProviders(
      <ul>
        {FIELDS.map((name) => (
          <li key={name} data-testid={name}>
            {cell(admin, name, name === "status" ? { ...record, status: null } : record)}
          </li>
        ))}
      </ul>,
      { admin },
    );

    await expect.element(screen.getByTestId("placed_on")).toBeInTheDocument();
    const marks = [...document.querySelectorAll("li")].map((item) => {
      const empty = item.querySelector('[data-slot="cell-empty"]');
      return [empty?.textContent, item.textContent.trim()];
    });
    expect(marks).toEqual(Array.from({ length: FIELDS.length }, () => ["Empty", "Empty"]));
  });

  it("should_name_a_locale_and_a_time_zone_kept_in_text_columns", async () => {
    const admin = teamflowAdmin({});
    const def = admin.resource("profiles").def;
    const field = (name: string) => {
      const found = def.fields.find((candidate) => candidate.name === name);
      if (found === undefined) throw new Error(`profiles has no ${name} field`);
      return found;
    };
    const record = { id: "p1", name: "Ana", locale: "en-GB", timezone: "America/Chicago" };

    const screen = await renderWithProviders(
      <>
        <Cell def={def} field={field("locale")} record={record} />
        <Cell def={def} field={field("timezone")} record={record} />
      </>,
      { admin },
    );

    await expect.element(screen.getByText("British English")).toBeVisible();
    await expect.element(screen.getByText("Chicago (Central Time)")).toBeVisible();
  });

  it("should_format_money_and_dates_per_locale", async () => {
    const admin = createTestAdmin([], MONEY_OVERRIDES);
    const record = order(1, { total: TOTAL, placed_on: OLD_DATE });

    const screen = await renderWithProviders(
      <>
        {cell(admin, "total", record)}
        {cell(admin, "placed_on", record)}
      </>,
      { admin },
    );

    await expect.element(screen.getByText("$1,234.50")).toBeVisible();
    await expect.element(screen.getByText("Mar 4, 2025")).toBeVisible();
    expect(document.body.textContent).not.toMatch(/Today|Yesterday|ago/);
  });

  it("should_render_glyph_and_humanized_label_when_status_is_styled", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(cell(admin, "status", order(1)), {
      admin,
      settings: { statuses: STATUSES },
    });

    await expect.element(screen.getByText("Paid", { exact: true })).toBeVisible();
    expect(document.querySelector('svg[data-hue="blue"]')).not.toBeNull();
  });

  it("should_render_neutral_tag_with_hued_dot_when_enum_has_no_style", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(
      cell(admin, "status", order(1, { status: "shipped" })),
      {
        admin,
      },
    );

    const tag = screen.getByText("Shipped", { exact: true });
    await expect.element(tag).not.toHaveAttribute("data-hue");
    expect(tag.element().parentElement?.querySelector("[data-hue]")).not.toBeNull();
  });

  it("should_show_a_color_as_a_swatch_and_its_name", async () => {
    const admin = createTestAdmin();
    const def = admin.resource("tags").def;
    const field = def.fields.find((candidate) => candidate.name === "color");
    if (field === undefined) throw new Error("No tag color.");

    const screen = await renderWithProviders(
      <Cell def={def} field={field} record={{ id: 1, name: "Sale", color: "amber" }} />,
      { admin },
    );

    await expect.element(screen.getByText("Amber", { exact: true })).toBeVisible();
    const swatch = document.querySelector<HTMLElement>(
      '[data-slot="color-cell"] [data-slot="color-swatch"]',
    );
    expect(swatch?.style.background).toContain("oklch");
  });

  it("should_name_a_hex_color_by_its_hue_and_keep_the_code_on_hover", async () => {
    const def = {
      name: "labels",
      label: "Labels",
      path: "/labels",
      idField: "id",
      fields: [
        {
          name: "color",
          label: "Color",
          type: "string" as const,
          nullable: false,
          readOnly: false,
          required: false,
        },
      ],
      operations: { list: true, get: true, create: true, update: true, delete: true },
    };
    const [field] = def.fields;
    if (field === undefined) throw new Error("No color.");

    const screen = await renderWithProviders(
      <Cell def={def} field={field} record={{ id: 1, color: EMERALD }} />,
    );

    const name = screen.getByText("Green", { exact: true });
    await expect.element(name).toBeVisible();
    expect(name.element().closest("[title]")?.getAttribute("title")).toBe(EMERALD);
    expect(document.body.textContent).not.toContain(EMERALD);
  });

  it("should_show_the_exact_code_when_the_record_names_its_own_color", async () => {
    const field = {
      name: "hex",
      label: "Hex",
      type: "string" as const,
      format: "color",
      nullable: false,
      readOnly: false,
      required: false,
    };
    const def = {
      name: "frame_colors",
      label: "Frame colors",
      path: "/frame-colors",
      idField: "id",
      fields: [{ ...field, name: "name", label: "Name", format: undefined }, field],
      operations: { list: true, get: true, create: true, update: true, delete: true },
    };

    await renderWithProviders(
      <Cell def={def} field={field} record={{ id: 1, name: "Sand", hex: "#D8C8A8" }} />,
    );

    await expect.poll(() => document.body.textContent).toContain("#D8C8A8");
    expect(document.body.textContent).not.toContain("Amber");
  });

  it("should_leave_other_cells_blank_with_a_spoken_label_when_value_is_missing", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(
      cell(admin, "placed_on", order(1, { placed_on: null })),
      {
        admin,
      },
    );

    await expect.element(screen.getByText("Empty")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("—");
  });

  it("should_render_person_name_without_inline_email_when_relation_is_embedded", async () => {
    const admin = createTestAdmin([], {
      resources: { customers: { fields: { email: { type: "email" } } } },
    });
    const customer = { id: 9, name: CUSTOMER_NAME, email: CUSTOMER_EMAIL, phone: null };

    const screen = await renderWithProviders(cell(admin, "customer", order(1, { customer })), {
      admin,
    });

    await expect.element(screen.getByText(CUSTOMER_NAME)).toBeVisible();
    expect(document.body.textContent).not.toContain(CUSTOMER_EMAIL);
  });

  it("should_render_brand_mark_label_and_masked_digits_when_union_is_a_card", async () => {
    const admin = createTestAdmin([], {
      resources: { orders: { fields: { payment: CARD_UNION } } },
    });
    const payment = { method: "card", brand: "amex", last4: "4242" };

    const screen = await renderWithProviders(cell(admin, "payment", order(1, { payment })), {
      admin,
      settings: { marks: { "orders.payment.brand": { amex: { icon: AmexMark } } } },
    });

    await expect.element(screen.getByRole("img", { name: "American Express" })).toBeVisible();
    await expect.element(screen.getByText("•••• 4242")).toBeVisible();
    await expect.element(screen.getByTestId(MARK_LABEL)).toHaveAttribute("data-variant", "default");
  });

  it("should_render_variant_label_and_number_and_leave_the_due_date_to_its_column", async () => {
    const admin = createTestAdmin();
    const payment = { method: "invoice", number: "INV-482193", due_on: OLD_DATE };

    const screen = await renderWithProviders(cell(admin, "payment", order(1, { payment })), {
      admin,
    });

    await expect.element(screen.getByText("Invoice", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("INV-482193")).toBeVisible();
    expect(document.body.textContent).not.toContain("Mar 4");
  });

  it("should_format_a_home_country_phone_nationally_as_a_tel_link", async () => {
    const admin = createTestAdmin();
    const def = admin.resource("customers").def;
    const field = def.fields.find((candidate) => candidate.name === "phone");
    if (field === undefined) throw new Error("customers has no phone field");

    const screen = await renderWithProviders(
      <Cell def={def} field={field} record={customer(1, { phone: RAW_PHONE })} />,
      { admin },
    );

    await expect
      .element(screen.getByRole("link", { name: FORMATTED_PHONE }))
      .toHaveAttribute("href", `tel:${RAW_PHONE}`);
  });

  it("should_mark_a_named_thing_without_an_image_field_with_its_monogram", async () => {
    const admin = createTestAdmin();
    const def = admin.resource("categories").def;
    const field = def.fields.find((candidate) => candidate.name === "name");
    if (field === undefined) throw new Error("categories has no name field");

    const screen = await renderWithProviders(
      <Cell def={def} field={field} record={{ id: 1, name: "Lighting" }} />,
      { admin },
    );

    const name = screen.getByText("Lighting");
    await expect.element(name).toBeVisible();
    const mark = name.element().previousElementSibling;
    expect(mark?.getAttribute("data-shape")).toBe("thing");
    expect(mark?.textContent).toBe("L");
  });

  it("should_letter_a_pictured_product_that_has_no_image_with_its_initial", async () => {
    const admin = createTestAdmin();
    const def = admin.resource("products").def;
    const field = def.fields.find((candidate) => candidate.name === "name");
    if (field === undefined) throw new Error("products has no name field");

    const screen = await renderWithProviders(
      <Cell def={def} field={field} record={product(1, { name: "Halo desk lamp" })} />,
      { admin },
    );

    const name = screen.getByText("Halo desk lamp");
    await expect.element(name).toBeVisible();
    const mark = name.element().previousElementSibling;
    expect(mark?.getAttribute("data-shape")).toBe("thing");
    expect(mark?.textContent).toBe("H");
    expect(mark?.querySelector('[data-slot="hue-dot"]')).toBeNull();
  });

  it("should_show_a_pictured_product_as_a_contained_thumbnail_in_its_title_cell", async () => {
    const admin = createTestAdmin();
    const def = admin.resource("products").def;
    const field = def.fields.find((candidate) => candidate.name === "name");
    if (field === undefined) throw new Error("products has no name field");
    const record = product(1, { name: "Halo desk lamp", image_url: PIXEL });

    await renderWithProviders(<Cell def={def} field={field} record={record} />, { admin });

    await expect
      .poll(() => document.querySelector('[data-slot="avatar-image"]')?.getAttribute("src"))
      .toBe(PIXEL);
    const image = document.querySelector('[data-slot="avatar-image"]');
    expect(image === null ? "" : getComputedStyle(image).objectFit).toBe("contain");
    expect(image?.getAttribute("loading")).toBe("lazy");
  });

  it("should_letter_a_product_whose_image_address_is_broken_without_moving_the_title", async () => {
    const admin = createTestAdmin();
    const def = admin.resource("products").def;
    const field = def.fields.find((candidate) => candidate.name === "name");
    if (field === undefined) throw new Error("products has no name field");
    const record = product(1, { name: "Halo desk lamp", image_url: "/missing/broken.png" });

    const screen = await renderWithProviders(<Cell def={def} field={field} record={record} />, {
      admin,
    });

    const name = screen.getByText("Halo desk lamp");
    await expect.element(name).toBeVisible();
    const before = name.element().getBoundingClientRect().left;
    await expect.poll(() => name.element().previousElementSibling?.textContent).toBe("H");
    expect(name.element().getBoundingClientRect().left).toBe(before);
  });

  it("should_draw_a_styled_status_as_glyph_and_text_without_a_background", async () => {
    const admin = createTestAdmin();

    await renderWithProviders(cell(admin, "status", order(1)), {
      admin,
      settings: { statuses: STATUSES },
    });

    const status = document.querySelector<HTMLElement>('[data-slot="status-text"]');
    expect(status).not.toBeNull();
    expect(getComputedStyle(status ?? document.body).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(document.querySelector('[data-slot="status-pill"]')).toBeNull();
  });

  it("should_write_an_identifier_primary_as_hash_and_number_without_mono", async () => {
    const admin = createTestAdmin();

    const screen = await renderWithProviders(cell(admin, "id", order(22)), { admin });

    const number = screen.getByText("22", { exact: false });
    await expect.element(number).toBeVisible();
    expect(getComputedStyle(number.element()).fontFamily).not.toMatch(/mono/i);
    expect(getComputedStyle(number.element()).fontWeight).toBe("500");
  });

  it("should_keep_a_person_chip_neutral_with_a_16px_lettered_monogram", async () => {
    const admin = createTestAdmin([], {
      resources: { customers: { fields: { email: { type: "email" } } } },
    });
    const buyer = { id: 9, name: CUSTOMER_NAME, email: CUSTOMER_EMAIL, phone: null };

    await renderWithProviders(cell(admin, "customer", order(1, { customer: buyer })), { admin });

    const chip = document.querySelector<HTMLElement>('[data-slot="chip"]');
    expect(chip?.dataset.hue).toBeUndefined();
    expect(chip?.getBoundingClientRect().height).toBe(CHIP_HEIGHT);
    const avatar = chip?.querySelector('[data-slot="avatar"]');
    expect(avatar?.getBoundingClientRect().width).toBe(16);
    expect(avatar?.textContent).toBe(CUSTOMER_NAME.slice(0, 1).toLocaleUpperCase());
    await expect
      .poll(
        () =>
          getComputedStyle(chip ?? document.body).color === getComputedStyle(document.body).color,
      )
      .toBe(true);
  });
});

describe("keyed relations", () => {
  it("should_find_a_related_record_by_the_key_a_foreign_key_holds", async () => {
    const requested: string[] = [];
    const { http, HttpResponse } = await import("msw");
    const admin = createTestAdmin(
      [
        http.get(`${LUMEN_BASE_URL}/categories`, ({ request }) => {
          requested.push(new URL(request.url).search);
          return HttpResponse.json({ data: [{ id: 5, name: "Lamps" }], meta: { total: 1 } });
        }),
      ],
      {
        resources: {
          categories: { idField: "name" },
          products: {
            fields: {
              category_id: {
                relation: { resource: "categories", kind: "belongsTo", embedding: "id", key: "id" },
              },
            },
          },
        },
      },
    );
    const def = admin.resource("products").def;
    const field = def.fields.find((candidate) => candidate.name === "category_id");
    if (field === undefined) throw new Error("products has no category_id");

    const screen = await renderWithProviders(
      <Cell def={def} field={field} record={product(1, { category_id: 5 })} />,
      { admin },
    );

    await expect.element(screen.getByText("Lamps")).toBeVisible();
    expect(requested.join(" ")).toContain("filter%5Bid%5D=5");
  });
});
