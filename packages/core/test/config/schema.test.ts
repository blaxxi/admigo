import { describe, expect, it } from "vitest";
import { AdminError } from "../../src/errors.js";
import { configOverridesSchema } from "../../src/config/schema.js";
import { defineConfig } from "../../src/config/define.js";
import { parseConfigOverrides, parseGeneratedConfig } from "../../src/config/parse.js";
import { resolveConfig } from "../../src/config/resolve.js";
import { makeField, makeGenerated, makeOperation } from "../factories.js";

describe("parseGeneratedConfig", () => {
  it("should_reject_generated_config_when_version_missing", () => {
    expect(() => resolveConfig({ resources: [] })).toThrow(AdminError);
    expect(() => resolveConfig({ resources: [] })).toThrow(/version/);
  });

  it("should_return_config_when_input_valid", () => {
    const input = makeGenerated();
    expect(parseGeneratedConfig(input)).toEqual(input);
  });

  it("should_keep_numeric_enum_values_when_parsing", () => {
    const enumField = makeField({ name: "priority", type: "enum", enumValues: [1, 2, "high"] });
    const input = makeGenerated({
      resources: [{ ...makeGenerated().resources[0]!, fields: [enumField] }],
    });

    expect(parseGeneratedConfig(input).resources[0]?.fields[0]?.enumValues).toEqual([1, 2, "high"]);
  });

  it("should_include_issue_path_when_nested_field_invalid", () => {
    const input = makeGenerated();
    (input.resources[0]!.fields[0] as { type: string }).type = "bogus";
    expect(() => resolveConfig(input)).toThrow(/resources\.0\.fields\.0\.type/);
  });
});

describe("union metadata in config", () => {
  it("should_round_trip_union_variants_when_field_has_union", () => {
    const union = {
      discriminator: "method",
      variants: [{ value: "card", label: "Card", fields: [makeField({ name: "brand" })] }],
    };
    const field = makeField({ name: "payment", type: "json", union });
    const input = makeGenerated({
      resources: [{ ...makeGenerated().resources[0]!, fields: [field] }],
    });

    expect(parseGeneratedConfig(input).resources[0]?.fields[0]?.union).toEqual(union);
  });
});

describe("operations in config", () => {
  it("should_treat_operations_as_empty_when_plan_1_config_has_none", () => {
    const legacy: Record<string, unknown> = { ...makeGenerated() };
    delete legacy["operations"];

    expect(parseGeneratedConfig(legacy).operations).toEqual([]);
  });

  it("should_accept_every_operation_setting_its_type_allows", () => {
    const operation = makeOperation({
      input: { status: "archived" },
      formWidth: "lg",
      sections: [{ title: "Reason", fields: ["reason"] }],
    });

    expect(parseGeneratedConfig(makeGenerated({ operations: [operation] })).operations).toEqual([
      operation,
    ]);
  });

  it("should_round_trip_operations_when_present", () => {
    const input = makeGenerated({
      operations: [
        makeOperation({
          params: [
            { name: "id", in: "path", required: true, field: makeField({ name: "id" }) },
            {
              name: "ids",
              in: "query",
              required: false,
              style: "pipeDelimited",
              explode: false,
              field: makeField({ name: "ids" }),
            },
          ],
          body: {
            contentTypes: ["application/json"],
            fields: [makeField()],
            fieldsByContentType: { "application/json": [makeField()] },
            required: true,
          },
          crud: "update",
        }),
      ],
    });

    expect(parseGeneratedConfig(input)).toEqual(input);
  });

  it("should_round_trip_validation_when_generated_operation_declares_it", () => {
    const validation = {
      mode: "client",
      rules: { kind: "operation", operationId: "orders.rules", format: "fields", path: "data" },
    } as const;
    const input = makeGenerated({ operations: [makeOperation({ validation })] });

    expect(parseGeneratedConfig(input).operations[0]?.validation).toEqual(validation);
  });

  it("should_reject_record_rules_source_when_path_is_missing", () => {
    const resource = {
      ...makeGenerated().resources[0]!,
      validation: { rules: { kind: "record" } },
    };
    const input = makeGenerated({ resources: [resource as never] });

    expect(() => resolveConfig(input)).toThrow(/resources\.0\.validation\.rules/);
  });

  it("should_reject_field_check_when_depends_on_repeats_a_field", () => {
    const check = { operationId: "products.check", dependsOn: ["sku", "sku"] };
    const input = makeGenerated({
      resources: [{ ...makeGenerated().resources[0]!, fields: [makeField({ check })] }],
    });

    expect(() => resolveConfig(input)).toThrow(/resources\.0\.fields\.0\.check\.dependsOn/);
  });

  it("should_reject_operation_when_unknown_key_present", () => {
    const input = makeGenerated({ operations: [{ ...makeOperation(), extra: 1 } as never] });

    expect(() => resolveConfig(input)).toThrow(/operations\.0/);
  });

  it("should_accept_operation_overrides_when_parsing", () => {
    const overrides = { operations: { me: { label: "Who am I", hidden: false } } };

    expect(parseConfigOverrides(overrides)).toEqual(overrides);
  });

  it("should_reject_operation_override_when_unknown_key_present", () => {
    expect(() => resolveConfig(makeGenerated(), { operations: { me: { color: "red" } } })).toThrow(
      /operations/,
    );
  });
});

describe("defineConfig", () => {
  it("should_return_same_object_when_called", () => {
    const o = { exclude: ["x"] };
    expect(defineConfig(o)).toBe(o);
  });

  it("should_accept_valid_overrides_when_parsed_by_schema", () => {
    const o = { resources: { products: { label: "Catalog" } }, exclude: ["a"] };
    expect(configOverridesSchema.safeParse(o).success).toBe(true);
  });
});

describe("parseGeneratedConfig strictness", () => {
  it("should_reject_generated_config_when_unknown_key_present", () => {
    const input = { ...makeGenerated(), extra: true };

    const act = () => resolveConfig(input);

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/extra/);
  });
});

describe("parseConfigOverrides", () => {
  it("should_return_overrides_when_input_valid", () => {
    const input = {
      dataSource: { baseUrl: "https://api.test" },
      resources: { products: { label: "Catalog", fields: { price: { type: "money" } } } },
      exclude: ["audit_logs"],
    };

    const parsed = parseConfigOverrides(input);

    expect(parsed).toEqual(input);
  });

  it("should_reject_overrides_when_resource_override_key_is_misspelled", () => {
    const input = { resources: { products: { hiddenField: ["password_hash"] } } };

    const act = () => resolveConfig(makeGenerated(), input);

    expect(act).toThrow(AdminError);
    expect(act).toThrow(/resources\.products: .*hiddenField/);
  });

  it("should_reject_overrides_when_field_override_key_is_misspelled", () => {
    const input = { resources: { products: { fields: { price: { lable: "Cost" } } } } };

    const act = () => resolveConfig(makeGenerated(), input);

    expect(act).toThrow(/resources\.products\.fields\.price: .*lable/);
  });

  it("should_accept_an_initial_value_source_with_templates", () => {
    const initial = {
      from: ["draft.content", "published.content"],
      by: "kind",
      templates: { teach: { steps: [{ title: "" }] } },
    };
    const input = { resources: { guides: { fields: { content: { initial } } } } };

    expect(parseConfigOverrides(input)).toEqual(input);
    expect(() =>
      parseConfigOverrides({
        resources: { guides: { fields: { content: { initial: { by: "kind" } } } } },
      }),
    ).toThrow(/initial/);
  });

  it("should_reject_validate_only_when_parsing_neutral_config", () => {
    const input = { dataSource: { validateOnly: { confirm: { header: "X-Validated" } } } };
    expect(() => parseConfigOverrides(input)).toThrow(/RestAdapterOptions/);
  });

  it("should_reject_overrides_when_top_level_key_is_misspelled", () => {
    const act = () => resolveConfig(makeGenerated(), { exclued: ["x"] });

    expect(act).toThrow(/\(root\): .*exclued/);
  });

  it("should_accept_bulk_settings_when_resource_override_sets_them", () => {
    const input = {
      resources: {
        products: {
          bulk: {
            updateOperationId: "products.massEdit",
            deleteOperationId: "products.purge",
            maxSelectable: 500,
          },
        },
      },
    };

    const parsed = parseConfigOverrides(input);

    expect(parsed).toEqual(input);
  });

  it.each([0, -1, 1.5])(
    "should_reject_bulk_settings_when_max_selectable_is_%s",
    (maxSelectable) => {
      const input = { resources: { products: { bulk: { maxSelectable } } } };

      const act = () => resolveConfig(makeGenerated(), input);

      expect(act).toThrow(/resources\.products\.bulk\.maxSelectable/);
    },
  );

  it("should_accept_overrides_when_resource_and_field_names_are_unknown", () => {
    const input = { resources: { ghost: { fields: { phantom: { label: "Boo" } } } } };

    const parsed = parseConfigOverrides(input);

    expect(parsed).toEqual(input);
  });

  it("should_accept_constraint_overrides_when_config_parsed", () => {
    const input = {
      resources: {
        products: {
          fields: {
            name: {
              constraints: { minLength: 2, exclusiveMinimum: 0, uniqueItems: true },
              default: "n/a",
              writeOnly: true,
              description: "Product name",
              items: makeField(),
            },
          },
        },
      },
    };

    const parsed = parseConfigOverrides(input);

    expect(parsed).toEqual(input);
  });

  it("should_reject_overrides_when_constraint_key_is_unknown", () => {
    const input = { resources: { products: { fields: { name: { constraints: { minLen: 2 } } } } } };

    const act = () => resolveConfig(makeGenerated(), input);

    expect(act).toThrow(/minLen/);
  });
});

describe("field rules and option sources in config", () => {
  const withField = (extra: Record<string, unknown>) => {
    const input = makeGenerated();
    Object.assign(input.resources[0]!.fields[0]!, extra);
    return input;
  };

  it("should_accept_rules_and_options_when_parsing_generated_config", () => {
    const input = withField({
      visibleWhen: {
        all: [{ field: "id", op: "notEmpty" }, { not: { field: "id", op: "eq", value: 1 } }],
      },
      disabledWhen: { any: [{ field: "id", op: "in", value: [1, 2] }] },
      requiredWhen: { field: "id", op: "gt", value: 3 },
      options: { kind: "static", options: [{ value: 1, label: "One" }] },
    });

    expect(parseGeneratedConfig(input)).toEqual(input);
  });

  it("should_accept_a_hidden_rule_on_every_kind_of_option_source", () => {
    const hiddenWhen = { field: "id", op: "eq", valueField: "$form.id" };
    const sources = [
      { kind: "static", options: [{ value: 1, label: "One" }], hiddenWhen },
      { kind: "resource", resource: "categories", labelField: "name", hiddenWhen },
      { kind: "operation", operationId: "listTags", labelField: "n", hiddenWhen },
      { kind: "record", path: "versions", labelField: "name", hiddenWhen },
    ];

    for (const options of sources)
      expect(parseGeneratedConfig(withField({ options }))).toEqual(withField({ options }));
  });

  it("should_accept_resource_and_operation_option_sources_when_parsing", () => {
    const resource = withField({
      options: {
        kind: "resource",
        resource: "categories",
        labelField: "name",
        dependsOn: { field: "id", filterField: "parent" },
      },
    });
    const operation = withField({
      options: { kind: "operation", operationId: "listTags", valueField: "id", labelField: "n" },
    });

    expect(() => resolveConfig(resource)).not.toThrow();
    expect(() => resolveConfig(operation)).not.toThrow();
  });

  it("should_accept_a_paged_searchable_operation_option_source", () => {
    const options = {
      kind: "operation",
      operationId: "listTags",
      valueField: "id",
      labelField: "n",
      paged: { perPage: 25, lastPage: "meta.last_page" },
      searchParam: "q",
    } as const;

    const config = resolveConfig(withField({ options }));

    expect(config.resources[0]?.fields.find((field) => field.options)?.options).toEqual(options);
  });

  it("should_accept_fixed_query_params_on_an_operation_option_source", () => {
    const options = {
      kind: "operation",
      operationId: "listTags",
      labelField: "n",
      query: { ready: 1, scope: "library", active: true },
    } as const;

    const config = resolveConfig(withField({ options }));

    expect(config.resources[0]?.fields.find((field) => field.options)?.options).toEqual(options);
  });

  it("should_accept_an_optional_option_source_dependency", () => {
    const options = {
      kind: "operation",
      operationId: "listTags",
      labelField: "n",
      dependsOn: [
        { field: "group", param: "group" },
        { field: "product", param: "product", optional: true },
      ],
    } as const;

    const config = resolveConfig(withField({ options }));

    expect(config.resources[0]?.fields.find((field) => field.options)?.options).toEqual(options);
  });

  it("should_reject_a_nested_value_in_an_option_source_query", () => {
    const options = {
      kind: "operation",
      operationId: "listTags",
      labelField: "n",
      query: { ready: { deep: 1 } },
    };

    expect(() => resolveConfig(withField({ options }))).toThrow();
  });

  it("should_accept_an_option_source_paged_by_previous_and_next_buttons", () => {
    const options = {
      kind: "operation",
      operationId: "listTags",
      valueField: "id",
      labelField: "n",
      paged: {
        perPage: 25,
        lastPage: "meta.last_page",
        mode: "pages",
        previous: "Previous tags",
        next: "Next tags",
      },
    } as const;

    const config = resolveConfig(withField({ options }));

    expect(config.resources[0]?.fields.find((field) => field.options)?.options).toEqual(options);
  });

  it("should_accept_an_operation_option_source_without_a_value_field", () => {
    const options = {
      kind: "operation",
      operationId: "listTags",
      path: "data[].regions",
      labelField: "Page {page}",
    } as const;

    const config = resolveConfig(withField({ options }));

    expect(config.resources[0]?.fields.find((field) => field.options)?.options).toEqual(options);
  });

  it("should_reject_a_paged_option_source_with_a_zero_page_size", () => {
    const options = {
      kind: "operation",
      operationId: "listTags",
      valueField: "id",
      labelField: "n",
      paged: { perPage: 0 },
    } as const;

    expect(() => resolveConfig(withField({ options }))).toThrow();
  });

  it("should_reject_rule_when_key_is_misspelled", () => {
    const input = withField({ visibleWhen: { fild: "id", op: "eq", value: 1 } });

    expect(() => resolveConfig(input)).toThrow(AdminError);
  });

  it("should_reject_nested_rule_when_key_is_misspelled", () => {
    const input = withField({ visibleWhen: { all: [{ fild: "id", op: "eq" }] } });

    expect(() => resolveConfig(input)).toThrow(AdminError);
  });

  it("should_reject_option_source_when_kind_unknown", () => {
    const input = withField({ options: { kind: "magic" } });

    expect(() => resolveConfig(input)).toThrow(AdminError);
  });
});

describe("relations in config schemas", () => {
  const relation = {
    name: "orders",
    label: "Orders",
    resource: "orders",
    foreignKey: "customer_id",
    kind: "hasMany",
    operationId: "customers.orders",
  } as const;

  it("should_keep_relations_when_generated_resource_has_them", () => {
    const input = makeGenerated();
    const withRelation = {
      ...input,
      resources: [{ ...input.resources[0]!, relations: [relation] }],
    };

    expect(parseGeneratedConfig(withRelation).resources[0]?.relations).toEqual([relation]);
  });

  it("should_reject_relation_when_kind_is_not_has_many", () => {
    const input = makeGenerated();
    const broken = {
      ...input,
      resources: [{ ...input.resources[0]!, relations: [{ ...relation, kind: "belongsTo" }] }],
    };

    expect(() => resolveConfig(broken)).toThrow(AdminError);
  });

  it("should_accept_relation_overrides_when_label_and_hidden_given", () => {
    const overrides = {
      resources: { customers: { relations: { orders: { label: "Purchases", hidden: false } } } },
    };

    expect(parseConfigOverrides(overrides)).toEqual(overrides);
  });

  it("should_reject_relation_override_when_key_unknown", () => {
    const overrides = { resources: { customers: { relations: { orders: { title: "x" } } } } };

    expect(() => resolveConfig(makeGenerated(), overrides)).toThrow(AdminError);
  });
});

describe("empty copy in config", () => {
  const COPY = {
    title: "No accounts yet",
    description: "Accounts appear once a buyer pays for a pack.",
    filtered: { title: "No matching accounts", description: "Try another user or plan." },
  };
  const VIEW = {
    id: "review",
    resource: "products",
    name: "Needs review",
    scope: "global",
    query: { filters: [], sort: [], page: { kind: "offset", page: 1, perPage: 25 } },
    attention: true,
    empty: { title: "All reviewed", description: "New requests land here." },
  } as const;

  it("should_keep_a_title_description_and_filtered_copy_when_a_resource_sets_them", () => {
    const parsed = parseConfigOverrides({ resources: { products: { empty: COPY } } });

    expect(parsed.resources?.["products"]).toEqual({ empty: COPY });
  });

  it("should_keep_text_and_a_filtered_line_when_a_resource_uses_the_short_form", () => {
    const short = { text: "No accounts yet", filtered: "No matching accounts" };

    const parsed = parseConfigOverrides({ resources: { products: { empty: short } } });

    expect(parsed.resources?.["products"]).toEqual({ empty: short });
  });

  it("should_keep_the_empty_copy_and_attention_of_a_saved_view", () => {
    const parsed = parseConfigOverrides({ resources: { products: { views: [VIEW] } } });

    expect(parsed.resources?.["products"]).toEqual({ views: [VIEW] });
  });

  it("should_reject_an_empty_copy_with_an_unknown_key", () => {
    expect(() =>
      parseConfigOverrides({ resources: { products: { empty: { hint: "Try again" } } } }),
    ).toThrow(/hint/);
  });
});

describe("field labels per surface", () => {
  it("should_keep_a_label_per_surface_and_enum_labels_for_forms_and_filters", () => {
    const surfaces = {
      list: { label: "Product" },
      record: { label: "Product name" },
      filter: { label: "Product", enumLabels: { live: "Live" } },
      form: { label: "Name", enumLabels: { live: "Published" } },
    };

    const parsed = parseConfigOverrides({
      resources: { products: { fields: { name: { surfaces } } } },
    });

    expect(parsed.resources?.["products"]).toEqual({ fields: { name: { surfaces } } });
  });

  it("should_keep_short_enum_labels_for_list_cells", () => {
    const surfaces = { list: { enumLabels: { en: "EN" } } };

    const parsed = parseConfigOverrides({
      resources: { videos: { fields: { language: { surfaces } } } },
    });

    expect(parsed.resources?.["videos"]).toEqual({ fields: { language: { surfaces } } });
  });

  it("should_reject_enum_labels_on_a_record_surface", () => {
    expect(() =>
      parseConfigOverrides({
        resources: { products: { fields: { name: { surfaces: { record: { enumLabels: {} } } } } } },
      }),
    ).toThrow(/enumLabels/);
  });
});

describe("resource noun", () => {
  it("should_keep_the_singular_and_plural_noun_of_a_resource", () => {
    const noun = { one: "account", other: "accounts" };

    const parsed = parseConfigOverrides({ resources: { billing: { noun } } });

    expect(parsed.resources?.["billing"]).toEqual({ noun });
  });
});

describe("picker copy", () => {
  it("should_keep_a_picker_label_template_suffix_rules_empty_copy_and_create_toggle", () => {
    const picker = {
      label: "{title} · {locale}",
      labelWhen: [{ when: { field: "is_default", op: "eq", value: true }, suffix: " (default)" }],
      empty: { title: "No ready sources yet", filtered: "No ready sources match your search." },
      create: false,
    };

    const parsed = parseConfigOverrides({
      resources: { books: { fields: { source_id: { picker } } } },
    });

    expect(parsed.resources?.["books"]).toEqual({ fields: { source_id: { picker } } });
  });
});

describe("citation markers", () => {
  it("should_keep_citation_markers_on_a_markdown_field", () => {
    const parsed = parseConfigOverrides({
      resources: { answers: { fields: { output: { format: "markdown", markers: "citations" } } } },
    });

    expect(parsed.resources?.["answers"]).toEqual({
      fields: { output: { format: "markdown", markers: "citations" } },
    });
  });

  it("should_reject_an_unknown_marker_style", () => {
    expect(() =>
      parseConfigOverrides({
        resources: { answers: { fields: { output: { markers: "footnotes" } } } },
      }),
    ).toThrow(/markers/);
  });
});

describe("progress fields", () => {
  it("should_keep_the_total_field_of_a_progress_value", () => {
    const parsed = parseConfigOverrides({
      resources: { books: { fields: { ready: { format: "progress", totalField: "chapters" } } } },
    });

    expect(parsed.resources?.["books"]).toEqual({
      fields: { ready: { format: "progress", totalField: "chapters" } },
    });
  });
});

describe("fixed fraction digits", () => {
  it("should_keep_the_fraction_digits_of_a_plain_number_field", () => {
    const parsed = parseConfigOverrides({
      resources: { products: { fields: { weight: { fractionDigits: 2 } } } },
    });

    expect(parsed.resources?.["products"]).toEqual({ fields: { weight: { fractionDigits: 2 } } });
  });

  it("should_reject_negative_fraction_digits", () => {
    expect(() =>
      parseConfigOverrides({
        resources: { products: { fields: { weight: { fractionDigits: -1 } } } },
      }),
    ).toThrow(/fractionDigits/);
  });
});

describe("duration style", () => {
  it("should_keep_a_precise_duration_style", () => {
    const parsed = parseConfigOverrides({
      resources: { runs: { fields: { took_ms: { durationStyle: "precise" } } } },
    });

    expect(parsed.resources?.["runs"]).toEqual({
      fields: { took_ms: { durationStyle: "precise" } },
    });
  });
});

describe("duration spacing", () => {
  it("should_keep_a_spaced_duration", () => {
    const parsed = parseConfigOverrides({
      resources: { runs: { fields: { took_ms: { durationSpaced: true } } } },
    });

    expect(parsed.resources?.["runs"]).toEqual({ fields: { took_ms: { durationSpaced: true } } });
  });
});

describe("input control", () => {
  it("should_keep_the_input_control_of_a_field", () => {
    const parsed = parseConfigOverrides({
      resources: { publishers: { fields: { usage: { control: "select" } } } },
      operations: { grant: { fields: { plan: { control: "radio" } } } },
    });

    expect(parsed.resources?.["publishers"]).toEqual({ fields: { usage: { control: "select" } } });
    expect(parsed.operations?.["grant"]).toEqual({ fields: { plan: { control: "radio" } } });
  });

  it("should_reject_an_unknown_input_control", () => {
    expect(() =>
      parseConfigOverrides({
        resources: { publishers: { fields: { usage: { control: "dial" } } } },
      }),
    ).toThrow();
  });
});

describe("date style", () => {
  it("should_keep_a_medium_date_style", () => {
    const parsed = parseConfigOverrides({
      resources: { sales: { fields: { sold_on: { dateStyle: "medium" } } } },
    });

    expect(parsed.resources?.["sales"]).toEqual({
      fields: { sold_on: { dateStyle: "medium" } },
    });
  });
});

describe("secondary layout", () => {
  it("should_keep_a_stacked_code_secondary", () => {
    const name = { secondary: "{slug}", secondaryLayout: "below", secondaryFormat: "code" };

    const parsed = parseConfigOverrides({ resources: { products: { fields: { name } } } });

    expect(parsed.resources?.["products"]).toEqual({ fields: { name } });
  });

  it("should_keep_a_secondary_placed_before_the_value", () => {
    const outcome = { secondary: "{status}", secondaryLayout: "before", secondaryFormat: "code" };

    const parsed = parseConfigOverrides({ resources: { requests: { fields: { outcome } } } });

    expect(parsed.resources?.["requests"]).toEqual({ fields: { outcome } });
  });

  it("should_keep_several_secondary_lines", () => {
    const spent = { secondary: ["{window}", "{rate}/h now"], secondaryLayout: "below" };

    const parsed = parseConfigOverrides({ resources: { services: { fields: { spent } } } });

    expect(parsed.resources?.["services"]).toEqual({ fields: { spent } });
  });

  it("should_reject_an_empty_list_of_secondary_lines", () => {
    expect(() =>
      parseConfigOverrides({ resources: { services: { fields: { spent: { secondary: [] } } } } }),
    ).toThrow(AdminError);
  });
});

describe("display replacements", () => {
  it("should_keep_text_replacements_and_an_inverted_flag", () => {
    const fields = { process: { replace: { shopsync: "AutoSync" } }, is_hidden: { invert: true } };

    const parsed = parseConfigOverrides({ resources: { scan_logs: { fields } } });

    expect(parsed.resources?.["scan_logs"]).toEqual({ fields });
  });

  it("should_reject_a_replacement_that_is_not_text", () => {
    const fields = { process: { replace: { shopsync: 1 } } };

    expect(() => parseConfigOverrides({ resources: { scan_logs: { fields } } })).toThrow();
  });
});

describe("value prefix", () => {
  it("should_keep_a_prefix_for_an_identifier", () => {
    const id = { format: "identifier", prefix: "#" };

    const parsed = parseConfigOverrides({ resources: { users: { fields: { id } } } });

    expect(parsed.resources?.["users"]).toEqual({ fields: { id } });
  });
});

describe("refresh cadence", () => {
  const FAST_SECONDS = 2;
  const IDLE_SECONDS = 60;
  const running = { field: "status", op: "eq" as const, value: "running" };

  it("should_accept_a_fast_cadence_with_an_idle_one", () => {
    const refresh = { every: FAST_SECONDS, while: running, otherwise: IDLE_SECONDS };

    expect(parseConfigOverrides({ resources: { runs: { refresh } } }).resources?.["runs"]).toEqual({
      refresh,
    });
  });

  it("should_reject_a_cadence_under_one_second", () => {
    expect(() => parseConfigOverrides({ resources: { runs: { refresh: { every: 0 } } } })).toThrow(
      AdminError,
    );
  });
});
