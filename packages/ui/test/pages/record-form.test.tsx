import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { act } from "../act";
import { axeViolations } from "../axe";
import { createTestAdmin, customer, lumenSpecWith, order, product } from "../factories";
import { fleetAdmin } from "../fixtures/fleet-admin";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import { thumbCovers } from "../thumb";
import "../../src/app/styles/styles.css";

const INSET = 24;
const NARROW = { width: 1280, height: 800 } as const;
const WIDE = { width: 1920, height: 1080 } as const;

const WIDE_FIELD = 480;
const PLATFORMS = [
  { name: "Linux", platform: "Linux x86_64", userAgent: "Mozilla/5.0 (X11; Linux x86_64)" },
  { name: "Windows", platform: "Win32", userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
  {
    name: "macOS",
    platform: "MacIntel",
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
  },
] as const;
const SCHEMES = ["light", "dark"] as const;

function insets(): {
  readonly left: number;
  readonly right: number;
  readonly footer: number;
  readonly field: number;
} {
  const panel = document.querySelector('[data-slot="form-page"] [data-panel]');
  const field = document.querySelector('[data-slot="form-section"] [data-slot="field-shell"]');
  const section = document.querySelector('[data-slot="form-section"]');
  const submit = document.querySelector('[data-slot="form-footer"] button[type="submit"]');
  if (panel === null || field === null || section === null || submit === null) {
    throw new Error("No form.");
  }
  const box = panel.getBoundingClientRect();
  return {
    left: section.getBoundingClientRect().left - box.left,
    right: box.right - section.getBoundingClientRect().right,
    footer: box.right - submit.getBoundingClientRect().right,
    field: field.getBoundingClientRect().width,
  };
}

function admin() {
  return createTestAdmin([
    lumen.record("customers", () => customer(4)),
    lumen.list("customers", [customer(4)]),
  ]);
}

describe("failed submit focus", () => {
  it("should_focus_the_first_invalid_field_on_the_page", async () => {
    const { screen } = await renderShell("/trips/new", { admin: fleetAdmin({ trips: [] }) });
    const create = screen.getByRole("button", { name: /Create/ }).first();
    await expect.element(create).toBeVisible();

    await create.click();

    await expect.poll(() => document.querySelector('[aria-invalid="true"]')).not.toBeNull();
    const first = document.querySelector<HTMLElement>('form [aria-invalid="true"]');
    await expect.poll(() => document.activeElement).toBe(first);
  });
});

describe("failed submit focus on a localized field", () => {
  it("should_focus_the_text_box_of_an_invalid_localized_field_not_its_locale_switch", async () => {
    const { screen } = await renderShell("/products/new", {
      admin: createTestAdmin([lumen.list("categories", []), lumen.list("tags", [])]),
    });
    const create = screen.getByRole("button", { name: /Create/ }).first();
    await expect.element(create).toBeVisible();

    await create.click();

    await expect.poll(() => document.querySelector("[data-invalid]")).not.toBeNull();
    await expect.poll(() => document.activeElement?.tagName).toMatch(/^(INPUT|TEXTAREA)$/);
  });
});

describe("phone form", () => {
  it("should_not_offer_a_keyboard_shortcut_on_a_phone", async () => {
    const { screen } = await renderShell("/customers/4/edit", {
      admin: admin(),
      viewport: { width: 390, height: 844 },
    });
    const save = screen.getByRole("button", { name: /Save/ }).first();
    await expect.element(save).toBeVisible();

    const kbd = save.element().querySelector("kbd");
    expect(kbd === null || kbd.getClientRects().length === 0).toBe(true);
  });
});

describe("optional marks", () => {
  it("should_not_show_a_lone_optional_mark_without_a_visible_label", async () => {
    const { screen } = await renderShell("/orders/22/edit", {
      admin: createTestAdmin([
        lumen.record("orders", () => order(22)),
        lumen.list("orders", [order(22)]),
        lumen.list("customers", [customer(1)]),
      ]),
    });
    await expect.element(screen.getByRole("button", { name: /Save/ }).first()).toBeVisible();

    const lone = [...document.querySelectorAll<HTMLElement>('[data-slot="form-field"]')].filter(
      (field) => {
        const row = field.firstElementChild;
        const visible = [...(row?.children ?? [])].filter(
          (part) => !part.classList.contains("sr-only"),
        );
        return visible.length === 1 && visible[0]?.textContent === "Optional";
      },
    );
    expect(lone).toEqual([]);
  });
});

describe("record form page layout", () => {
  it("should_keep_an_acronym_in_the_create_button_when_the_singular_has_one", async () => {
    const { screen } = await renderShell("/customers/new", {
      admin: admin(),
      i18n: {
        overrides: { en: { app: { resources: { customers: { label_one: "VIP client" } } } } },
      },
    });

    await expect.element(screen.getByRole("button", { name: /^Create VIP client/ })).toBeVisible();
  });

  it("should_keep_equal_insets_on_the_create_page_without_a_rail", async () => {
    const { screen } = await renderShell("/customers/new", { admin: admin(), viewport: NARROW });
    await expect
      .element(screen.getByRole("heading", { name: "Email, phones, and socials" }))
      .toBeVisible();

    const measured = insets();
    expect(measured.left).toBe(INSET);
    expect(measured.right).toBe(INSET);
    expect(measured.footer).toBe(INSET);
    expect(document.querySelector('[data-slot="form-preview"]')).toBeNull();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(NARROW.width);
  });

  it("should_leave_the_record_name_to_the_breadcrumb_on_the_edit_page", async () => {
    const { screen } = await renderShell("/customers/4/edit", { admin: admin(), viewport: NARROW });
    await expect
      .element(screen.getByRole("heading", { name: "Email, phones, and socials" }))
      .toBeVisible();

    const heading = document.querySelector('[data-slot="form-page"] h1');
    expect(heading?.textContent).toBe("Edit Customer 4");
    expect(heading?.getBoundingClientRect().height).toBeLessThanOrEqual(1);
    const footer = document.querySelector('[data-slot="form-footer"] button[type="button"]');
    const section = document.querySelector('[data-slot="form-section"]');
    const icon = footer?.querySelector("svg")?.getBoundingClientRect().left ?? 0;
    expect(Math.abs(icon - (section?.getBoundingClientRect().left ?? 0))).toBeLessThanOrEqual(1);
  });

  it("should_run_sections_to_the_right_inset_and_size_fields_by_content", async () => {
    const { screen } = await renderShell("/customers/4/edit", { admin: admin(), viewport: WIDE });
    await expect
      .element(screen.getByRole("heading", { name: "Email, phones, and socials" }))
      .toBeVisible();

    const measured = insets();
    expect(measured.left).toBe(INSET);
    expect(measured.right).toBe(INSET);
    expect(Math.round(measured.field)).toBeLessThanOrEqual(WIDE_FIELD);
    expect(document.querySelector('[data-slot="form-preview"]')).toBeNull();
    const scroller = document.querySelector('[data-slot="form-page"] form > div');
    expect(scroller === null ? 1 : scroller.scrollWidth - scroller.clientWidth).toBe(0);
  });

  it("should_pick_a_phone_country_from_a_searchable_list_with_flags_and_dial_codes", async () => {
    const { screen } = await renderShell("/customers/new", { admin: admin(), viewport: NARROW });
    const trigger = screen.getByRole("combobox", { name: "Country" });
    await expect.element(trigger).toBeVisible();
    expect(trigger.element().querySelector('[data-slot="country-flag"] svg')).not.toBeNull();

    await trigger.click();
    await screen.getByRole("combobox", { name: "Search countries" }).fill("+33");

    const france = screen.getByRole("option", { name: /France/ });
    await expect.element(france).toBeVisible();
    expect(france.element().textContent).toContain("+33");
    expect(france.element().querySelector('[data-slot="country-flag"] svg')).not.toBeNull();
    const popup = document.querySelector('[data-slot="combobox-content"]')?.getBoundingClientRect();
    const header = document.querySelector('[data-slot="app-header"]')?.getBoundingClientRect();
    expect(popup?.width).toBeGreaterThanOrEqual(320);
    expect(popup?.width).toBeLessThanOrEqual(360);
    expect(popup?.top).toBeGreaterThanOrEqual(header?.bottom ?? 0);
    for (const option of document.querySelectorAll<HTMLElement>('[role="option"]'))
      expect(option.scrollWidth).toBeLessThanOrEqual(option.clientWidth);
  });

  it("should_not_show_a_required_error_before_the_user_edits_or_submits", async () => {
    const { screen } = await renderShell("/customers/new", { admin: admin(), viewport: NARROW });
    const name = screen.getByLabelText("Name");
    await expect.element(name).toBeVisible();

    await act(async () => {
      name.element().focus();
      (name.element() as HTMLElement).blur();
      await screen.getByLabelText("Email").click();
    });

    expect(document.querySelectorAll('[data-slot="form-field"][data-invalid]')).toHaveLength(0);
  });
});

describe("submit shortcut", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await commands.emulateColorScheme("light");
  });

  it.each(PLATFORMS.flatMap((host) => SCHEMES.map((scheme) => ({ ...host, scheme }))))(
    "should_keep_the_submit_shortcut_legible_on_$name ($scheme)",
    async ({ platform, userAgent, scheme }) => {
      vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
      vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
      await commands.emulateColorScheme(scheme);

      const { screen } = await renderShell("/customers/new", { admin: admin() });
      await expect
        .element(screen.getByRole("heading", { name: "Email, phones, and socials" }))
        .toBeVisible();

      expect(document.querySelector('[data-slot="form-footer"] [data-slot="kbd"]')).not.toBeNull();
      expect(await axeViolations()).toEqual([]);
    },
  );
});

describe("form control surfaces", () => {
  afterEach(async () => {
    await commands.emulateColorScheme("light");
  });

  function surfaces(): string[] {
    const controls = [
      '[data-slot="field-shell"]',
      "textarea",
      '[data-slot="record-picker"]',
      '[data-slot="toggle-group"]',
    ];
    return controls.map((selector) => {
      const element = document.querySelector(`[data-slot="form-section"] ${selector}`);
      if (element === null) throw new Error(`No ${selector}.`);
      if (element.matches(":hover, :focus-within, :focus")) return "skipped";
      const style = getComputedStyle(element);
      return `${style.backgroundColor} ${style.borderTopColor} ${style.borderTopWidth}`;
    });
  }

  it.each(["light", "dark"] as const)(
    "should_give_every_control_the_same_background_and_border_in_%s",
    async (scheme) => {
      await commands.emulateColorScheme(scheme);
      const admin = createTestAdmin(
        [
          lumen.record("products", () => product(1, { description: "Opal glass" })),
          lumen.list("products", [product(1)]),
          lumen.list("categories", [{ id: 1, name: "Lighting", parent_id: null }]),
        ],
        { resources: { products: { fields: { price: { type: "money" } } } } },
      );
      const { screen } = await renderShell("/products/1/edit", { admin, viewport: WIDE });
      await expect.element(screen.getByLabelText("Name")).toBeVisible();

      document.querySelector<HTMLElement>(":focus")?.blur();
      expect(new Set(surfaces().filter((surface) => surface !== "skipped")).size).toBe(1);
    },
  );

  it("should_slide_the_status_thumb_to_the_picked_segment", async () => {
    const admin = createTestAdmin([
      lumen.record("products", () => product(1, { status: "draft" })),
      lumen.list("products", [product(1)]),
      lumen.list("categories", []),
    ]);
    const { screen } = await renderShell("/products/1/edit", { admin, viewport: WIDE });
    const active = screen.getByRole("button", { name: "Active", exact: true });
    await expect.element(active).toBeVisible();

    await active.click();

    await expect.poll(() => thumbCovers(active.element())).toBe(true);
  });
});

describe("record picker popup", () => {
  it("should_open_at_least_as_wide_as_its_field", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("products", () => product(1)),
        lumen.list("products", [product(1)]),
        lumen.list("categories", [
          { id: 1, name: "Lighting", parent_id: null },
          { id: 2, name: "Floor lamps", parent_id: 1 },
        ]),
      ],
      { resources: { products: { fields: { price: { type: "money" } } } } },
    );
    const { screen } = await renderShell("/products/1/edit", { admin, viewport: WIDE });
    const trigger = () =>
      document.querySelector<HTMLElement>('[data-slot="form-section"] [data-slot="record-picker"]');
    await expect.poll(() => trigger()).not.toBeNull();

    trigger()?.click();
    const popup = screen.getByRole("dialog");
    await expect.element(popup).toBeVisible();

    const field = trigger()?.getBoundingClientRect().width ?? 0;
    await expect
      .poll(() => popup.element().getBoundingClientRect().width)
      .toBeGreaterThanOrEqual(field - 1);
  });
});

describe("lists of keyed relations", () => {
  it("should_pick_records_for_a_list_whose_items_are_keyed_relations", async () => {
    const emails = { type: "array", items: { type: "string" } };
    const spec = lumenSpecWith({
      CustomerResource: { referrer_emails: emails },
      StoreCustomerRequest: { referrer_emails: emails },
    });
    const { screen } = await renderShell("/customers/new", {
      admin: createTestAdmin(
        [lumen.list("customers", [customer(4, { name: "Ada Park" })])],
        {
          resources: {
            customers: {
              fields: {
                "referrer_emails[]": {
                  type: "relation",
                  relation: { resource: "customers", kind: "belongsTo", key: "email" },
                },
              },
            },
          },
        },
        {},
        spec,
      ),
    });

    await expect.element(screen.getByText("Referrer emails")).toBeVisible();
    const field = document.querySelector('[data-slot="relation-list"] [data-slot="record-picker"]');
    if (!(field instanceof HTMLElement)) throw new Error("No record picker.");
    field.click();
    await screen.getByRole("option", { name: /Ada Park/ }).click();

    await expect
      .element(screen.getByRole("button", { name: "Remove customer4@example.test" }))
      .toBeInTheDocument();
    await expect.element(page.getByText("Ada Park").first()).toBeVisible();
  });
});

describe("update operation behavior", () => {
  it("should_send_an_update_input_from_the_record_without_showing_it", async () => {
    const sent: unknown[] = [];
    const update = http.put(`${LUMEN_BASE_URL}/products/:id`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: product(1) });
    });
    const admin = createTestAdmin(
      [
        update,
        lumen.record("products", () => product(1, { status: "draft" })),
        lumen.list("products", [product(1)]),
        lumen.list("categories", []),
      ],
      { operations: { "products.update": { input: { status: "$record.status" } } } },
    );
    const { screen } = await renderShell("/products/1/edit", { admin, viewport: WIDE });
    await expect.element(screen.getByLabelText("Name")).toBeVisible();
    expect(screen.getByRole("button", { name: "Active", exact: true }).query()).toBeNull();

    await screen.getByLabelText("Name").fill("Desk lamp");
    await screen.getByRole("button", { name: /Save/ }).click();

    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toMatchObject({ name: { en: "Desk lamp" }, status: "draft" });
  });

  it("should_explain_an_update_failure_with_the_update_operation_copy", async () => {
    const admin = createTestAdmin(
      [
        lumen.rejectUpdate("products", 409, { message: "Version changed" }),
        lumen.record("products", () => product(1)),
        lumen.list("products", [product(1)]),
        lumen.list("categories", []),
      ],
      {
        operations: {
          "products.update": {
            errors: {
              "409": {
                message: "{name.en} changed while you were editing. Your text is kept below.",
                reload: true,
                reloadLabel: "Load current revision",
              },
            },
          },
        },
      },
    );
    const { screen } = await renderShell("/products/1/edit", { admin, viewport: WIDE });
    await expect.element(screen.getByLabelText("Name")).toBeVisible();

    await screen.getByLabelText("Name").fill("Desk lamp");
    await screen.getByRole("button", { name: /Save/ }).click();

    await expect
      .element(
        screen.getByText("Product 1 changed while you were editing. Your text is kept below."),
      )
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Load current revision" }))
      .toBeVisible();
    await expect.element(screen.getByLabelText("Name")).toHaveValue("Desk lamp");
  });
});
