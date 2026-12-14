import { describe, expect, it } from "vitest";
import { createAdmin, resolveConfig, validateConfig } from "../../src/index.js";
import type { ConfigOverrides } from "../../src/index.js";
import { parseConfigOverrides } from "../../src/config/parse.js";
import { fakeAdapter } from "../fake-adapter.js";
import { makeField, makeGenerated, makeOperation, makeResource } from "../factories.js";

const PARCELS = makeResource({
  name: "parcels",
  path: "/parcels",
  fields: [
    makeField({ name: "id", type: "integer", readOnly: true }),
    makeField({ name: "dispatch_date", type: "datetime" }),
    makeField({
      name: "product_id",
      type: "relation",
      relation: { resource: "parcels", kind: "belongsTo" },
    }),
    makeField({
      name: "owner",
      type: "object",
      fields: [makeField({ name: "name" }), makeField({ name: "email", type: "email" })],
    }),
    makeField({
      name: "orders",
      type: "list",
      items: makeField({ name: "order", type: "object", fields: [makeField({ name: "note" })] }),
    }),
  ],
});
const APPROVE = makeOperation({
  id: "requests.approve",
  path: "/requests/{request}/approve",
  method: "post",
  scope: "other",
});
const GENERATED = makeGenerated({ resources: [PARCELS], operations: [APPROVE] });

function issues(overrides: ConfigOverrides) {
  return validateConfig(resolveConfig(GENERATED, overrides), {
    overrides,
    generated: GENERATED,
  });
}

describe("override validation", () => {
  it("should_reject_an_unknown_field_override_and_suggest_the_rename", () => {
    const found = issues({
      resources: { parcels: { fields: { computed_dispatch_date: { label: "When" } } } },
    });

    expect(found).toEqual([
      expect.objectContaining({
        code: "override.unknownField",
        path: "resources.parcels.fields.computed_dispatch_date",
        message: expect.stringContaining('"dispatch_date"'),
      }),
    ]);
  });

  it("should_override_a_nested_field_by_its_path", () => {
    const resolved = resolveConfig(GENERATED, {
      resources: {
        parcels: {
          fields: {
            "owner.name": { label: "Seller", format: "multiline" },
            "orders.note": { label: "Order note" },
          },
        },
      },
    });

    const owner = resolved.resources[0]?.fields.find((field) => field.name === "owner");

    expect(owner?.fields?.find((field) => field.name === "name")).toMatchObject({
      label: "Seller",
      format: "multiline",
    });
    const orders = resolved.resources[0]?.fields.find((field) => field.name === "orders");
    expect(orders?.items?.fields?.[0]?.label).toBe("Order note");
    expect(resolved.resources[0]?.fields.map((field) => field.name)).not.toContain("owner.name");
    expect(
      issues({ resources: { parcels: { fields: { "owner.name": { label: "Seller" } } } } }),
    ).toEqual([]);
  });

  it("should_reject_a_nested_override_of_an_unknown_path", () => {
    const found = issues({
      resources: { parcels: { fields: { "owner.phone": { label: "Phone" } } } },
    });

    expect(found.map((issue) => [issue.code, issue.path])).toEqual([
      ["override.unknownField", "resources.parcels.fields.owner.phone"],
    ]);
  });

  it("should_reject_an_unknown_hidden_field", () => {
    const found = issues({
      resources: { parcels: { hiddenFields: ["owner.phone", "image_url"] } },
    });

    expect(found.map((issue) => [issue.code, issue.path])).toEqual([
      ["override.unknownField", "resources.parcels.hiddenFields.owner.phone"],
      ["override.unknownField", "resources.parcels.hiddenFields.image_url"],
    ]);
  });

  it("should_reject_an_override_of_an_unknown_operation", () => {
    const found = issues({ operations: { "requests.aprove": { label: "Approve" } } });

    expect(found).toEqual([
      expect.objectContaining({
        code: "override.unknownOperation",
        message: expect.stringContaining('"requests.approve"'),
      }),
    ]);
  });

  it("should_accept_dotted_hidden_fields_and_added_fields", () => {
    expect(
      issues({
        resources: {
          parcels: {
            hiddenFields: ["owner.email"],
            fields: { final_price: { type: "money", label: "Final price" } },
          },
        },
      }),
    ).toEqual([]);
  });
});

describe("override effects", () => {
  it("should_add_a_field_that_responses_carry_but_the_schema_lacks", () => {
    const config = resolveConfig(GENERATED, {
      resources: { parcels: { fields: { final_price: { type: "number" } } } },
    });
    const parcels = config.resources[0];

    expect(parcels?.fields.at(-1)).toMatchObject({
      name: "final_price",
      type: "number",
      label: "Final price",
      readOnly: true,
    });
  });

  it("should_drop_a_relation_when_the_override_clears_it", () => {
    const config = resolveConfig(GENERATED, {
      resources: { parcels: { fields: { product_id: { type: "integer", relation: null } } } },
    });
    const field = config.resources[0]?.fields.find((f) => f.name === "product_id");

    expect(field?.type).toBe("integer");
    expect(field).not.toHaveProperty("relation");
  });

  it("should_attach_an_operation_to_a_resource_by_override", () => {
    const config = resolveConfig(GENERATED, {
      operations: { "requests.approve": { resource: "parcels", scope: "member" } },
    });

    expect(config.actions).toEqual([
      expect.objectContaining({ operationId: "requests.approve", placement: ["row", "detail"] }),
    ]);
  });

  it("should_keep_the_error_copy_and_submit_gate_on_an_unplaced_operation", () => {
    const errors = {
      "409": "Someone else changed it.",
      "409:already_queued": { message: "Already queued.", reload: true },
    } as const;

    const config = resolveConfig(GENERATED, {
      operations: {
        "requests.approve": {
          placement: [],
          errors,
          form: { submitWhen: "changed", dirtyHint: "Unsaved changes" },
        },
      },
    });
    const operation = config.operations.find((candidate) => candidate.id === APPROVE.id);

    expect(operation).toMatchObject({
      errors,
      submitWhen: "changed",
      dirtyHint: "Unsaved changes",
    });
    expect(config.actions.map((action) => action.placement)).toEqual([[]]);
  });

  it("should_keep_a_submit_rule_on_an_operation_form", () => {
    const submitWhen = { when: { field: "note", op: "notEmpty" } } as const;

    const config = resolveConfig(
      GENERATED,
      parseConfigOverrides({ operations: { "requests.approve": { form: { submitWhen } } } }),
    );
    const operation = config.operations.find((candidate) => candidate.id === APPROVE.id);

    expect(operation).toMatchObject({ submitWhen });
  });

  it("should_keep_a_server_only_error_summary_on_an_operation_form", () => {
    const config = resolveConfig(GENERATED, {
      operations: { "requests.approve": { form: { errorSummary: "server" } } },
    });
    const operation = config.operations.find((candidate) => candidate.id === APPROVE.id);

    expect(operation).toMatchObject({ errorSummary: "server" });
  });

  it("should_keep_a_date_pattern_on_a_field_and_its_record_surface", () => {
    const config = resolveConfig(
      GENERATED,
      parseConfigOverrides({
        resources: {
          parcels: {
            fields: {
              dispatch_date: {
                datePattern: "dd.MM.yyyy",
                surfaces: { record: { datePattern: "d MMMM yyyy" } },
              },
            },
          },
        },
      }),
    );
    const field = config.resources[0]?.fields.find((f) => f.name === "dispatch_date");

    expect(field).toMatchObject({
      datePattern: "dd.MM.yyyy",
      surfaces: { record: { datePattern: "d MMMM yyyy" } },
    });
  });

  it("should_keep_titled_sections_with_paired_fields_on_an_operation_form", () => {
    const sections = [
      { title: "Paging", fields: [["perPage", "maxPage"]] },
      { title: "Note", fields: ["note"] },
    ];

    const config = resolveConfig(
      GENERATED,
      parseConfigOverrides({ operations: { "requests.approve": { form: { sections } } } }),
    );
    const operation = config.operations.find((candidate) => candidate.id === APPROVE.id);

    expect(operation).toMatchObject({ sections });
  });

  it("should_keep_the_dialog_width_of_an_operation_form", () => {
    const config = resolveConfig(
      GENERATED,
      parseConfigOverrides({ operations: { "requests.approve": { form: { width: "lg" } } } }),
    );
    const operation = config.operations.find((candidate) => candidate.id === APPROVE.id);

    expect(operation).toMatchObject({ formWidth: "lg" });
  });

  it("should_refuse_a_dialog_width_outside_the_known_sizes", () => {
    expect(() =>
      parseConfigOverrides({ operations: { "requests.approve": { form: { width: "xl" } } } }),
    ).toThrow();
  });

  it("should_keep_untitled_and_described_sections_on_an_operation_form", () => {
    const sections = [
      { fields: [["perPage", "maxPage"]] },
      { title: "Note", description: "Shown to the account owner.", fields: ["note"] },
    ];

    const config = resolveConfig(
      GENERATED,
      parseConfigOverrides({ operations: { "requests.approve": { form: { sections } } } }),
    );
    const operation = config.operations.find((candidate) => candidate.id === APPROVE.id);

    expect(operation).toMatchObject({ sections });
  });

  it("should_refuse_an_operation_form_section_without_fields", () => {
    expect(() =>
      parseConfigOverrides({
        operations: {
          "requests.approve": { form: { sections: [{ title: "Paging", fields: [] }] } },
        },
      }),
    ).toThrow();
  });

  it("should_keep_the_consent_and_reload_copy_on_an_operation", () => {
    const errors = {
      "409": { message: "The draft changed.", reload: true, reloadLabel: "Load current revision" },
    } as const;

    const config = resolveConfig(GENERATED, {
      operations: { "requests.approve": { errors, acknowledge: "I checked the citations" } },
    });
    const operation = config.operations.find((candidate) => candidate.id === APPROVE.id);

    expect(operation).toMatchObject({ errors, acknowledge: { label: "I checked the citations" } });
  });

  it("should_order_the_operation_form_fields_as_declared", () => {
    const fields = ["basis", "kind", "note"].map((name) => makeField({ name }));
    const operation = {
      ...APPROVE,
      body: {
        contentTypes: ["application/json"],
        fields,
        fieldsByContentType: { "application/json": fields },
        required: true,
      },
    };

    const config = resolveConfig(makeGenerated({ resources: [PARCELS], operations: [operation] }), {
      operations: { "requests.approve": { form: { order: ["kind", "basis"] } } },
    });

    expect(config.operations[0]?.body?.fields.map((field) => field.name)).toEqual([
      "kind",
      "basis",
      "note",
    ]);
  });

  it("should_reject_an_error_key_that_is_not_a_status", () => {
    expect(() =>
      resolveConfig(GENERATED, {
        operations: { "requests.approve": { errors: { "4xx": "Failed" } } },
      }),
    ).toThrow(/errors/);
  });

  it("should_hide_nested_fields_from_the_schema_and_from_records", async () => {
    const row = { id: 1, owner: { name: "Ann", email: "ann@example.test" } };
    const config = resolveConfig(GENERATED, {
      resources: { parcels: { hiddenFields: ["owner.email"] } },
    });
    const owner = config.resources[0]?.fields.find((f) => f.name === "owner");
    const admin = createAdmin(config, {
      adapter: fakeAdapter({
        get: () => Promise.resolve(row),
        list: () => Promise.resolve({ items: [row] }),
      }).adapter,
    });

    expect(owner?.fields?.map((f) => f.name)).toEqual(["name"]);
    expect(await admin.resource("parcels").get(1)).toEqual({ id: 1, owner: { name: "Ann" } });
    const listed = await admin.resource("parcels").list({
      filters: [],
      sort: [],
      page: { kind: "offset", page: 1, perPage: 10 },
    });
    expect(listed.items).toEqual([{ id: 1, owner: { name: "Ann" } }]);
  });

  it("should_merge_override_listing_keys_over_the_generated_listing", () => {
    const listed = makeGenerated({
      resources: [
        { ...PARCELS, listing: { items: "items", total: "meta.total", pageSize: "server" } },
      ],
    });

    expect(
      resolveConfig(listed, { resources: { parcels: { listing: { pageSize: 50 } } } }).resources[0]
        ?.listing,
    ).toEqual({ items: "items", total: "meta.total", pageSize: 50 });
    expect(
      resolveConfig(listed, { resources: { parcels: { listing: {} } } }).resources[0]?.listing,
    ).toEqual({ items: "items", total: "meta.total", pageSize: "server" });
  });

  it("should_drop_the_generated_listing_keys_an_override_unsets", () => {
    const listed = makeGenerated({
      resources: [{ ...PARCELS, listing: { items: "items", total: "meta.total" } }],
    });

    expect(
      resolveConfig(listed, { resources: { parcels: { listing: { unset: ["total"] } } } })
        .resources[0]?.listing,
    ).toEqual({ items: "items" });
  });
});

describe("resource presentation overrides", () => {
  it("should_title_records_by_the_named_field_when_titleField_is_set", () => {
    const config = resolveConfig(GENERATED, {
      resources: {
        parcels: {
          titleField: "label",
          fields: { label: { type: "string", derive: { template: "Parcel {id}" } } },
        },
      },
    });

    expect(config.resources[0]?.titleField).toBe("label");
  });

  it("should_keep_the_surfaces_a_derived_field_is_absent_from", () => {
    const config = resolveConfig(GENERATED, {
      resources: {
        parcels: {
          fields: {
            label: {
              type: "string",
              absentFrom: ["record", "list"],
              derive: { template: "Parcel {id}" },
            },
          },
        },
      },
    });

    const label = config.resources[0]?.fields.find((field) => field.name === "label");
    expect([...(label?.absentFrom ?? [])].sort()).toEqual(["create", "list", "record", "update"]);
  });

  it("should_add_a_derived_field_to_the_items_of_a_list", () => {
    const config = resolveConfig(GENERATED, {
      resources: {
        parcels: {
          fields: {
            "orders[].summary": { type: "string", derive: { template: "Order: {note}" } },
            "owner.handle": { type: "string", derive: { template: "@{name}" } },
          },
        },
      },
    });

    const fields = config.resources[0]?.fields;
    const order = fields?.find((field) => field.name === "orders")?.items?.fields;
    const summary = order?.find((field) => field.name === "summary");
    expect(summary).toMatchObject({ type: "string", readOnly: true, label: "Summary" });
    expect(summary?.derive).toEqual({ template: "Order: {note}" });
    expect(summary?.absentFrom).toEqual(expect.arrayContaining(["create", "update"]));
    const owner = fields?.find((field) => field.name === "owner")?.fields;
    expect(owner?.find((field) => field.name === "handle")?.derive).toEqual({
      template: "@{name}",
    });
    expect(
      issues({
        resources: {
          parcels: {
            fields: {
              "orders[].summary": { type: "string", derive: { template: "Order: {note}" } },
            },
          },
        },
      }),
    ).toEqual([]);
  });

  it("should_name_the_page_param_of_a_resource_list_url", () => {
    const config = resolveConfig(GENERATED, { resources: { parcels: { url: { page: "page" } } } });
    const parcels = createAdmin(config, { adapter: fakeAdapter().adapter }).resource("parcels");
    const query = parcels.parseQuery(new URLSearchParams("page=2")).query;

    expect(query.page).toMatchObject({ page: 2 });
    expect(parcels.serializeQuery(query).get("page")).toBe("2");
  });

  it("should_keep_a_field_filterable_when_it_is_absent_from_the_filter_bar", () => {
    const config = resolveConfig(GENERATED, {
      resources: { parcels: { fields: { id: { filterOps: ["eq"], absentFrom: ["filter"] } } } },
    });

    const id = config.resources[0]?.fields.find((field) => field.name === "id");
    expect(id?.absentFrom).toEqual(["filter"]);
    expect(id?.filterOps).toEqual(["eq"]);
  });

  it("should_keep_the_rule_that_shows_a_resource_link", () => {
    const when = { field: "dispatch_date", op: "notEmpty" } as const;
    const config = resolveConfig(GENERATED, {
      resources: {
        parcels: { links: [{ label: "Results", href: "/parcels/{id}/results", when }] },
      },
    });

    expect(config.resources[0]?.links).toEqual([
      { label: "Results", href: "/parcels/{id}/results", when },
    ]);
  });

  it("should_keep_a_link_drawn_as_a_button_with_an_icon", () => {
    const link = {
      label: "Meetings",
      to: { resource: "parcels" },
      icon: "calendar",
      variant: "button",
    } as const;
    const config = resolveConfig(GENERATED, { resources: { parcels: { links: [link] } } });

    expect(config.resources[0]?.links).toEqual([link]);
  });

  it("should_keep_a_link_to_another_record_tab_and_a_filtered_list", () => {
    const overrides: ConfigOverrides = {
      resources: {
        parcels: {
          links: [
            {
              label: "Same product",
              to: { resource: "parcels", filters: { product_id: "{product_id}" } },
              placement: ["record", "row"],
            },
          ],
          fields: {
            product_id: {
              link: {
                to: { resource: "parcels", id: "{product_id}", tab: "orders" },
                label: "Open",
              },
            },
          },
        },
      },
    };
    const config = resolveConfig(GENERATED, overrides);

    expect(config.resources[0]?.links?.[0]?.to).toEqual({
      resource: "parcels",
      filters: { product_id: "{product_id}" },
    });
    expect(config.resources[0]?.fields.find((field) => field.name === "product_id")?.link).toEqual({
      to: { resource: "parcels", id: "{product_id}", tab: "orders" },
      label: "Open",
    });
    expect(issues(overrides)).toEqual([]);
  });

  it("should_report_a_link_to_an_unknown_resource_or_filter_field", () => {
    const found = issues({
      resources: {
        parcels: {
          links: [{ label: "Orders", to: { resource: "orders" } }],
          fields: {
            owner: { link: { to: { resource: "parcels", filters: { seller: "{owner.name}" } } } },
          },
        },
      },
    });

    expect(found.map((issue) => [issue.code, issue.path])).toEqual([
      ["link.unknownTarget", "resources.parcels.fields.owner.link.to.filters.seller"],
      ["link.unknownTarget", "resources.parcels.links[0].to.resource"],
    ]);
  });

  it("should_accept_filters_carried_to_a_record_tab", () => {
    const found = issues({
      resources: {
        parcels: {
          fields: {
            owner: {
              link: {
                to: {
                  resource: "parcels",
                  id: "{id}",
                  tab: "orders",
                  filters: { buyer: "{owner.id}" },
                },
              },
            },
          },
        },
      },
    });

    expect(found).toEqual([]);
  });

  it("should_keep_a_secondary_line_per_surface", () => {
    const overrides: ConfigOverrides = {
      resources: {
        parcels: {
          fields: {
            dispatch_date: {
              secondary: "{owner.name}",
              surfaces: {
                list: { secondary: "{owner.email}" },
                record: { secondary: "{owner.name} · {owner.email}" },
              },
            },
          },
        },
      },
    };
    const config = resolveConfig(GENERATED, overrides);
    const field = config.resources[0]?.fields.find((own) => own.name === "dispatch_date");

    expect(field?.surfaces?.list?.secondary).toBe("{owner.email}");
    expect(field?.surfaces?.record?.secondary).toBe("{owner.name} · {owner.email}");
    expect(issues(overrides)).toEqual([]);
  });

  it("should_reject_a_link_with_both_an_href_and_a_route", () => {
    expect(() =>
      resolveConfig(GENERATED, {
        resources: {
          parcels: { links: [{ label: "Both", href: "/parcels", to: { resource: "parcels" } }] },
        },
      }),
    ).toThrow(/href or to/u);
  });

  it("should_report_a_titleField_that_names_no_field", () => {
    const found = issues({ resources: { parcels: { titleField: "headline" } } });

    expect(found).toContainEqual(
      expect.objectContaining({
        code: "resource.unknownField",
        path: "resources.parcels.titleField",
      }),
    );
  });
});

describe("field display overrides", () => {
  it("should_keep_a_unit_on_a_number_field", () => {
    const config = resolveConfig(GENERATED, {
      resources: { parcels: { fields: { id: { unit: "ms", format: "duration" } } } },
    });

    expect(config.resources[0]?.fields[0]).toMatchObject({ unit: "ms", format: "duration" });
  });
});

describe("resource behavior overrides", () => {
  it("should_carry_list_and_record_behavior_onto_the_resource", () => {
    const behavior = {
      operations: { duplicate: false },
      confirmDelete: { title: "Remove {name}?", body: "Notifications stop too." },
      refresh: { every: 30, while: { field: "status", op: "in" as const, value: ["queued"] } },
      bulk: { selectableWhen: { field: "status", op: "eq" as const, value: "open" } },
    };

    const [parcels] = resolveConfig(GENERATED, { resources: { parcels: behavior } }).resources;

    expect(parcels).toMatchObject(behavior);
  });

  it("should_report_behavior_rules_over_unknown_fields", () => {
    const ghost = { field: "ghost", op: "empty" as const };

    const found = issues({
      resources: {
        parcels: { refresh: { every: 30, while: ghost }, bulk: { selectableWhen: ghost } },
      },
    });

    expect(found.map(({ path }) => path)).toEqual([
      "resources.parcels.bulk.selectableWhen",
      "resources.parcels.refresh.while",
    ]);
  });
});
