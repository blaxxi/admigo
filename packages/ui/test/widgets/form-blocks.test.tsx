import { http, HttpResponse } from "msw";
import { useState } from "react";
import type { ReactNode } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { FormField, ResourceForm, useNavigateTo } from "../../src";
import { axeViolations } from "../axe";
import { createTestAdmin, customer } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { emptyLists, renderShell } from "../shell";
import { expectToast } from "../toast";
import "../../src/app/styles/styles.css";

const CUSTOMER_ID = 4;
const COPIES = 3;
const RENAMED = "Grace Hopper";

type Row = Readonly<Record<string, unknown>>;

function onPage(element: ReactNode, handlers: Parameters<typeof createTestAdmin>[0] = []) {
  return renderShell("/tool", {
    admin: createTestAdmin([...handlers, ...emptyLists()]),
    pages: [{ path: "/tool", element }],
  });
}

interface ToolValues {
  readonly customer_id: number | null;
  readonly copies: number | null;
}

function Tool({ onValues }: { readonly onValues: (values: ToolValues) => void }) {
  const form = useForm<ToolValues>({ defaultValues: { customer_id: null, copies: null } });
  return (
    <FormProvider {...form}>
      <form onSubmit={(event) => void form.handleSubmit(onValues)(event)}>
        <FormField
          name="customer_id"
          resource="orders"
          field="customer_id"
          filters={[{ field: "id", op: "eq", value: CUSTOMER_ID }]}
        />
        <FormField name="copies" field={{ type: "integer", label: "Copies" }} />
        <button type="submit" className="h-8 px-3">
          Run
        </button>
      </form>
    </FormProvider>
  );
}

describe("FormField", () => {
  it("should_place_a_relation_picker_and_a_number_input_in_a_custom_form", async () => {
    const asked: string[] = [];
    const picked: ToolValues[] = [];
    const { screen } = await onPage(<Tool onValues={(values) => picked.push(values)} />, [
      http.get(`${LUMEN_BASE_URL}/customers`, ({ request }) => {
        asked.push(decodeURIComponent(new URL(request.url).search));
        return HttpResponse.json({ data: [customer(CUSTOMER_ID)], meta: { total: 1 } });
      }),
    ]);

    await screen.getByLabelText("Customer ID").click();
    await screen.getByRole("option", { name: /Customer 4/ }).click();
    await screen.getByLabelText("Copies").fill(String(COPIES));
    await screen.getByRole("button", { name: "Run" }).click();

    await expect.poll(() => picked).toEqual([{ customer_id: CUSTOMER_ID, copies: COPIES }]);
    expect(asked.some((search) => search.includes(`filter[id]=${String(CUSTOMER_ID)}`))).toBe(true);
    expect(await axeViolations()).toEqual([]);
  });

  it("should_show_the_required_message_under_an_empty_required_field", async () => {
    function Required() {
      const form = useForm<{ note: string }>({ defaultValues: { note: "" } });
      return (
        <FormProvider {...form}>
          <form onSubmit={(event) => void form.handleSubmit(() => undefined)(event)}>
            <FormField name="note" field={{ type: "string", label: "Note", required: true }} />
            <button type="submit">Send</button>
          </form>
        </FormProvider>
      );
    }
    const { screen } = await onPage(<Required />);

    await screen.getByRole("button", { name: "Send" }).click();

    await expect.element(screen.getByLabelText("Note")).toHaveAttribute("aria-invalid", "true");
    expect(document.querySelector('[data-slot="form-field"][data-invalid]')).not.toBeNull();
  });
});

function Standalone({
  children,
  onValues,
}: {
  readonly children: ReactNode;
  readonly onValues?: (values: Row) => void;
}) {
  const form = useForm<Row>({ defaultValues: {} });
  return (
    <FormProvider {...form}>
      <form onSubmit={(event) => void form.handleSubmit((values) => onValues?.(values))(event)}>
        {children}
        <button type="submit">Send</button>
      </form>
    </FormProvider>
  );
}

const PLANS = ["pro", "all"];
const STATES = ["active", "paused", "retired"];

describe("FormField controls", () => {
  it("should_offer_a_small_enum_as_a_select_when_the_field_asks", async () => {
    const { screen } = await onPage(
      <Standalone>
        <FormField
          name="usage"
          field={{ type: "enum", label: "Usage", enumValues: STATES, control: "select" }}
        />
      </Standalone>,
    );

    await expect.element(screen.getByRole("combobox", { name: "Usage" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Paused" }).query()).toBeNull();
  });

  it("should_name_the_empty_choice_on_a_closed_select_whose_value_is_an_empty_string", async () => {
    function Blank() {
      const form = useForm<Row>({ defaultValues: { usage: "" } });
      return (
        <FormProvider {...form}>
          <FormField
            name="usage"
            field={{
              type: "enum",
              label: "Usage",
              enumValues: STATES,
              control: "select",
              emptyText: "Any usage",
            }}
          />
        </FormProvider>
      );
    }
    const { screen } = await onPage(<Blank />);

    await expect
      .element(screen.getByRole("combobox", { name: "Usage" }))
      .toHaveTextContent("Any usage");
  });

  it("should_show_the_field_placeholder_on_a_closed_select_with_no_value", async () => {
    const { screen } = await onPage(
      <Standalone>
        <FormField
          name="usage"
          field={{
            type: "enum",
            label: "Usage",
            enumValues: STATES,
            control: "select",
            required: true,
            placeholder: "Pick a usage",
          }}
        />
      </Standalone>,
    );

    await expect
      .element(screen.getByRole("combobox", { name: "Usage" }))
      .toHaveTextContent("Pick a usage");
  });

  it("should_offer_an_enum_as_radio_buttons_when_the_field_asks", async () => {
    const picked: Row[] = [];
    const { screen } = await onPage(
      <Standalone onValues={(values) => picked.push(values)}>
        <FormField
          name="plan"
          field={{ type: "enum", label: "Plan", enumValues: PLANS, control: "radio" }}
        />
      </Standalone>,
    );

    await expect.element(screen.getByRole("radiogroup", { name: "Plan" })).toBeVisible();
    await screen.getByRole("radio", { name: "all" }).click();
    await screen.getByRole("button", { name: "Send" }).click();

    await expect.poll(() => picked).toEqual([{ plan: "all" }]);
    expect(await axeViolations()).toEqual([]);
  });

  it("should_keep_a_long_enum_segmented_when_the_field_asks", async () => {
    const { screen } = await onPage(
      <Standalone>
        <FormField
          name="day"
          field={{
            type: "enum",
            label: "Day",
            enumValues: ["mon", "tue", "wed", "thu", "fri", "sat"],
            control: "segmented",
          }}
        />
      </Standalone>,
    );

    await expect.element(screen.getByRole("button", { name: "sat" })).toBeVisible();
  });

  it("should_tick_a_boolean_in_a_checkbox_when_the_field_asks", async () => {
    const picked: Row[] = [];
    const { screen } = await onPage(
      <Standalone onValues={(values) => picked.push(values)}>
        <FormField
          name="keep"
          field={{ type: "boolean", label: "Keep fragment", required: true, control: "checkbox" }}
        />
      </Standalone>,
    );

    await screen.getByRole("checkbox", { name: "Keep fragment" }).click();
    await screen.getByRole("button", { name: "Send" }).click();

    await expect.poll(() => picked).toEqual([{ keep: true }]);
    expect(screen.getByRole("switch").query()).toBeNull();
  });

  it("should_hide_the_label_and_the_optional_mark_but_keep_the_name", async () => {
    const { screen } = await onPage(
      <Standalone>
        <FormField name="note" field={{ type: "string", label: "Note" }} labelHidden />
      </Standalone>,
    );

    const label = document.querySelector<HTMLElement>('[data-field="note"] label');
    expect(label?.getBoundingClientRect().width ?? 0).toBeLessThanOrEqual(1);
    await expect.element(screen.getByRole("textbox", { name: "Note" })).toBeInTheDocument();
    expect(screen.getByText("Optional").query()).toBeNull();
  });

  it("should_not_mark_a_required_relation_of_a_given_shape_optional", async () => {
    const { screen } = await onPage(
      <Standalone>
        <FormField
          name="customer"
          compact
          field={{
            type: "relation",
            label: "Customer",
            required: true,
            relation: { resource: "customers", kind: "belongsTo" },
          }}
        />
      </Standalone>,
    );

    await expect.element(screen.getByText("Customer", { exact: true })).toBeVisible();
    expect(screen.getByText("Optional").query()).toBeNull();
  });

  it("should_keep_the_scheme_a_person_types_in_a_url_field", async () => {
    const picked: Row[] = [];
    const { screen } = await onPage(
      <Standalone onValues={(values) => picked.push(values)}>
        <FormField name="home" field={{ type: "url", label: "Home page" }} />
        <FormField name="docs" field={{ type: "url", label: "Docs" }} />
      </Standalone>,
    );

    expect(screen.getByText("https://").query()).toBeNull();
    await screen.getByLabelText("Home page").fill("http://example.test/a");
    await screen.getByLabelText("Docs").fill("example.test/docs");
    await screen.getByRole("button", { name: "Send" }).click();

    await expect
      .poll(() => picked)
      .toEqual([{ home: "http://example.test/a", docs: "https://example.test/docs" }]);
  });
});

describe("ResourceForm", () => {
  it("should_edit_the_chosen_fields_of_a_record_inline", async () => {
    const sent: unknown[] = [];
    const saved: Row[] = [];
    const { screen } = await onPage(
      <ResourceForm
        resource="customers"
        id={CUSTOMER_ID}
        only={["name"]}
        onSaved={(record) => saved.push(record)}
      />,
      [
        lumen.record("customers", () => customer(CUSTOMER_ID)),
        http.put(`${LUMEN_BASE_URL}/customers/:id`, async ({ request }) => {
          sent.push(await request.json());
          return HttpResponse.json({ data: customer(CUSTOMER_ID, { name: RENAMED }) });
        }),
      ],
    );
    const name = screen.getByLabelText("Name");
    await expect.element(name).toHaveValue(`Customer ${String(CUSTOMER_ID)}`);
    expect(screen.getByLabelText("Email").query()).toBeNull();

    await name.fill(RENAMED);
    await screen.getByRole("button", { name: "Save changes" }).click();

    await expect.poll(() => saved.map((record) => record["name"])).toEqual([RENAMED]);
    expect(sent).toEqual([expect.objectContaining({ name: RENAMED })]);
  });

  it("should_keep_save_disabled_until_the_record_changes_and_toast_the_saved_copy", async () => {
    const { screen } = await renderShell("/tool", {
      admin: createTestAdmin([
        lumen.record("customers", () => customer(CUSTOMER_ID)),
        http.put(`${LUMEN_BASE_URL}/customers/:id`, () =>
          HttpResponse.json({ data: customer(CUSTOMER_ID, { name: RENAMED }) }),
        ),
        ...emptyLists(),
      ]),
      pages: [
        {
          path: "/tool",
          element: <ResourceForm resource="customers" id={CUSTOMER_ID} only={["name"]} />,
        },
      ],
      forms: { customers: { copy: { edit: { done: "Saved" } } } },
    });
    const save = screen.getByRole("button", { name: "Save changes" });
    await expect
      .element(screen.getByLabelText("Name"))
      .toHaveValue(`Customer ${String(CUSTOMER_ID)}`);
    await expect.element(save).toBeDisabled();

    await screen.getByLabelText("Name").fill(RENAMED);
    await expect.element(save).toBeEnabled();
    await save.click();

    await expectToast("Saved");
  });

  it("should_create_a_record_with_prefilled_values", async () => {
    const sent: unknown[] = [];
    const { screen } = await onPage(
      <ResourceForm resource="tags" values={{ name: "Seasonal" }} only={["name"]} />,
      [
        http.post(`${LUMEN_BASE_URL}/tags`, async ({ request }) => {
          sent.push(await request.json());
          return HttpResponse.json({ data: { id: 9, name: "Seasonal" } }, { status: 201 });
        }),
      ],
    );
    await expect.element(screen.getByLabelText("Name")).toHaveValue("Seasonal");

    await screen.getByRole("button", { name: /Create/ }).click();

    await expect.poll(() => sent).toEqual([expect.objectContaining({ name: "Seasonal" })]);
  });

  it("should_keep_the_field_defaults_the_prefilled_values_leave_out", async () => {
    const email = "team@example.test";
    const { screen } = await renderShell("/tool", {
      admin: createTestAdmin(emptyLists(), {
        resources: { customers: { fields: { email: { default: email } } } },
      }),
      pages: [
        {
          path: "/tool",
          element: <ResourceForm resource="customers" values={{ name: RENAMED }} />,
        },
      ],
    });

    await expect.element(screen.getByLabelText("Name")).toHaveValue(RENAMED);
    await expect.element(screen.getByLabelText("Email")).toHaveValue(email);
  });

  it("should_open_the_page_the_navigate_option_names_after_a_save", async () => {
    const { screen, router } = await onPage(
      <ResourceForm
        resource="tags"
        values={{ name: "Seasonal" }}
        only={["name"]}
        navigate={(record) => `/tags/${String(record["id"])}`}
      />,
      [
        http.post(`${LUMEN_BASE_URL}/tags`, () =>
          HttpResponse.json({ data: { id: 9, name: "Seasonal" } }, { status: 201 }),
        ),
        lumen.record("tags", () => ({ id: 9, name: "Seasonal" })),
      ],
    );

    await screen.getByRole("button", { name: /Create/ }).click();

    await expect.poll(() => router.state.location.pathname).toBe("/tags/9");
  });

  it("should_show_a_prefilled_relation_as_chosen", async () => {
    const lamps = { id: 2, name: "Desk lamps", parent_id: null };
    const { screen } = await onPage(
      <ResourceForm resource="products" values={{ category_id: 2 }} only={["category_id"]} />,
      [lumen.record("categories", () => lamps), lumen.list("categories", [lamps])],
    );

    await expect.element(screen.getByText("Desk lamps")).toBeVisible();
  });
});

describe("useNavigateTo", () => {
  function Jump() {
    const navigateTo = useNavigateTo();
    return (
      <button type="button" onClick={() => navigateTo("/customers?status=active")}>
        Jump
      </button>
    );
  }

  it("should_open_an_admin_page_without_reloading", async () => {
    const { screen, router } = await onPage(<Jump />);

    await screen.getByRole("button", { name: "Jump" }).click();

    await expect.poll(() => router.state.location.href).toBe("/customers?status=active");
  });
});

describe("FormField choices on a phone", () => {
  const PHONE = { width: 390, height: 844 } as const;

  function Verdict() {
    const form = useForm<{ verdict: string }>({ defaultValues: { verdict: "approve" } });
    return (
      <FormProvider {...form}>
        <form>
          <FormField
            name="verdict"
            field={{
              type: "enum",
              label: "Verdict",
              enumValues: ["approve", "correct", "reprocess", "reject"],
              enumLabels: {
                approve: "Approve and publish",
                correct: "Approve for correction",
                reprocess: "Send to reprocessing",
                reject: "Reject this revision",
              },
            }}
          />
        </form>
      </FormProvider>
    );
  }

  it("should_fall_back_to_a_select_when_the_segments_do_not_fit", async () => {
    const { screen } = await renderShell("/tool", {
      admin: createTestAdmin(emptyLists()),
      pages: [{ path: "/tool", element: <Verdict /> }],
      viewport: PHONE,
    });

    await expect.element(screen.getByRole("combobox", { name: "Verdict" })).toBeVisible();
    expect(document.querySelector('[data-slot="toggle-group"]')).toBeNull();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(PHONE.width);
  });

  function LoadedEdition() {
    const form = useForm<{ edition: string }>({ defaultValues: { edition: "first" } });
    const [loaded, setLoaded] = useState(false);
    const label = loaded
      ? "Oak with a ladder, first printing with every errata sheet applied (oak-first-printing)"
      : "First printing";
    return (
      <FormProvider {...form}>
        <form>
          <FormField
            name="edition"
            field={{
              type: "enum",
              label: "Edition",
              nullable: false,
              required: true,
              enumValues: ["first"],
              enumLabels: { first: label },
            }}
          />
          <button type="button" onClick={() => setLoaded(true)}>
            Load labels
          </button>
        </form>
      </FormProvider>
    );
  }

  it("should_fall_back_to_a_select_when_loaded_labels_outgrow_the_segments", async () => {
    const { screen } = await renderShell("/tool", {
      admin: createTestAdmin(emptyLists()),
      pages: [{ path: "/tool", element: <LoadedEdition /> }],
      viewport: PHONE,
    });
    await expect.element(screen.getByRole("button", { name: "First printing" })).toBeVisible();

    await screen.getByRole("button", { name: "Load labels" }).click();

    await expect.element(screen.getByRole("combobox", { name: "Edition" })).toBeVisible();
    expect(document.querySelector('[data-slot="toggle-group"]')).toBeNull();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(PHONE.width);
  });

  it("should_keep_the_segments_when_they_fit", async () => {
    const { screen } = await renderShell("/tool", {
      admin: createTestAdmin(emptyLists()),
      pages: [{ path: "/tool", element: <Verdict /> }],
      viewport: { width: 1440, height: 900 },
    });

    await expect
      .element(screen.getByRole("button", { name: "Approve for correction" }))
      .toBeVisible();
  });
});
