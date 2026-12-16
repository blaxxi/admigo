import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { RecordForm } from "../../../src/features/edit-record";
import { Cell } from "../../../src/entities/resource";
import { createTestAdmin, customer, lumenSpecWith, order, product } from "../../factories";
import { lumen } from "../../msw/lumen";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const CATEGORY_TREE = {
  resources: {
    categories: {
      fields: {
        parent_id: {
          label: "Parent",
          type: "relation" as const,
          relation: { resource: "categories", kind: "belongsTo" as const },
        },
      },
    },
    products: { fields: { price: { type: "money" as const } } },
  },
};
const CATEGORIES = [
  { id: 1, name: "Lighting", parent_id: null },
  { id: 2, name: "Desk lamps", parent_id: 1 },
  { id: 3, name: "Floor lamps", parent_id: 1 },
];
const PRICE = 177.9;
const FIELD_CLEARANCE_PX = 24;
const PAGE_FORM_PX = 900;

function labelOf(field: FieldDef): string {
  return field.label;
}

function hueOf(scope: Element | null, label: string): string | undefined {
  const holder = [...(scope?.querySelectorAll("*") ?? [])].find(
    (element) => element.children.length > 0 && element.textContent?.endsWith(label) === true,
  );
  return holder?.querySelector<HTMLElement>('[data-slot="hue-dot"]')?.dataset.hue;
}

async function productForm(onSubmit = vi.fn(async () => undefined)) {
  const admin = createTestAdmin(
    [lumen.list("categories", CATEGORIES), lumen.record("categories", () => CATEGORIES[2] ?? {})],
    CATEGORY_TREE,
  );
  const resource = admin.resource("products");
  const screen = await renderWithProviders(
    <RecordForm
      form={resource.form("update")}
      record={product(1, { price: PRICE, category_id: 2 })}
      titleField="name"
      fieldLabel={labelOf}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Save changes"
      onSubmit={onSubmit}
    />,
    { admin },
  );
  return { screen, admin, onSubmit };
}

describe("record form", () => {
  it("should_leave_the_primary_key_and_server_timestamps_out_of_an_edit_form", async () => {
    const admin = createTestAdmin([]);
    const resource = admin.resource("orders");
    const screen = await renderWithProviders(
      <RecordForm
        form={resource.form("update")}
        record={order(1)}
        idField={resource.def.idField}
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={vi.fn(async () => undefined)}
      />,
      { admin },
    );

    await expect.element(screen.getByRole("button", { name: "Save changes" })).toBeVisible();
    expect(screen.getByLabelText("Id", { exact: true }).elements()).toHaveLength(0);
    expect(screen.getByLabelText(/^Created/).elements()).toHaveLength(0);
    expect(screen.getByLabelText(/^Updated/).elements()).toHaveLength(0);
  });

  it("should_group_fields_into_titled_sections_and_mark_optional_fields", async () => {
    const { screen } = await productForm();

    await expect.element(screen.getByRole("heading", { name: /^Name/ })).toBeVisible();
    expect(document.querySelectorAll('[data-slot="form-section"]').length).toBeGreaterThan(1);
    expect(document.body.textContent).not.toContain("*");
  });

  it("should_mark_a_nullable_field_as_optional", async () => {
    const admin = createTestAdmin([]);
    const screen = await renderWithProviders(
      <RecordForm
        form={admin.resource("customers").form("update")}
        record={customer(1)}
        only={["name", "email", "phone"]}
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={vi.fn(async () => undefined)}
      />,
      { admin },
    );

    await expect.element(screen.getByRole("button", { name: "Save changes" })).toBeVisible();
    expect(document.body.textContent).toContain("Optional");
  });

  it("should_show_money_with_the_currency_precision_of_the_locale", async () => {
    const { screen } = await productForm();

    await expect.element(screen.getByLabelText("Price")).toHaveValue("177.90");
  });

  it("should_render_a_hierarchical_relation_picker_as_a_tree", async () => {
    const { screen } = await productForm();

    await screen.getByLabelText(/Category/).click();

    const tree = screen.getByRole("tree");
    await expect.element(tree.getByRole("treeitem", { name: /Desk lamps/ })).toBeVisible();
    const lamps = tree.getByRole("treeitem", { name: /Desk lamps/ }).element();
    expect(lamps.getAttribute("aria-level")).toBe("2");
  });

  it("should_mark_picker_options_with_the_same_hue_as_table_chips", async () => {
    const { screen, admin } = await productForm();
    await screen.getByLabelText(/Category/).click();
    await expect.element(screen.getByRole("treeitem", { name: /Floor lamps/ })).toBeVisible();
    const optionHue = hueOf(screen.getByRole("tree").element(), "Floor lamps");

    const def = admin.resource("products").def;
    const field = def.fields.find((candidate) => candidate.name === "category_id");
    if (field === undefined) throw new Error("No category field.");
    await userEvent.keyboard("{Escape}");
    await renderWithProviders(
      <Cell def={def} field={field} record={product(9, { category_id: 3 })} />,
      { admin },
    );
    const chip = () =>
      [...document.querySelectorAll('[data-slot="chip"]')].find(
        (element) => element.textContent === "Floor lamps",
      );
    await expect.poll(chip).toBeDefined();

    expect(optionHue).toBeDefined();
    expect(chip()?.querySelector<HTMLElement>('[data-slot="hue-dot"]')?.dataset.hue).toBe(
      optionHue,
    );
  });

  it("should_show_the_ancestor_path_before_a_hierarchical_value", async () => {
    await productForm();

    await expect
      .poll(
        () =>
          document.querySelector('[data-slot="record-picker"] [data-slot="record-path"]')
            ?.textContent,
      )
      .toBe("Lighting");
  });

  it("should_submit_with_meta_enter_and_send_a_phone_as_e164", async () => {
    const onSubmit = vi.fn<(values: Record<string, unknown>) => Promise<undefined>>(
      async () => undefined,
    );
    const admin = createTestAdmin();
    const resource = admin.resource("customers");
    const screen = await renderWithProviders(
      <RecordForm
        form={resource.form("update")}
        record={customer(1, { phone: null })}
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={onSubmit}
      />,
      { admin },
    );

    await screen.getByLabelText(/^phone/i).fill("6078557250");
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ phone: "+16078557250" });
  });

  it("should_list_failing_fields_in_a_summary_after_a_failed_submit", async () => {
    const admin = createTestAdmin([lumen.list("categories", CATEGORIES)], CATEGORY_TREE);
    const screen = await renderWithProviders(
      <RecordForm
        form={admin.resource("products").form("create")}
        titleField="name"
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Create product"
        onSubmit={vi.fn(async () => undefined)}
      />,
      { admin },
    );

    await screen.getByRole("button", { name: /Create product/ }).click();

    await expect.element(screen.getByRole("button", { name: "Name" })).toBeVisible();
  });

  it("should_leave_the_summary_out_when_a_single_field_fails", async () => {
    const { screen } = await productForm();
    await screen.getByLabelText("Name").fill("");

    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.element(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    await expect.element(screen.getByLabelText("Name")).toHaveFocus();
    expect(document.querySelector('[data-slot="error-summary"]')).toBeNull();
  });

  it("should_list_failing_fields_in_the_order_the_form_shows_them", async () => {
    const admin = createTestAdmin([lumen.list("categories", CATEGORIES)], CATEGORY_TREE);
    const resource = admin.resource("products");
    const screen = await renderWithProviders(
      <RecordForm
        form={resource.form("create")}
        titleField="name"
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Create product"
        onSubmit={vi.fn(async () => undefined)}
      />,
      { admin },
    );

    await screen.getByRole("button", { name: /Create product/ }).click();
    const summary = () => document.querySelector('[data-slot="error-summary"]');
    await expect.poll(() => summary()?.querySelectorAll("li").length ?? 0).toBeGreaterThan(1);

    const listed = [...(summary()?.querySelectorAll("li button") ?? [])].map((b) => b.textContent);
    const shown = [...document.querySelectorAll('[aria-invalid="true"]')]
      .map((control) => {
        const id = control.getAttribute("id");
        return id === null ? null : document.querySelector(`label[for="${id}"]`)?.textContent;
      })
      .filter((text): text is string => typeof text === "string");
    expect(listed).toEqual(shown.filter((text) => listed.includes(text)));
    expect(listed.length).toBe(shown.filter((text) => listed.includes(text)).length);
  });

  it("should_not_require_a_field_marked_optional_when_an_empty_create_form_is_submitted", async () => {
    const admin = createTestAdmin([lumen.list("categories", CATEGORIES)], {
      resources: {
        ...CATEGORY_TREE.resources,
        products: { fields: { rating: { required: true, nullable: true } } },
      },
    });
    const resource = admin.resource("products");
    const nullable = resource.def.fields.find((field) => field.required && field.nullable);
    if (nullable === undefined) throw new Error("The fixture has no required nullable field.");
    const screen = await renderWithProviders(
      <RecordForm
        form={resource.form("create")}
        titleField="name"
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Create product"
        onSubmit={vi.fn(async () => undefined)}
      />,
      { admin },
    );

    await screen.getByRole("button", { name: /Create product/ }).click();

    await expect.element(screen.getByRole("button", { name: "Name" })).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: nullable.label, exact: true }))
      .not.toBeInTheDocument();
  });

  it("should_keep_a_focused_field_clear_of_the_form_edges_when_it_scrolls_to_it", async () => {
    const { screen } = await productForm();
    await expect.element(screen.getByRole("button", { name: /Save changes/ })).toBeVisible();

    const scroller = document.querySelector<HTMLElement>("form [data-slot=form-scroll]");
    const padding =
      scroller === null ? 0 : Number.parseFloat(getComputedStyle(scroller).scrollPaddingBottom);
    expect(padding).toBeGreaterThanOrEqual(FIELD_CLEARANCE_PX);
  });

  it("should_preselect_the_first_choice_of_a_required_enum_on_a_create_form", async () => {
    const admin = createTestAdmin([lumen.list("categories", CATEGORIES)], CATEGORY_TREE);
    const resource = admin.resource("products");
    const status = resource.def.fields.find((field) => field.name === "status");
    const screen = await renderWithProviders(
      <RecordForm
        form={resource.form("create")}
        titleField="name"
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Create product"
        onSubmit={vi.fn(async () => undefined)}
      />,
      { admin },
    );

    const first = String(status?.enumValues?.[0]);
    await expect
      .element(screen.getByRole("button", { name: first, exact: true }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("should_keep_short_text_on_one_line_and_describe_sections_by_their_fields", async () => {
    const admin = createTestAdmin([], {
      resources: { customers: { fields: { name: { type: "text" as const } } } },
    });
    const resource = admin.resource("customers");
    const screen = await renderWithProviders(
      <RecordForm
        form={resource.form("update")}
        record={customer(1)}
        only={["name", "email", "phone"]}
        titleField="name"
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={vi.fn(async () => undefined)}
      />,
      { admin },
    );

    const name = screen.getByLabelText(/^name$/i);
    await expect.element(name).toBeVisible();
    expect(name.element().tagName).toBe("INPUT");
    const headers = [...document.querySelectorAll('[data-slot="form-section"] header')].map(
      (element) => element.textContent,
    );
    expect(headers).toEqual(["Name", "Email and phone"]);
  });

  it("should_line_up_the_text_fields_of_a_page_form_whatever_their_kind", async () => {
    const admin = createTestAdmin();
    const resource = admin.resource("customers");
    const screen = await renderWithProviders(
      <div style={{ inlineSize: PAGE_FORM_PX }}>
        <RecordForm
          form={resource.form("update")}
          record={customer(1)}
          only={["name", "email", "phone"]}
          titleField="name"
          fieldLabel={labelOf}
          enumLabel={(_field, value) => String(value)}
          submitLabel="Save changes"
          onSubmit={vi.fn(async () => undefined)}
        />
      </div>,
      { admin },
    );
    const name = screen.getByLabelText(/^name$/i);
    await expect.element(name).toBeVisible();

    const widths = [name, screen.getByLabelText(/^email$/i)].map((input) => {
      const box = input.element().closest('[data-slot="field-shell"]') ?? input.element();
      return Math.round(box.getBoundingClientRect().width);
    });

    expect(new Set(widths).size).toBe(1);
  });

  it("should_not_repeat_a_section_title_as_the_label_of_its_only_field", async () => {
    const admin = createTestAdmin([]);
    const screen = await renderWithProviders(
      <RecordForm
        form={admin.resource("customers").form("update")}
        record={customer(1)}
        only={["name", "email", "phone"]}
        titleField="name"
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={vi.fn(async () => undefined)}
      />,
      { admin },
    );
    const name = screen.getByLabelText(/^name$/i);
    await expect.element(name).toBeInTheDocument();

    const section = name.element().closest('[data-slot="form-section"]');
    const label = section?.querySelector<HTMLElement>(`label[for="${name.element().id}"]`);
    expect(label?.getBoundingClientRect().width ?? 0).toBeLessThanOrEqual(1);
  });

  it("should_offer_past_dates_for_a_date_that_records_what_happened", async () => {
    const admin = createTestAdmin([], {
      resources: { orders: { fields: { placed_on: { readOnly: false, absentFrom: [] } } } },
    });
    const screen = await renderWithProviders(
      <RecordForm
        form={admin.resource("orders").form("update")}
        record={order(1)}
        only={["placed_on"]}
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={vi.fn(async () => undefined)}
      />,
      { admin },
    );

    await screen.getByRole("button", { name: "Open calendar" }).click();

    await expect.element(screen.getByRole("button", { name: "Yesterday" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Tomorrow" }).query()).toBeNull();
  });

  it("should_drop_the_section_heading_when_the_form_has_one_section", async () => {
    const admin = createTestAdmin([]);
    const screen = await renderWithProviders(
      <RecordForm
        form={admin.resource("customers").form("update")}
        record={customer(1)}
        only={["name"]}
        titleField="name"
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onSubmit={vi.fn(async () => undefined)}
      />,
      { admin },
    );

    await expect.element(screen.getByLabelText(/^name$/i)).toBeVisible();
    expect(document.querySelectorAll('[data-slot="form-section"] header')).toHaveLength(0);
  });

  describe("date ranges", () => {
    const SALE = { type: ["string", "null"], format: "date" };
    const PROMOTION = lumenSpecWith({
      ProductResource: { sale_starts_on: SALE, sale_ends_on: SALE },
      UpdateProductRequest: { sale_starts_on: SALE, sale_ends_on: SALE },
    });
    const LABELS = {
      resources: {
        products: {
          fields: {
            sale_starts_on: { label: "Sale starts" },
            sale_ends_on: { label: "Sale ends" },
          },
        },
      },
    };

    async function promotionForm(record: Record<string, unknown>) {
      const onSubmit = vi.fn<(values: Record<string, unknown>) => Promise<undefined>>(
        async () => undefined,
      );
      const admin = createTestAdmin([lumen.list("categories", CATEGORIES)], LABELS, {}, PROMOTION);
      const resource = admin.resource("products");
      const screen = await renderWithProviders(
        <RecordForm
          form={resource.form("update")}
          record={product(1, record)}
          only={["name", "sale_starts_on", "sale_ends_on"]}
          titleField="name"
          fieldLabel={labelOf}
          enumLabel={(_field, value) => String(value)}
          submitLabel="Save changes"
          onSubmit={onSubmit}
        />,
        { admin },
      );
      return { screen, onSubmit };
    }

    it("should_show_one_range_picker_bound_to_both_fields", async () => {
      const { screen, onSubmit } = await promotionForm({
        sale_starts_on: "2026-03-07",
        sale_ends_on: "2026-03-09",
      });

      await expect.element(screen.getByText("Sale starts – Sale ends")).toBeVisible();
      expect(document.querySelectorAll('[data-slot="date-range"]').length).toBe(1);
      await screen.getByRole("button", { name: "Open range calendar" }).click();
      await screen.getByRole("button", { name: "Saturday, March 14, 2026" }).click();
      await userEvent.keyboard("{Escape}");
      await screen.getByRole("button", { name: /Save changes/ }).click();

      await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
      expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
        sale_starts_on: "2026-03-07",
        sale_ends_on: "2026-03-14",
      });
    });

    it("should_reject_an_end_before_the_start", async () => {
      const { screen, onSubmit } = await promotionForm({
        sale_starts_on: "2026-03-07",
        sale_ends_on: "2026-03-09",
      });

      await screen.getByLabelText("Sale ends").fill("03/01/2026");
      await screen.getByRole("button", { name: /Save changes/ }).click();

      await expect.element(screen.getByText("Choose an end on or after the start")).toBeVisible();
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });
});

describe("conflicting saves", () => {
  it("should_explain_a_conflict_and_offer_to_reload", async () => {
    const { AdminError } = await import("@admigo/core");
    const admin = createTestAdmin([]);
    const onReload = vi.fn();
    const screen = await renderWithProviders(
      <RecordForm
        form={admin.resource("customers").form("update")}
        record={customer(1)}
        recordId={1}
        titleField="name"
        fieldLabel={labelOf}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Save changes"
        onReload={onReload}
        onSubmit={async () => {
          throw new AdminError("conflict", "Version mismatch", {
            status: 409,
            delivery: "answered",
          });
        }}
      />,
      { admin },
    );

    await screen.getByRole("textbox", { name: /^Name/ }).fill("Ada King");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.element(screen.getByText("This record changed")).toBeVisible();
    await screen.getByRole("button", { name: "Reload" }).click();
    expect(onReload).toHaveBeenCalledOnce();
  });
});
