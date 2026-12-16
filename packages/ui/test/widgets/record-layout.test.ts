import { describe, expect, it } from "vitest";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { createTestAdmin, customer, order } from "../factories";
import { drivers as fleetDrivers, FLEET, routes, stops } from "../fixtures/fleet";
import {
  embeddedRows,
  lineItems,
  railPlan,
  recordLayout,
  scopedTitle,
  siblingRelations,
  subtitleParts,
  timelineEvents,
} from "../../src/widgets/record-view/model/layout";

const STATUSES = { "orders.status": { paid: { glyph: "half" as const, hue: "blue" as const } } };
const MONEY = {
  resources: {
    orders: { fields: { total: { type: "money" as const }, refunded: { type: "money" as const } } },
  },
};
const NOW = new Date("2026-11-12T12:00:00Z");

const unknownTarget = (): ResourceDef | undefined => undefined;

function fleetField(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true, ...extra };
}
const MAX_FACTS = 5;

function orders() {
  return createTestAdmin([], MONEY).resource("orders").def;
}

describe("record layout", () => {
  it("should_leave_the_period_out_of_the_facts_when_it_names_the_record", () => {
    const field = (name: string, type: "date" | "integer" | "string") => ({
      name,
      label: name,
      type,
      nullable: false,
      readOnly: false,
      required: false,
    });
    const def = {
      name: "monthly_usage",
      label: "Usage",
      path: "/monthly_usage",
      idField: "id",
      fields: [field("id", "string"), field("month", "date"), field("tasks_created", "integer")],
      operations: { list: true, get: true, create: false, update: false, delete: false },
    };

    const layout = recordLayout(def, {});

    expect(layout.facts.map((fact) => fact.name)).not.toContain("month");
    expect(layout.details.map((fact) => fact.name)).not.toContain("month");
  });

  it("should_give_translated_prose_of_short_strings_its_own_section", () => {
    const descriptions = fleetField("descriptions", "translatable", {
      locales: ["en", "de"],
      items: fleetField("descriptions", "string"),
    });
    const def = {
      name: "products",
      label: "Products",
      path: "/products",
      idField: "id",
      fields: [fleetField("id", "string"), fleetField("name", "string"), descriptions],
      operations: { list: true, get: true, create: false, update: false, delete: false },
    };

    const layout = recordLayout(def, {});

    expect(layout.sections.map((section) => section.field.name)).toEqual(["descriptions"]);
    expect(layout.details.map((fact) => fact.name)).not.toContain("descriptions");
  });

  it("should_keep_short_text_fields_as_details_and_prose_as_sections", () => {
    const text = (name: string) => ({
      name,
      label: name,
      type: "text" as const,
      nullable: false,
      readOnly: false,
      required: false,
    });
    const def = {
      name: "profiles",
      label: "People",
      path: "/profiles",
      idField: "id",
      fields: [
        { ...text("id"), type: "string" as const },
        text("name"),
        text("locale"),
        text("timezone"),
        text("description"),
      ],
      operations: { list: true, get: true, create: false, update: true, delete: false },
    };

    const layout = recordLayout(def, {});

    expect(layout.sections.map((section) => section.field.name)).toEqual(["description"]);
    expect(layout.details.map((field) => field.name)).toEqual(
      expect.arrayContaining(["locale", "timezone"]),
    );
  });

  it("should_file_contact_lists_under_contact_instead_of_sections", () => {
    const base = { nullable: false, readOnly: false, required: false };
    const def = {
      name: "profiles",
      label: "People",
      path: "/profiles",
      idField: "id",
      fields: [
        { ...base, name: "id", label: "id", type: "string" as const },
        { ...base, name: "name", label: "Name", type: "string" as const },
        {
          ...base,
          name: "phones",
          label: "Phones",
          type: "list" as const,
          items: { ...base, name: "item", label: "Item", type: "string" as const },
        },
        {
          ...base,
          name: "socials",
          label: "Socials",
          type: "list" as const,
          items: {
            ...base,
            name: "social",
            label: "Social",
            type: "object" as const,
            fields: [
              { ...base, name: "network", label: "Network", type: "string" as const },
              { ...base, name: "url", label: "URL", type: "url" as const },
            ],
          },
        },
        {
          ...base,
          name: "notes",
          label: "Notes",
          type: "list" as const,
          items: { ...base, name: "item", label: "Item", type: "string" as const },
        },
      ],
      operations: { list: true, get: true, create: false, update: true, delete: false },
    };

    const layout = recordLayout(def, {});
    const rail = railPlan(def, layout, {});

    expect(layout.sections.map((section) => section.field.name)).toEqual(["notes"]);
    expect(rail.contact.map((field) => field.name)).toEqual(["phones", "socials"]);
    expect(rail.details.map((field) => field.name)).not.toContain("phones");
  });

  it("should_lead_with_the_amount_when_the_resource_has_money_and_no_name", () => {
    const layout = recordLayout(orders(), STATUSES);

    expect(layout.lead).toEqual({
      kind: "money",
      field: expect.objectContaining({ name: "total" }),
    });
    expect(layout.status?.name).toBe("status");
  });

  it("should_lead_with_the_name_when_the_only_money_is_a_cost_of_an_event", () => {
    const field = (name: string, type: "money" | "string" | "datetime") => ({
      name,
      label: name,
      type,
      nullable: false,
      readOnly: false,
      required: false,
    });
    const def = {
      name: "maintenance_events",
      label: "Maintenance",
      path: "/maintenance_events",
      idField: "id",
      fields: [
        field("id", "string"),
        field("notes", "string"),
        field("scheduled_at", "datetime"),
        field("cost", "money"),
      ],
      operations: { list: true, get: true, create: true, update: true, delete: true },
    };

    const layout = recordLayout(def, {});

    expect(layout.lead).toEqual({ kind: "title" });
  });

  it("should_lead_with_the_name_when_the_resource_has_a_title_field", () => {
    const def = createTestAdmin().resource("customers").def;

    const layout = recordLayout(def, {});

    expect(layout.lead).toEqual({ kind: "title" });
    expect(layout.details.map((field) => field.name)).not.toContain("name");
  });

  it("should_pick_at_most_five_facts_starting_with_the_identifier_and_relations", () => {
    const layout = recordLayout(orders(), STATUSES);

    expect(layout.facts.length).toBeLessThanOrEqual(MAX_FACTS);
    expect(layout.facts.slice(0, 2).map((field) => field.name)).toEqual(["id", "customer"]);
    expect(layout.facts.map((field) => field.name)).toContain("payment");
    expect(layout.facts.map((field) => field.name)).not.toContain("customer_id");
  });

  it("should_list_plain_json_arrays_as_sections_and_keep_them_out_of_details", () => {
    const layout = recordLayout(orders(), STATUSES);

    expect(layout.sections.map((section) => section.field.name)).toEqual(["refunds", "lines"]);
    expect(layout.details.map((field) => field.name)).not.toContain("lines");
    expect(layout.details.map((field) => field.name)).not.toContain("total");
  });
});

describe("record timeline", () => {
  it("should_list_past_events_newest_first_and_drop_creation_on_the_lead_day", () => {
    const def = orders();
    const record = order(22, {
      placed_on: "2026-11-10",
      created_at: "2026-11-10T09:00:00Z",
      updated_at: "2026-11-10T09:00:30Z",
      refunds: [{ id: 1, amount: 50, reason: "Damaged", created_at: "2026-11-11T08:00:00Z" }],
    });

    const events = timelineEvents(recordLayout(def, STATUSES), record, NOW);

    expect(events.map((event) => event.field.name)).toEqual(["refunds", "payment", "placed_on"]);
    const refunds = def.fields.find((field) => field.name === "refunds");
    expect(events[0]?.item).toBeDefined();
    expect(events[0]?.item).toBe(refunds?.items);
    expect(events[0]?.detail).toEqual([
      { key: "amount", value: 50, money: true },
      { key: "reason", value: "Damaged", money: false },
    ]);
  });

  it("should_skip_future_and_missing_dates", () => {
    const def = createTestAdmin().resource("customers").def;
    const record = customer(1, { created_at: "2027-01-01T00:00:00Z", updated_at: null });

    const events = timelineEvents(recordLayout(def, {}), record, NOW);

    expect(events).toEqual([]);
  });
});

describe("record lifecycle", () => {
  it("should_show_the_current_status_at_the_last_update", () => {
    const def = orders();
    const record = order(22, {
      status: "paid",
      placed_on: "2026-11-01",
      created_at: "2026-11-01T09:00:00Z",
      updated_at: "2026-11-05T09:00:00Z",
    });

    const [latest] = timelineEvents(recordLayout(def, STATUSES), record, NOW);

    expect(latest?.field.name).toBe("status");
    expect(latest?.detail).toEqual([{ key: "status", value: "paid", money: false }]);
  });

  it("should_keep_header_facts_and_timestamps_out_of_details", () => {
    const layout = recordLayout(orders(), STATUSES);

    const names = layout.details.map((field) => field.name);
    expect(names).not.toContain("status");
    expect(names).not.toContain("placed_on");
    expect(names).not.toContain("created_at");
    expect(layout.updated?.name).toBe("updated_at");
    expect(layout.deductions.map((field) => field.name)).toEqual(["refunded"]);
  });

  it("should_total_each_line_and_the_subtotal_from_quantity_and_price", () => {
    const admin = createTestAdmin();
    const table = embeddedRows(
      [
        { product_id: 1, quantity: 2, unit_price: 12.5 },
        { product_id: 2, quantity: 1, unit_price: 3 },
      ],
      (name) => admin.resources.some(({ def }) => def.name === name),
    );
    if (table === undefined) throw new Error("No table.");

    const items = lineItems(table);

    expect(items.subtotal).toBe(28);
    expect(items.total({ quantity: 3, unit_price: 2 })).toBe(6);
  });
});

describe("embedded rows", () => {
  it("should_derive_columns_from_item_keys_and_link_ids_to_known_resources", () => {
    const admin = createTestAdmin();
    const items = [
      { product_id: 7, quantity: 2, unit_price: 12.5 },
      { product_id: 9, quantity: 1, unit_price: 3 },
    ];

    const table = embeddedRows(items, (name) =>
      admin.resources.some(({ def }) => def.name === name),
    );

    expect(table?.fields.map((field) => [field.name, field.type, field.label])).toEqual([
      ["product_id", "relation", "Product"],
      ["quantity", "number", "Quantity"],
      ["unit_price", "money", "Unit price"],
    ]);
    expect(table?.fields[0]?.relation).toMatchObject({ resource: "products" });
    expect(table?.rows).toHaveLength(2);
  });

  it("should_take_columns_from_declared_item_fields_and_fold_secondary_parts", () => {
    const declared = [
      { name: "id", type: "integer", label: "#", nullable: false, readOnly: true, required: true },
      {
        name: "sale_status",
        type: "string",
        label: "Status",
        nullable: true,
        readOnly: true,
        required: false,
        secondary: "→ {finish_status}",
      },
      {
        name: "finish_status",
        type: "string",
        label: "Finish",
        nullable: true,
        readOnly: true,
        required: false,
      },
      {
        name: "final_price",
        type: "money",
        label: "Final price",
        nullable: true,
        readOnly: true,
        required: false,
        money: { scale: "decimal", currency: "USD", fractionDigits: 0 },
      },
    ] as const;

    const table = embeddedRows(
      [{ id: 1, sale_status: "on_sale", finish_status: "sold", final_price: 4800 }],
      () => false,
      declared,
    );

    expect(table?.fields.map((field) => [field.name, field.type, field.label])).toEqual([
      ["sale_status", "string", "Status"],
      ["final_price", "money", "Final price"],
    ]);
  });

  it("should_return_nothing_when_the_value_is_not_a_list_of_objects", () => {
    expect(embeddedRows([1, 2], () => false)).toBeUndefined();
    expect(embeddedRows([], () => false)).toBeUndefined();
    expect(embeddedRows("text", () => false)).toBeUndefined();
  });
});

describe("record rail", () => {
  const names = (fields: readonly { readonly name: string }[]) => fields.map((field) => field.name);
  const PRODUCTS = {
    resources: {
      products: {
        fields: { price: { type: "money" as const }, image_url: { type: "image" as const } },
      },
    },
  };

  it("should_give_an_order_a_customer_card_payment_and_metadata_and_keep_short_facts_on_top", () => {
    const def = orders();

    const rail = railPlan(def, recordLayout(def, STATUSES), STATUSES);

    expect(names(rail.relations)).toEqual(["customer"]);
    expect(names(rail.unions)).toEqual(["payment"]);
    expect(names(rail.meta)).toEqual(["id", "created_at", "updated_at"]);
    expect(names(rail.facts)).toEqual(["status", "placed_on"]);
  });

  it("should_file_an_external_identifier_under_metadata_instead_of_facts_or_details", () => {
    const base = createTestAdmin().resource("customers").def;
    const account = {
      name: "subject",
      label: "Account ID",
      type: "string" as const,
      nullable: false,
      readOnly: false,
      required: true,
    };
    const def = { ...base, fields: [...base.fields, account] };

    const layout = recordLayout(def, {});
    const rail = railPlan(def, layout, {});

    expect(names(rail.meta)).toContain("subject");
    expect(names(rail.facts)).not.toContain("subject");
    expect(names(rail.details)).not.toContain("subject");
  });

  it("should_leave_a_synthetic_composite_key_out_of_the_metadata_when_its_parts_are_relations", () => {
    const base = orders();
    const def = {
      ...base,
      idField: "_key",
      key: ["customer_id", "status"],
      fields: [
        ...base.fields,
        {
          name: "_key",
          label: "Key",
          type: "string" as const,
          nullable: false,
          readOnly: true,
          required: false,
        },
      ],
    };

    const rail = railPlan(def, recordLayout(def, STATUSES), STATUSES);

    expect(names(rail.meta)).not.toContain("_key");
    expect(names(recordLayout(def, STATUSES).facts)).not.toContain("_key");
    expect(names(recordLayout(def, STATUSES).details)).not.toContain("_key");
  });

  it("should_not_list_other_records_by_the_same_creator_as_siblings", () => {
    const base = orders();
    const creator = {
      name: "created_by",
      label: "Created by",
      type: "relation" as const,
      nullable: true,
      readOnly: true,
      required: false,
      relation: { kind: "belongsTo" as const, resource: "customers" },
    };
    const def = { ...base, fields: [...base.fields, creator] };

    const relations = railPlan(def, recordLayout(def, STATUSES), STATUSES).relations;

    expect(names(relations)).toContain("created_by");
    expect(names(siblingRelations(def, relations, unknownTarget))).not.toContain("created_by");
  });

  it("should_not_list_siblings_or_repeat_the_key_when_the_key_is_the_parent_relation", () => {
    const base = orders();
    const def = { ...base, idField: "customer", key: ["customer"] };

    const rail = railPlan(def, recordLayout(def, STATUSES), STATUSES);

    expect(names(siblingRelations(def, rail.relations, unknownTarget))).toEqual([]);
    expect(names(rail.meta)).not.toContain("customer");
    expect(
      names(
        siblingRelations(
          base,
          railPlan(base, recordLayout(base, STATUSES), STATUSES).relations,
          unknownTarget,
        ),
      ),
    ).toEqual(["customer"]);
  });

  it("should_list_siblings_only_through_a_record_that_holds_its_parts", () => {
    const depots = {
      ...routes,
      name: "depots",
      fields: [
        ...routes.fields,
        fleetField("latitude", "number"),
        fleetField("longitude", "number"),
      ],
    };
    const drivers = {
      ...fleetDrivers,
      fields: [
        ...fleetDrivers.fields,
        fleetField("depotId", "relation", { relation: { kind: "belongsTo", resource: "depots" } }),
      ],
    };
    const all = [...FLEET, depots, drivers];
    const find = (name: string) => all.find((def) => def.name === name);
    const of = (def: ResourceDef) =>
      names(siblingRelations(def, railPlan(def, recordLayout(def, {}), {}).relations, find));

    expect(of(drivers)).not.toContain("depotId");
    expect(of(stops)).toContain("tripId");
  });

  it("should_leave_the_parent_name_out_of_a_list_title_the_record_title_already_names", () => {
    const scoped = (resource: string, name: string) => `${resource} · ${name}`;

    expect(scopedTitle("Projects they lead", "Lucia Moreno", "Lucia Moreno · Owner", scoped)).toBe(
      "Projects they lead",
    );
    expect(scopedTitle("Stops", "TR-19871", "Munich stop 2", scoped)).toBe("Stops · TR-19871");
  });

  it("should_give_a_customer_contact_rows", () => {
    const def = createTestAdmin([], {
      resources: { customers: { fields: { email: { type: "email" as const } } } },
    }).resource("customers").def;

    const rail = railPlan(def, recordLayout(def, {}), {});

    expect(names(rail.contact)).toEqual(["email", "phone", "socials"]);
    expect(rail.facts).toEqual([]);
  });

  it("should_leave_images_to_the_gallery_and_keep_the_category_status_and_amounts", () => {
    const def = createTestAdmin([], PRODUCTS).resource("products").def;
    const statuses = {
      "products.status": { active: { glyph: "check" as const, hue: "green" as const } },
    };

    const rail = railPlan(def, recordLayout(def, statuses), statuses);

    expect(rail.image).toBeUndefined();
    expect(names(rail.relations)).toEqual(["category"]);
    expect(names(rail.facts)).toEqual(["status", "price", "revenue"]);
  });

  it("should_keep_the_record_picture_when_a_list_of_related_records_has_pictures", () => {
    const expansion = fleetField("expansion", "object", {
      fields: [fleetField("name", "string"), fleetField("thumbnail_url", "image")],
    });
    const def = {
      ...createTestAdmin().resource("products").def,
      name: "games",
      fields: [
        fleetField("id", "integer"),
        fleetField("name", "string"),
        fleetField("image_url", "image"),
        fleetField("expansions", "list", { items: expansion }),
      ],
    };

    const layout = recordLayout(def, {});

    expect(layout.image?.name).toBe("image_url");
    expect(railPlan(def, layout, {}).image?.name).toBe("image_url");
  });

  it("should_show_the_other_image_fields_in_details_beside_the_configured_picture", () => {
    const def = {
      ...createTestAdmin().resource("products").def,
      name: "vehicles",
      imageField: "image_thumb_url",
      fields: [
        fleetField("id", "integer"),
        fleetField("name", "string"),
        fleetField("image_url", "image"),
        fleetField("image_path", "image"),
        fleetField("image_thumb_url", "image"),
      ],
    };

    const layout = recordLayout(def, {});

    expect(layout.image?.name).toBe("image_thumb_url");
    expect(names(layout.details)).toEqual(["image_url", "image_path"]);
  });

  it("should_add_a_payment_event_at_creation_to_the_timeline", () => {
    const def = orders();
    const record = order(22, {
      placed_on: "2026-11-10",
      created_at: "2026-11-10T09:00:00Z",
      updated_at: "2026-11-10T09:00:30Z",
    });

    const events = timelineEvents(recordLayout(def, STATUSES), record, NOW);

    expect(events.map((event) => [event.field.name, event.at])).toEqual([
      ["payment", "2026-11-10T09:00:00Z"],
      ["placed_on", "2026-11-10"],
    ]);
  });
});

describe("profile subtitle", () => {
  it("should_drop_a_contact_that_repeats_the_title", () => {
    const email = "diego.alvarez@cedar.test";

    expect(subtitleParts(email, [email, "(646) 697-6209"])).toEqual(["(646) 697-6209"]);
    expect(subtitleParts("Diego Alvarez", [email, undefined])).toEqual([email]);
  });
});
