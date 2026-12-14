import type { ConfigOverrides } from "@admigo/core";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { createTestAdmin, customer, lumenSpecWith } from "../factories";
import { LUMEN_BASE_URL, lumen } from "../msw/lumen";
import type { LumenRecord } from "../msw/lumen";
import { renderShell } from "../shell";
import { lintRendered } from "../visual-lint";
import { defineKind, FieldChecklist } from "../../src";
import type { ChecklistOption, KindInputProps } from "../../src";
import { clearToasts, expectToast } from "../toast";
import "../../src/app/styles/styles.css";

const CUSTOMER_ID = 1;
const PLANS = ["basic", "plus", "pro"];
const PLUS_SEATS = 5;
const NEW_SEATS = 3;

const planItem = {
  type: "object",
  required: ["plan", "seats"],
  properties: {
    plan: { type: "string", enum: PLANS },
    seats: { type: "integer" },
    trial_days: { type: ["integer", "null"] },
  },
};

const planParam = {
  name: "plan",
  in: "path",
  required: true,
  schema: { type: "string", enum: PLANS },
};
const customerParam = {
  name: "customer",
  in: "path",
  required: true,
  description: "The customer ID",
  schema: { type: "integer" },
};

function catalogSpec() {
  const spec = lumenSpecWith({ CustomerResource: { plans: { type: "array", items: planItem } } });
  Reflect.set(spec.paths, "/customers/{customer}/plans/{plan}", {
    put: {
      operationId: "customers.plans.set",
      parameters: [customerParam, planParam],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["seats"],
              properties: {
                seats: { type: "integer", default: 1 },
                trial_days: { type: ["integer", "null"] },
                features: { type: "array", items: { type: "string" } },
              },
            },
          },
        },
      },
      responses: {
        "200": { description: "OK", content: { "application/json": { schema: planItem } } },
      },
    },
    delete: {
      operationId: "customers.plans.remove",
      parameters: [customerParam, planParam],
      responses: { "204": { description: "Removed" } },
    },
  });
  return spec;
}

const CATALOG_LABELS = {
  "plans[].plan": {
    enumLabels: { basic: "Basic", plus: "Plus", pro: "Pro" },
    enumDescriptions: {
      basic: "One seat, community support.",
      plus: "Team seats with email support.",
      pro: "Unlimited seats and a manager.",
    },
  },
} as const;

const OVERRIDES: ConfigOverrides = { resources: { customers: { fields: CATALOG_LABELS } } };

const LONG_TEXT = "Every seat includes support. ".repeat(60).trim();
const TALL: ConfigOverrides = {
  resources: {
    customers: {
      fields: {
        "plans[].plan": {
          ...CATALOG_LABELS["plans[].plan"],
          enumDescriptions: { basic: LONG_TEXT, plus: LONG_TEXT, pro: LONG_TEXT },
        },
      },
    },
  },
};

interface Sent {
  readonly method: string;
  readonly plan: string;
  readonly body?: unknown;
}

function catalogAdmin(sent: Sent[], removeStatus = 204, overrides: ConfigOverrides = OVERRIDES) {
  const record: LumenRecord = customer(CUSTOMER_ID, {
    plans: [{ plan: "plus", seats: PLUS_SEATS, trial_days: null }],
  });
  return createTestAdmin(
    [
      lumen.record("customers", () => record),
      lumen.list("customers", [record]),
      http.put(`${LUMEN_BASE_URL}/customers/:customer/plans/:plan`, async ({ params, request }) => {
        const body: unknown = await request.json();
        sent.push({ method: "PUT", plan: String(params["plan"]), body });
        return HttpResponse.json({ data: { plan: params["plan"], seats: NEW_SEATS } });
      }),
      http.delete(`${LUMEN_BASE_URL}/customers/:customer/plans/:plan`, ({ params }) => {
        sent.push({ method: "DELETE", plan: String(params["plan"]) });
        return removeStatus === 204
          ? new HttpResponse(null, { status: 204 })
          : HttpResponse.json({ message: "Not found" }, { status: removeStatus });
      }),
    ],
    overrides,
    {},
    catalogSpec(),
  );
}

afterEach(clearToasts);

describe("catalog rows of a nested list", () => {
  it("should_show_a_row_for_every_key_value_with_off_for_missing_ones", async () => {
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin([]),
    });

    const table = screen.getByRole("table", { name: "Plans" });
    await expect.element(table.getByRole("row", { name: /Basic/ })).toBeVisible();
    await expect.element(table.getByText("One seat, community support.")).toBeVisible();
    await expect.element(table.getByRole("row", { name: /Basic/ }).getByText("Off")).toBeVisible();
    await expect
      .element(table.getByRole("row", { name: /Plus/ }).getByText(String(PLUS_SEATS)))
      .toBeVisible();
    expect(table.getByRole("row", { name: /Plus/ }).getByText("Off").query()).toBeNull();
    await expect.element(table.getByRole("row", { name: /Pro/ })).toBeVisible();
  });

  it("should_span_the_panel_with_the_action_column_last", async () => {
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin([]),
      viewport: { width: 1440, height: 900 },
    });
    const table = screen.getByRole("table", { name: "Plans" });
    await expect.element(table.getByRole("row", { name: /Pro/ })).toBeVisible();
    await document.fonts.ready;

    const found = await lintRendered("record", ["fill.table"]);

    expect(found.map((violation) => violation.message)).toEqual([]);
  });

  it("should_spread_the_free_width_over_the_columns_when_the_table_is_wide", async () => {
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin([]),
      viewport: { width: 1920, height: 900 },
    });
    const table = screen.getByRole("table", { name: "Plans" });
    await expect.element(table.getByRole("row", { name: /Pro/ })).toBeVisible();
    await document.fonts.ready;

    const found = await lintRendered("record", ["table.column-slack", "fill.table"]);

    expect(found.map((violation) => violation.message)).toEqual([]);
  });

  it("should_keep_the_header_over_its_rows_when_the_page_scrolls", async () => {
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin([], 204, TALL),
      viewport: { width: 1280, height: 800 },
    });
    const table = screen.getByRole("table", { name: "Plans" });
    await expect.element(table.getByRole("row", { name: /Pro/ })).toBeInTheDocument();
    await document.fonts.ready;

    const found = await lintRendered("record", ["scroll.list"]);

    expect(found.map((violation) => violation.message)).toEqual([]);
  });

  it("should_mark_the_buttons_that_open_a_dialog", async () => {
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin([]),
    });

    const table = screen.getByRole("table", { name: "Plans" });
    const basic = table.getByRole("row", { name: /Basic/ });
    const plus = table.getByRole("row", { name: /Plus/ });
    await expect
      .element(basic.getByRole("button", { name: /Enable/ }))
      .toHaveAttribute("aria-haspopup", "dialog");
    await expect
      .element(plus.getByRole("button", { name: /Edit/ }))
      .toHaveAttribute("aria-haspopup", "dialog");
    await expect
      .element(plus.getByRole("button", { name: /Disable/ }))
      .toHaveAttribute("aria-haspopup", "dialog");
  });

  it("should_enable_an_off_value_through_the_keyed_upsert", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin(sent),
    });

    await screen.getByRole("button", { name: "Enable Basic" }).click();
    const dialog = page.getByRole("dialog", { name: "Enable Basic" });
    await expect.element(dialog.getByLabelText(/^Seats/)).toHaveValue("1");
    await dialog.getByLabelText(/^Seats/).fill(String(NEW_SEATS));
    await dialog.getByRole("button", { name: "Enable" }).click();

    await expect
      .poll(() => sent)
      .toEqual([
        {
          method: "PUT",
          plan: "basic",
          body: { seats: NEW_SEATS, trial_days: null, features: [] },
        },
      ]);
    await expectToast("Basic enabled");
  });

  it("should_edit_a_configured_value_prefilled_from_its_row", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin(sent),
    });

    await screen.getByRole("button", { name: "Edit Plus" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Plus" });
    await expect.element(dialog.getByLabelText(/^Seats/)).toHaveValue(String(PLUS_SEATS));
    await dialog.getByLabelText(/^Seats/).fill(String(NEW_SEATS));
    await dialog.getByRole("button", { name: "Save changes" }).click();

    await expect
      .poll(() => sent.map(({ method, plan }) => `${method} ${plan}`))
      .toEqual(["PUT plus"]);
  });

  it("should_disable_a_value_after_confirming", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin(sent),
    });

    expect(screen.getByRole("button", { name: "Disable Basic" }).query()).toBeNull();
    await screen.getByRole("button", { name: "Disable Plus" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Disable Plus?" });
    await confirm.getByRole("button", { name: "Disable" }).click();

    await expect.poll(() => sent).toEqual([{ method: "DELETE", plan: "plus" }]);
    await expectToast("Plus disabled");
  });

  it("should_treat_a_value_already_gone_as_disabled", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin(sent, 404),
    });

    await screen.getByRole("button", { name: "Disable Plus" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Disable" }).click();

    await expectToast("Already off");
    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
    expect(sent).toEqual([{ method: "DELETE", plan: "plus" }]);
  });
});

describe("catalog row sub-lines", () => {
  it("should_write_conditional_parts_and_derived_item_fields", async () => {
    const derived: ConfigOverrides = {
      resources: {
        customers: {
          fields: {
            ...CATALOG_LABELS,
            "plans[].trialText": {
              type: "string",
              derive: {
                cases: [{ when: { field: "trial_days", op: "empty" }, value: "No trial" }],
                otherwise: "{trial_days}-day trial",
              },
            },
          },
        },
      },
    };
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin([], 204, derived),
      fields: {
        customers: {
          plans: {
            item: {
              secondary: [
                "{seats} seats",
                { text: "Small team", when: { field: "seats", op: "lt", value: PLUS_SEATS + 1 } },
                { text: "Large team", when: { field: "seats", op: "gt", value: PLUS_SEATS } },
                "{trialText}",
              ],
            },
          },
        },
      },
    });

    const row = screen.getByRole("table", { name: "Plans" }).getByRole("row", { name: /Plus/ });
    await expect
      .element(row.getByText(`${String(PLUS_SEATS)} seats · Small team · No trial`))
      .toBeVisible();
  });
});

const NEXT_REQUEST = "Updates apply right away.";
const WORDED: ConfigOverrides = {
  resources: {
    customers: {
      fields: {
        ...CATALOG_LABELS,
        plans: {
          itemOperations: {
            create: "customers.plans.set",
            update: "customers.plans.set",
            delete: "customers.plans.remove",
            key: "plan",
            description: `{description} ${NEXT_REQUEST}`,
          },
        },
      },
    },
  },
};

function itemParams(searchStr: string): readonly (string | null)[] {
  const found = new URLSearchParams(searchStr);
  return [found.get("action"), found.get("item")];
}

describe("catalog item editor in the url", () => {
  it("should_word_a_linked_editor_for_an_off_value_like_its_row", async () => {
    const { router } = await renderShell(
      `/customers/${CUSTOMER_ID}?action=customers.plans.set&item=basic`,
      { admin: catalogAdmin([], 204, WORDED) },
    );

    const dialog = page.getByRole("dialog", { name: "Enable Basic" });
    await expect
      .element(dialog.getByText(`One seat, community support. ${NEXT_REQUEST}`))
      .toBeVisible();
    await expect.element(dialog.getByRole("button", { name: "Enable" })).toBeVisible();
    expect(itemParams(router.state.location.searchStr)).toEqual(["customers.plans.set", "basic"]);
  });

  it("should_word_a_linked_editor_for_a_configured_value_as_an_edit", async () => {
    await renderShell(`/customers/${CUSTOMER_ID}?action=customers.plans.set&item=plus`, {
      admin: catalogAdmin([], 204, WORDED),
    });

    const dialog = page.getByRole("dialog", { name: "Edit Plus" });
    await expect.element(dialog.getByLabelText(/^Seats/)).toHaveValue(String(PLUS_SEATS));
    await expect
      .element(dialog.getByText(`Team seats with email support. ${NEXT_REQUEST}`))
      .toBeVisible();
  });

  it("should_drop_the_params_when_the_linked_editor_closes", async () => {
    const { router } = await renderShell(
      `/customers/${CUSTOMER_ID}?action=customers.plans.set&item=plus`,
      { admin: catalogAdmin([], 204, WORDED) },
    );

    const dialog = page.getByRole("dialog", { name: "Edit Plus" });
    await expect.element(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await expect.poll(() => itemParams(router.state.location.searchStr)).toEqual([null, null]);
    expect(page.getByRole("dialog").query()).toBeNull();
  });

  it("should_title_the_editor_from_the_item_operations_templates", async () => {
    const titled: ConfigOverrides = {
      resources: {
        customers: {
          fields: {
            ...CATALOG_LABELS,
            plans: {
              itemOperations: {
                create: "customers.plans.set",
                update: "customers.plans.set",
                key: "plan",
                titles: { create: "Switch on {name}", update: "Tune {name} ({seats} seats)" },
              },
            },
          },
        },
      },
    };
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin([], 204, titled),
    });

    await screen.getByRole("button", { name: "Edit Plus" }).click();
    await expect
      .element(page.getByRole("dialog", { name: `Tune Plus (${String(PLUS_SEATS)} seats)` }))
      .toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
    await screen.getByRole("button", { name: "Enable Basic" }).click();
    await expect.element(page.getByRole("dialog", { name: "Switch on Basic" })).toBeVisible();
  });

  it("should_put_an_opened_editor_in_the_url_without_a_history_entry", async () => {
    const { screen, router } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin([], 204, WORDED),
    });
    const entries = router.history.length;

    await screen.getByRole("button", { name: "Edit Plus" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Plus" });
    await expect.element(dialog).toBeVisible();
    await expect
      .poll(() => itemParams(router.state.location.searchStr))
      .toEqual(["customers.plans.set", "plus"]);
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await expect.poll(() => itemParams(router.state.location.searchStr)).toEqual([null, null]);
    expect(router.history.length).toBe(entries);
    await screen.getByRole("button", { name: "Edit Plus" }).click();
    await expect.element(page.getByRole("dialog", { name: "Edit Plus" })).toBeVisible();
  });
});

const RULED: ConfigOverrides = {
  ...OVERRIDES,
  operations: {
    "customers.plans.set": {
      fields: {
        trial_days: {
          visibleWhen: { field: "$path.plan", op: "in", value: ["plus", "pro"] },
          maximumFrom: "seats",
          messages: { maximumFrom: "Keep it within {other}" },
        },
      },
    },
  },
};

describe("item forms ruled by the item key", () => {
  it("should_show_a_field_only_for_the_path_values_its_rule_names", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin(sent, 204, RULED),
    });

    await screen.getByRole("button", { name: "Enable Basic" }).click();
    const basic = page.getByRole("dialog", { name: "Enable Basic" });
    await expect.element(basic.getByLabelText(/^Seats/)).toBeVisible();
    expect(basic.getByLabelText(/^Trial days/).query()).toBeNull();
    await basic.getByRole("button", { name: "Enable" }).click();

    await expect
      .poll(() => sent)
      .toEqual([{ method: "PUT", plan: "basic", body: { seats: 1, features: [] } }]);
  });

  it("should_check_a_bound_read_from_another_field_before_sending", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin(sent, 204, RULED),
    });

    await screen.getByRole("button", { name: "Edit Plus" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Plus" });
    await dialog.getByLabelText(/^Trial days/).fill(String(PLUS_SEATS + 1));
    await dialog.getByRole("button", { name: "Save changes" }).click();

    await expect.element(dialog.getByText("Keep it within Seats")).toBeVisible();
    expect(sent).toEqual([]);
  });
});

const FEATURES: Readonly<Record<string, readonly ChecklistOption[]>> = {
  basic: [{ value: "export", label: "Export", description: "CSV downloads." }],
  pro: [
    { value: "export", label: "Export", description: "CSV downloads." },
    { value: "audit", label: "Audit log", description: "Who changed what.", requires: ["export"] },
  ],
};

function planOf(values: Readonly<Record<string, unknown>>): string {
  const path = values["$path"];
  const plan: unknown = typeof path === "object" && path !== null ? Reflect.get(path, "plan") : "";
  return typeof plan === "string" ? plan : "";
}

function FeatureInput({ id, label, value, values, onChange }: KindInputProps<readonly string[]>) {
  return (
    <FieldChecklist
      id={id}
      label={label}
      value={value ?? []}
      onChange={onChange}
      options={FEATURES[planOf(values)] ?? []}
      included="Sign-in"
    />
  );
}

const features = defineKind<readonly string[]>({
  name: "plan-features",
  match: (field) => field.name === "features",
  parse: (value) =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : undefined,
  text: (value) => value.join(", "),
  input: FeatureInput,
});

describe("a field checklist kind in an item form", () => {
  it("should_offer_the_options_of_the_item_key_and_send_what_they_require", async () => {
    const sent: Sent[] = [];
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: catalogAdmin(sent),
      kinds: [features],
    });

    await screen.getByRole("button", { name: "Enable Basic" }).click();
    const basic = page.getByRole("dialog", { name: "Enable Basic" });
    await expect.element(basic.getByRole("checkbox", { name: "Export" })).toBeVisible();
    expect(basic.getByRole("checkbox", { name: "Audit log" }).query()).toBeNull();
    await basic.getByRole("button", { name: "Cancel" }).click();

    await screen.getByRole("button", { name: "Enable Pro" }).click();
    const pro = page.getByRole("dialog", { name: "Enable Pro" });
    await pro.getByRole("checkbox", { name: "Audit log" }).click();
    await pro.getByRole("button", { name: "Enable" }).click();

    await expect
      .poll(() => sent)
      .toEqual([
        {
          method: "PUT",
          plan: "pro",
          body: { seats: 1, trial_days: null, features: ["export", "audit"] },
        },
      ]);
  });
});

describe("an item form error placed on a field", () => {
  it("should_show_the_operation_error_copy_under_its_field", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("customers", () => customer(CUSTOMER_ID, { plans: [] })),
        lumen.list("customers", []),
        http.put(`${LUMEN_BASE_URL}/customers/:customer/plans/:plan`, () =>
          HttpResponse.json({ message: "Too many" }, { status: 409 }),
        ),
      ],
      {
        ...OVERRIDES,
        operations: {
          "customers.plans.set": {
            errors: { "409": { message: "No seats left on this plan", field: "seats" } },
          },
        },
      },
      {},
      catalogSpec(),
    );
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, { admin });

    await screen.getByRole("button", { name: "Enable Basic" }).click();
    const dialog = page.getByRole("dialog", { name: "Enable Basic" });
    await dialog.getByRole("button", { name: "Enable" }).click();

    await expect.element(dialog.getByText("No seats left on this plan")).toBeVisible();
    await expect.element(dialog.getByLabelText(/^Seats/)).toHaveAttribute("aria-invalid", "true");
  });
});

describe("the disable confirm of a catalog row", () => {
  function confirmAdmin(confirm?: { readonly title: string; readonly body?: string }) {
    return catalogAdmin([], 204, {
      ...OVERRIDES,
      ...(confirm === undefined ? {} : { operations: { "customers.plans.remove": { confirm } } }),
    });
  }

  it("should_title_the_confirm_with_the_operation_template", async () => {
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, {
      admin: confirmAdmin({
        title: "Turn off {plan|label} for {name}?",
        body: "Seats on {name} stop at once.",
      }),
    });

    await screen.getByRole("button", { name: "Disable Plus" }).click();

    const confirm = page.getByRole("alertdialog", { name: "Turn off Plus for Plus?" });
    await expect.element(confirm).toBeVisible();
    await expect.element(confirm.getByText("Seats on Plus stop at once.")).toBeVisible();
  });

  it("should_default_the_title_to_disable_the_value", async () => {
    const { screen } = await renderShell(`/customers/${CUSTOMER_ID}`, { admin: confirmAdmin() });

    await screen.getByRole("button", { name: "Disable Plus" }).click();

    await expect.element(page.getByRole("alertdialog", { name: "Disable Plus?" })).toBeVisible();
  });
});
