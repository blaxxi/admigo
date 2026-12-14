import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { createTestAdmin, customer, lumenSpecWith, order, product } from "../factories";
import { lumen } from "../msw/lumen";
import { renderShell } from "../shell";
import "../../src/app/styles/styles.css";

const LONG = `${"A calm opening paragraph about the product. ".repeat(12)}The final word.`;
const CHARS = 80;
const SECTION_GAP = 16;

function orders() {
  return createTestAdmin([
    lumen.record("orders", () =>
      order(22, { customer: customer(4, { email: "ada@example.test" }), customer_id: 4 }),
    ),
    lumen.list("orders", []),
    lumen.list("customers", [customer(4)]),
  ]);
}

function facts(): string {
  return document.querySelector('[data-slot="facts"]')?.textContent ?? "";
}

describe("nested record paths", () => {
  it("should_show_facts_from_nested_paths_with_the_nested_field_labels", async () => {
    await renderShell("/orders/22", {
      admin: orders(),
      records: { orders: { facts: ["status", "payment.brand", "customer.email"] } },
    });

    await expect.poll(facts).toContain("visa");
    expect(facts()).toContain("Brand");
    expect(facts()).toContain("ada@example.test");
  });

  it("should_add_a_section_of_fields_from_nested_paths", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: orders(),
      sections: {
        orders: {
          add: [{ id: "card", title: "Card on file", fields: ["payment.brand", "payment.last4"] }],
        },
      },
    });

    const card = screen.getByRole("region", { name: "Card on file" });
    await expect.element(card.getByText("visa")).toBeVisible();
    await expect.element(card.getByText("4242")).toBeVisible();
  });
});

describe("grouped section fields", () => {
  it("should_show_two_fields_under_one_label_and_leave_them_out_of_details", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: orders(),
      sections: {
        orders: {
          add: [
            {
              id: "state",
              title: "State",
              column: "side",
              fields: ["total", { label: "Lifecycle", fields: ["status", "placed_on"] }],
            },
          ],
        },
      },
    });

    const section = screen.getByRole("region", { name: "State" });
    await expect.element(section.getByText("Lifecycle", { exact: true })).toBeVisible();
    const terms = [...section.element().querySelectorAll("dt")].map((term) => term.textContent);
    expect(terms).toEqual(["Total", "Lifecycle"]);
    const lifecycle = section.element().querySelectorAll("dd")[1];
    expect(lifecycle?.textContent).toContain("Paid");
    expect(lifecycle?.querySelectorAll('[data-slot="fact-part"]').length).toBe(2);
    const details = document.querySelector('[data-slot="details"]')?.textContent ?? "";
    expect(details).toContain("Refunded");
    expect(details).not.toContain("Status");
    expect(details).not.toContain("Total");
  });
});

describe("side column slots", () => {
  it("should_keep_the_section_gap_between_a_side_slot_and_the_rail", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: orders(),
      sections: {
        orders: { add: [{ id: "state", title: "State", column: "side", fields: ["total"] }] },
      },
    });

    const section = screen.getByRole("region", { name: "State" });
    await expect.element(section).toBeVisible();
    const rail = document.querySelector('[data-slot="record-rail"]');
    const gap =
      (rail?.getBoundingClientRect().top ?? 0) - section.element().getBoundingClientRect().bottom;
    expect(gap).toBeGreaterThanOrEqual(SECTION_GAP);
  });
});

function unsigned() {
  return createTestAdmin(
    [lumen.record("orders", () => order(22, { placed_on: null })), lumen.list("orders", [])],
    { resources: { orders: { fields: { placed_on: { emptyText: "Not given" } } } } },
  );
}

describe("empty nested values", () => {
  it("should_keep_an_empty_fact_with_its_empty_text", async () => {
    await renderShell("/orders/22", {
      admin: unsigned(),
      records: { orders: { facts: ["payment.brand", "placed_on"] } },
    });

    await expect.poll(facts).toContain("visa");
    expect(facts()).toContain("Not given");
  });

  it("should_keep_an_empty_section_field_with_its_empty_text", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: unsigned(),
      sections: {
        orders: {
          add: [{ id: "card", title: "Card on file", fields: ["payment.brand", "placed_on"] }],
        },
      },
    });

    const card = screen.getByRole("region", { name: "Card on file" });
    await expect.element(card.getByText("visa")).toBeVisible();
    await expect.element(card.getByText("Not given")).toBeVisible();
  });
});

const PROGRESS = {
  progress: {
    type: "object",
    properties: { packed: { type: "integer" }, items: { type: "integer" } },
  },
};

function packing(totalField: string, progressLabel?: string) {
  return createTestAdmin(
    [
      lumen.record("orders", () => order(22, { progress: { packed: 3, items: 8 } })),
      lumen.list("orders", []),
    ],
    {
      resources: {
        orders: {
          fields: {
            "progress.packed": {
              format: "progress",
              totalField,
              ...(progressLabel === undefined ? {} : { progressLabel }),
            },
          },
        },
      },
    },
    {},
    lumenSpecWith({ OrderResource: PROGRESS }),
  );
}

describe("nested progress facts", () => {
  it("should_draw_a_nested_count_against_its_sibling_total", async () => {
    await renderShell("/orders/22", {
      admin: packing("items"),
      records: { orders: { facts: ["status", "progress.packed"] } },
    });

    await expect.poll(facts).toContain("3/8");
    expect(document.querySelector('[data-slot="facts"] [role="meter"]')).not.toBeNull();
  });

  it("should_draw_a_nested_count_against_a_total_named_by_its_path", async () => {
    await renderShell("/orders/22", {
      admin: packing("progress.items"),
      records: { orders: { facts: ["status", "progress.packed"] } },
    });

    await expect.poll(facts).toContain("3/8");
  });
});

describe("worded progress facts", () => {
  it("should_word_a_progress_fact_above_its_meter_with_the_progress_label", async () => {
    await renderShell("/orders/22", {
      admin: packing("items", "{value} / {total} items packed"),
      records: { orders: { facts: ["status", "progress.packed"] } },
    });

    await expect.poll(facts).toContain("3 / 8 items packed");
    const progress = document.querySelector('[data-slot="facts"] [data-slot="progress"]');
    expect(progress?.getAttribute("data-layout")).toBe("stacked");
    expect(progress?.firstElementChild?.textContent).toBe("3 / 8 items packed");
  });
});

describe("clamped and collapsed field sections", () => {
  it("should_clamp_long_prose_and_show_it_in_full_on_request", async () => {
    const { screen } = await renderShell("/products/4", {
      admin: createTestAdmin([
        lumen.record("products", () => product(4, { description: { en: LONG } })),
      ]),
      fields: {
        products: { description: { clamp: { chars: CHARS, more: "Show full description" } } },
      },
    });

    const more = screen.getByRole("button", { name: "Show full description" });
    await expect.element(more).toBeVisible();
    expect(document.body.textContent).not.toContain("The final word.");
    await more.click();
    await expect.element(screen.getByText(/The final word\./)).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Show less" })).toBeVisible();
  });

  it("should_clamp_prose_to_lines_and_offer_the_rest_only_when_it_overflows", async () => {
    const { screen } = await renderShell("/products/4", {
      admin: createTestAdmin([
        lumen.record("products", () => product(4, { description: { en: LONG } })),
      ]),
      fields: { products: { description: { clamp: { lines: 2 } } } },
    });

    const more = screen.getByRole("button", { name: "Show more" });
    await expect.element(more).toBeVisible();
    const box = document.querySelector<HTMLElement>('[data-slot="clamped"] > div');
    expect(box?.scrollHeight).toBeGreaterThan(box?.clientHeight ?? 0);
    await more.click();
    await expect.element(screen.getByRole("button", { name: "Show less" })).toBeVisible();
    expect(box?.scrollHeight).toBeLessThanOrEqual((box?.clientHeight ?? 0) + 1);
  });

  it("should_keep_a_collapsed_field_section_closed_until_asked", async () => {
    const { screen } = await renderShell("/products/4", {
      admin: createTestAdmin([
        lumen.record("products", () => product(4, { description: { en: LONG } })),
      ]),
      fields: { products: { description: { collapsed: "Show the description" } } },
    });

    const toggle = screen.getByRole("button", { name: "Show the description" });
    await expect.element(toggle).toBeVisible();
    expect(page.getByText(/The final word\./).query()).toBeNull();
    await toggle.click();
    await expect.element(screen.getByText(/The final word\./)).toBeVisible();
  });
});

describe("record surface formats", () => {
  it("should_format_a_record_fact_with_its_record_surface_format", async () => {
    const admin = createTestAdmin(
      [lumen.record("orders", () => order(22, { wait_ms: 11193 })), lumen.list("orders", [])],
      {
        resources: {
          orders: {
            fields: {
              wait_ms: {
                type: "integer",
                label: "Wait",
                format: "duration",
                unit: "ms",
                durationStyle: "precise",
                surfaces: { record: { format: "number" } },
              },
            },
          },
        },
      },
    );
    await renderShell("/orders/22", {
      admin,
      records: { orders: { facts: ["status", "wait_ms"] } },
    });

    await expect.poll(facts).toContain("11,193 ms");
  });
});

function tiered() {
  return createTestAdmin(
    [
      lumen.record("orders", () =>
        order(22, { customer: customer(4, { tier: "gold" }), customer_id: 4 }),
      ),
      lumen.list("orders", []),
      lumen.list("customers", [customer(4)]),
    ],
    {
      resources: {
        customers: {
          fields: { tier: { type: "enum", label: "Tier", enumValues: ["gold", "silver"] } },
        },
      },
    },
  );
}

const CHIP = '[data-slot="status-tag"], [data-slot="status-text"], [data-slot="tag"]';

describe("plain enum values on the record", () => {
  it("should_write_an_enum_shown_as_text_plainly_in_facts_and_sections", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: orders(),
      fields: { orders: { status: { as: "text" } } },
      records: { orders: { facts: ["status", "total"] } },
      sections: { orders: { add: [{ id: "state", title: "State", fields: ["status"] }] } },
    });

    const section = screen.getByRole("region", { name: "State" });
    await expect.element(section.getByText("Paid")).toBeVisible();
    await expect.poll(facts).toContain("Paid");
    const strip = document.querySelector('[data-slot="facts"]');
    expect(strip?.querySelectorAll(CHIP).length).toBe(0);
    expect(section.element().querySelectorAll(CHIP).length).toBe(0);
  });

  it("should_write_a_nested_enum_shown_as_text_plainly_in_a_section", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: tiered(),
      fields: { customers: { tier: { as: "text" } } },
      sections: { orders: { add: [{ id: "buyer", title: "Buyer", fields: ["customer.tier"] }] } },
    });

    const section = screen.getByRole("region", { name: "Buyer" });
    await expect.element(section.getByText("Gold")).toBeVisible();
    expect(section.element().querySelectorAll(CHIP).length).toBe(0);
  });
});

const CHARACTERISTICS = {
  characteristics: { type: "object", nullable: true },
  specs: { type: "object", nullable: true },
};

function characterized() {
  return createTestAdmin(
    [
      lumen.record("orders", () =>
        order(22, {
          customer_id: 4,
          characteristics: { "Primary finish": "Solid oak", Capacity: 48210, Lock: true },
          specs: { engine: { cylinders: 6 } },
        }),
      ),
      lumen.list("orders", [
        order(22, {
          customer_id: 4,
          characteristics: { "Primary finish": "Solid oak", Capacity: 48210, Lock: true },
        }),
      ]),
      lumen.list("customers", [customer(4)]),
    ],
    {},
    {},
    lumenSpecWith({ OrderResource: CHARACTERISTICS }),
  );
}

describe("flat object facts", () => {
  it("should_show_a_flat_object_of_scalars_as_label_value_facts", async () => {
    const { screen } = await renderShell("/orders/22", { admin: characterized() });

    const section = screen.getByRole("region", { name: "Characteristics" });
    await expect.element(section.getByText("Solid oak")).toBeVisible();
    const terms = [...section.element().querySelectorAll("dt")].map((term) => term.textContent);
    expect(terms).toEqual(["Primary finish", "Capacity", "Lock"]);
    expect(section.element().querySelector("pre, .cm-editor")).toBeNull();
  });

  it("should_keep_the_json_viewer_for_nested_objects", async () => {
    const { screen } = await renderShell("/orders/22", { admin: characterized() });

    const section = screen.getByRole("region", { name: "Specs" });
    await expect.element(section.getByText(/cylinders/)).toBeVisible();
    expect(section.element().querySelector('[data-slot="object-facts"]')).toBeNull();
  });

  it("should_show_the_flat_object_as_facts_in_the_peek", async () => {
    const { screen } = await renderShell("/orders?peek=22", { admin: characterized() });

    const preview = screen.getByRole("dialog", { name: "Record preview" });
    await expect.element(preview.getByText("Solid oak")).toBeVisible();
    expect(preview.element().querySelector('[data-slot="object-facts"]')).not.toBeNull();
  });
});

describe("declared section slots", () => {
  it("should_show_a_slot_value_without_its_label_when_labels_are_off", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: orders(),
      sections: {
        orders: {
          add: [{ id: "brand", title: "Brand", labels: false, fields: ["payment.brand"] }],
        },
      },
    });

    const section = screen.getByRole("region", { name: "Brand" });
    await expect.element(section.getByText("visa")).toBeVisible();
    const terms = [...section.element().querySelectorAll("dt")];
    expect(terms.map((term) => term.className.includes("sr-only"))).toEqual([true]);
  });

  it("should_show_a_slot_field_shown_as_a_quote_unlabeled_under_the_facts", async () => {
    const note = "Please leave it at the door.";
    const admin = createTestAdmin(
      [lumen.record("orders", () => order(22, { notes: note })), lumen.list("orders", [])],
      {},
      {},
      lumenSpecWith({ OrderResource: { notes: { type: ["string", "null"] } } }),
    );
    const { screen } = await renderShell("/orders/22", {
      admin,
      fields: { orders: { notes: { as: "quote" } } },
      sections: {
        orders: { add: [{ id: "feedback", title: "Feedback", fields: ["status", "notes"] }] },
      },
    });

    const section = screen.getByRole("region", { name: "Feedback" });
    await expect.element(section.getByText(note)).toBeVisible();
    const quote = section.element().querySelector("blockquote");
    expect(quote?.textContent).toBe(note);
    const terms = [...section.element().querySelectorAll("dt")].map((term) => term.textContent);
    expect(terms).toEqual(["Status"]);
  });

  it("should_tone_a_slot_by_its_rules_and_word_its_description_from_the_record", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: orders(),
      sections: {
        orders: {
          add: [
            {
              id: "card",
              title: "Card on file",
              description: "Paid by {payment.brand|upper}",
              tone: [{ when: { field: "status", op: "eq", value: "paid" }, tone: "danger" }],
              fields: ["payment.last4"],
            },
            {
              id: "quiet",
              title: "Quiet",
              description: "Code {payment.missing}",
              tone: [{ when: { field: "status", op: "eq", value: "draft" }, tone: "danger" }],
              fields: ["total"],
            },
          ],
        },
      },
    });

    const card = screen.getByRole("region", { name: "Card on file" });
    await expect.element(card.getByText("Paid by VISA")).toBeVisible();
    expect(card.element().getAttribute("data-tone")).toBe("danger");
    const quiet = screen.getByRole("region", { name: "Quiet" });
    await expect.element(quiet).toBeVisible();
    expect(quiet.element().getAttribute("data-tone")).toBeNull();
    expect(quiet.element().textContent).not.toContain("Code");
  });

  it("should_fold_the_fields_of_a_collapsed_slot_until_asked", async () => {
    const { screen } = await renderShell("/orders/22", {
      admin: orders(),
      sections: {
        orders: {
          add: [
            {
              id: "raw",
              title: "Diagnostics",
              collapsed: "Show raw payment",
              fields: ["payment.brand", "payment.last4"],
            },
          ],
        },
      },
    });

    const toggle = screen.getByRole("button", { name: "Show raw payment" });
    await expect.element(toggle).toBeVisible();
    expect(page.getByText("4242").query()).toBeNull();
    await toggle.click();
    await expect.element(screen.getByText("4242")).toBeVisible();
  });

  it("should_leave_out_the_generated_section_of_an_object_a_slot_shows", async () => {
    const shown = await renderShell("/orders/22", { admin: packing("items") });
    await expect.element(shown.screen.getByRole("region", { name: "Progress" })).toBeVisible();
    shown.screen.unmount();

    const { screen } = await renderShell("/orders/22", {
      admin: packing("items"),
      sections: {
        orders: { add: [{ id: "packing", title: "Packing", fields: ["progress.packed"] }] },
      },
    });

    await expect.element(screen.getByRole("region", { name: "Packing" })).toBeVisible();
    expect(page.getByRole("region", { name: "Progress" }).query()).toBeNull();
  });
});

describe("slots reading through a relation", () => {
  it("should_leave_out_the_relation_card_of_a_relation_a_slot_reads_through", async () => {
    const shown = await renderShell("/orders/22", { admin: orders() });
    await expect
      .element(shown.screen.getByRole("region", { name: "Customer", exact: true }))
      .toBeVisible();
    shown.screen.unmount();

    const { screen } = await renderShell("/orders/22", {
      admin: orders(),
      sections: {
        orders: {
          add: [{ id: "buyer", title: "Buyer", column: "side", fields: ["customer.email"] }],
        },
      },
    });

    const buyer = screen.getByRole("region", { name: "Buyer" });
    await expect.element(buyer.getByText("ada@example.test")).toBeVisible();
    expect(page.getByRole("region", { name: "Customer", exact: true }).query()).toBeNull();
    const details = document.querySelector('[data-slot="details"]')?.textContent ?? "";
    expect(details).not.toContain("Customer");
  });
});

describe("generated text sections", () => {
  it("should_place_a_slot_before_the_generated_section_it_names", async () => {
    const admin = createTestAdmin(
      [
        lumen.record("orders", () => order(22, { answer: "Trade any time." })),
        lumen.list("orders", []),
      ],
      { resources: { orders: { fields: { answer: { format: "markdown" } } } } },
      {},
      lumenSpecWith({ OrderResource: { answer: { type: "string", maxLength: 4000 } } }),
    );
    const { screen } = await renderShell("/orders/22", {
      admin,
      sections: {
        orders: {
          add: [{ id: "card", title: "Card on file", before: "answer", fields: ["payment.brand"] }],
        },
      },
    });

    const answer = screen.getByRole("region", { name: "Answer" });
    await expect.element(answer).toBeVisible();
    const card = screen.getByRole("region", { name: "Card on file" }).element();
    const position = card.compareDocumentPosition(answer.element());
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("should_describe_a_text_section_from_the_record_and_leave_out_an_empty_line", async () => {
    const admin = (note: string | null) =>
      createTestAdmin(
        [
          lumen.record("orders", () => order(22, { answer: "Trade **any** time.", outcome: note })),
          lumen.list("orders", []),
        ],
        { resources: { orders: { fields: { answer: { format: "markdown" } } } } },
        {},
        lumenSpecWith({
          OrderResource: {
            answer: { type: "string", maxLength: 4000 },
            outcome: { type: ["string", "null"] },
          },
        }),
      );
    const fields = { orders: { answer: { description: "Outcome: {outcome|humanize}" } } };

    const first = await renderShell("/orders/22", { admin: admin("rules_answer"), fields });
    const answer = first.screen.getByRole("region", { name: "Answer" });
    await expect.element(answer).toHaveAccessibleDescription("Outcome: Rules answer");
    first.screen.unmount();

    const second = await renderShell("/orders/22", { admin: admin(null), fields });
    const bare = second.screen.getByRole("region", { name: "Answer" });
    await expect.element(bare).toBeVisible();
    expect(bare.element().getAttribute("aria-describedby")).toBeNull();
  });
});
