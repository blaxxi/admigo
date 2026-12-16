import { describe, expect, it } from "vitest";
import { resolveConfig } from "../../src/index.js";
import type { FieldDef } from "../../src/model/index.js";
import { makeField, makeGenerated, makeResource } from "../factories.js";

function resolvedTypes(fields: readonly FieldDef[]): Record<string, string> {
  const generated = makeGenerated({ resources: [makeResource({ fields: [...fields] })] });
  const [resource] = resolveConfig(generated).resources;
  return Object.fromEntries((resource?.fields ?? []).map((field) => [field.name, field.type]));
}

describe("generated field semantics", () => {
  it("should_type_image_fields_when_names_say_image_and_values_are_addresses", () => {
    const types = resolvedTypes([
      makeField({ name: "thumbnail_url" }),
      makeField({ name: "image_url" }),
      makeField({ name: "coverImage", type: "url", format: "uri" }),
      makeField({ name: "avatar", type: "text", format: "text" }),
      makeField({ name: "photo", format: "byte" }),
      makeField({ name: "logo_src" }),
      makeField({ name: "pictures" }),
      makeField({ name: "thumb" }),
    ]);

    expect(Object.values(types)).toEqual(Array.from({ length: 8 }, () => "image"));
  });

  it("should_type_the_address_of_an_image_item_as_an_image_when_the_list_names_images", () => {
    const item = (name: string) =>
      makeField({
        name,
        type: "list",
        items: makeField({
          name: "item",
          type: "object",
          fields: [
            makeField({ name: "id", type: "integer" }),
            makeField({ name: "url" }),
            makeField({ name: "width", type: "integer" }),
          ],
        }),
      });
    const generated = makeGenerated({
      resources: [makeResource({ fields: [item("images"), item("attachments")] })],
    });

    const [resource] = resolveConfig(generated).resources;
    const urlOf = (name: string) =>
      resource?.fields
        .find((field) => field.name === name)
        ?.items?.fields?.find((part) => part.name === "url")?.type;

    expect(urlOf("images")).toBe("image");
    expect(urlOf("attachments")).toBe("string");
  });

  it("should_type_addresses_named_for_banners_posters_and_screenshots_as_images", () => {
    const types = resolvedTypes([
      makeField({ name: "banner_url" }),
      makeField({ name: "poster_url" }),
      makeField({ name: "screenshot_url" }),
      makeField({ name: "artworkUrl" }),
      makeField({ name: "backdrop_path", format: "uri" }),
      makeField({ name: "favicon_url" }),
      makeField({ name: "banner" }),
    ]);

    expect(types).toEqual({
      banner_url: "image",
      poster_url: "image",
      screenshot_url: "image",
      artworkUrl: "image",
      backdrop_path: "image",
      favicon_url: "image",
      banner: "string",
    });
  });

  it("should_type_the_address_inside_an_object_named_for_an_image_as_an_image", () => {
    const parts = () => [
      makeField({ name: "url" }),
      makeField({ name: "width", type: "integer" }),
      makeField({ name: "height", type: "integer" }),
    ];
    const generated = makeGenerated({
      resources: [
        makeResource({
          fields: [
            makeField({ name: "image", type: "object", fields: parts() }),
            makeField({ name: "source", type: "object", fields: parts() }),
          ],
        }),
      ],
    });

    const [resource] = resolveConfig(generated).resources;
    const urlOf = (name: string) =>
      resource?.fields
        .find((field) => field.name === name)
        ?.fields?.find((part) => part.name === "url")?.type;

    expect(urlOf("image")).toBe("image");
    expect(urlOf("source")).toBe("string");
  });

  it("should_keep_text_when_image_words_do_not_name_an_address", () => {
    const types = resolvedTypes([
      makeField({ name: "icon" }),
      makeField({ name: "image_alt" }),
      makeField({ name: "cover_letter", type: "text" }),
      makeField({ name: "logo_count", type: "integer" }),
      makeField({ name: "photographer" }),
    ]);

    expect(types).toEqual({
      icon: "string",
      image_alt: "string",
      cover_letter: "text",
      logo_count: "integer",
      photographer: "string",
    });
  });

  it("should_type_dates_when_unformatted_strings_have_date_names", () => {
    const types = resolvedTypes([
      makeField({ name: "created_at" }),
      makeField({ name: "scheduled_for" }),
      makeField({ name: "scheduledAt" }),
      makeField({ name: "starts_at" }),
      makeField({ name: "ends" }),
      makeField({ name: "last_sold_on" }),
      makeField({ name: "due_date" }),
    ]);

    expect(types).toEqual({
      created_at: "datetime",
      scheduled_for: "datetime",
      scheduledAt: "datetime",
      starts_at: "datetime",
      ends: "datetime",
      last_sold_on: "date",
      due_date: "date",
    });
  });

  it("should_keep_declared_types_when_format_or_type_says_otherwise", () => {
    const types = resolvedTypes([
      makeField({ name: "created_at", format: "email", type: "email" }),
      makeField({ name: "updated_at", type: "integer" }),
      makeField({ name: "starts", format: "time" }),
      makeField({ name: "flat", type: "string", format: "date" }),
      makeField({ name: "status" }),
    ]);

    expect(types).toEqual({
      created_at: "email",
      updated_at: "integer",
      starts: "string",
      flat: "string",
      status: "string",
    });
  });

  it("should_refine_nested_fields_when_objects_and_lists_carry_them", () => {
    const generated = makeGenerated({
      resources: [
        makeResource({
          fields: [
            makeField({
              name: "product",
              type: "object",
              fields: [makeField({ name: "thumbnail_url" })],
            }),
            makeField({ name: "visits", type: "list", items: makeField({ name: "visited_at" }) }),
          ],
        }),
      ],
    });

    const [resource] = resolveConfig(generated).resources;

    expect(resource?.fields[0]?.fields?.[0]?.type).toBe("image");
    expect(resource?.fields[1]?.items?.type).toBe("datetime");
  });

  it("should_keep_override_types_when_overrides_declare_one", () => {
    const generated = makeGenerated({
      resources: [makeResource({ fields: [makeField({ name: "image_url" })] })],
    });

    const [resource] = resolveConfig(generated, {
      resources: { products: { fields: { image_url: { type: "url" } } } },
    }).resources;

    expect(resource?.fields[0]?.type).toBe("url");
  });
});

function resolvedFields(fields: readonly FieldDef[]): Record<string, FieldDef> {
  const generated = makeGenerated({ resources: [makeResource({ fields: [...fields] })] });
  const [resource] = resolveConfig(generated).resources;
  return Object.fromEntries((resource?.fields ?? []).map((field) => [field.name, field]));
}

function labelled(name: string, type: FieldDef["type"], label: string): FieldDef {
  return makeField({ name, type, label });
}

describe("field semantics from unit words", () => {
  it("should_type_email_when_an_unformatted_string_is_named_email", () => {
    const types = resolvedTypes([
      makeField({ name: "email" }),
      makeField({ name: "ownerEmail" }),
      makeField({ name: "user_email" }),
      makeField({ name: "email_verified", type: "boolean" }),
      makeField({ name: "emails", type: "list" }),
      makeField({ name: "email_template" }),
    ]);

    expect(types).toEqual({
      email: "email",
      ownerEmail: "email",
      user_email: "email",
      email_verified: "boolean",
      emails: "list",
      email_template: "string",
    });
  });

  it("should_read_a_currency_word_as_money_when_the_field_is_numeric", () => {
    const fields = resolvedFields([
      labelled("costUsd", "number", "Cost usd"),
      labelled("price_eur", "integer", "Price eur"),
      labelled("usd", "string", "USD"),
    ]);

    expect(fields["costUsd"]).toMatchObject({
      type: "money",
      label: "Cost",
      money: { scale: "decimal", currency: "USD" },
    });
    expect(fields["price_eur"]).toMatchObject({ type: "money", label: "Price" });
    expect(fields["usd"]).toMatchObject({ type: "string", label: "USD" });
  });

  it("should_read_a_decimal_named_for_an_amount_as_money_in_the_admin_currency", () => {
    const fields = resolvedFields([
      labelled("price", "number", "Price"),
      labelled("unit_price", "number", "Unit price"),
      labelled("total", "number", "Total"),
      labelled("refunded", "number", "Refunded"),
      labelled("revenue", "number", "Revenue"),
      labelled("units_sold", "integer", "Units sold"),
      labelled("score", "number", "Score"),
    ]);

    expect(fields["price"]).toMatchObject({
      type: "money",
      label: "Price",
      money: { scale: "decimal" },
    });
    expect(fields["unit_price"]).toMatchObject({ type: "money", label: "Unit price" });
    expect(fields["refunded"]).toMatchObject({ type: "money" });
    expect(fields["revenue"]).toMatchObject({ type: "money" });
    expect(fields["price"]?.money?.currency).toBeUndefined();
    expect(fields["units_sold"]).toMatchObject({ type: "integer" });
    expect(fields["score"]).toMatchObject({ type: "number" });
  });

  it("should_keep_an_integer_total_a_count", () => {
    const fields = resolvedFields([labelled("total", "integer", "Total")]);

    expect(fields["total"]).toMatchObject({ type: "integer" });
  });

  it("should_read_time_words_as_durations_when_the_field_is_numeric", () => {
    const fields = resolvedFields([
      labelled("medianMs", "integer", "Median ms"),
      labelled("timeout_seconds", "number", "Timeout seconds"),
      labelled("expiresAtMs", "integer", "Expires at ms"),
    ]);

    expect(fields["medianMs"]).toMatchObject({ format: "duration", unit: "ms", label: "Median" });
    expect(fields["timeout_seconds"]).toMatchObject({
      format: "duration",
      unit: "s",
      label: "Timeout",
    });
    expect(fields["expiresAtMs"]?.format).toBeUndefined();
  });

  it("should_read_percent_and_byte_words_when_the_field_is_numeric", () => {
    const fields = resolvedFields([
      labelled("discount_pct", "number", "Discount pct"),
      labelled("sizeBytes", "integer", "Size bytes"),
      labelled("bytes", "integer", "Bytes"),
    ]);

    expect(fields["discount_pct"]).toMatchObject({ unit: "%", label: "Discount" });
    expect(fields["sizeBytes"]).toMatchObject({ format: "bytes", label: "Size" });
    expect(fields["bytes"]).toMatchObject({ format: "bytes", label: "Bytes" });
  });

  it("should_read_a_share_as_percent_when_its_bounds_say_the_scale", () => {
    const fields = resolvedFields([
      makeField({ name: "share", type: "number", label: "Share", constraints: { maximum: 100 } }),
      makeField({
        name: "doneShare",
        type: "number",
        label: "Done share",
        constraints: { maximum: 1 },
      }),
      makeField({ name: "proportion", type: "integer", label: "Proportion" }),
      makeField({ name: "fraction", type: "number", label: "Fraction" }),
    ]);

    expect(fields["share"]).toMatchObject({ unit: "%", label: "Share" });
    expect(fields["doneShare"]).toMatchObject({ format: "percent", label: "Done share" });
    expect(fields["proportion"]).toMatchObject({ unit: "%", label: "Proportion" });
    expect(fields["fraction"]?.unit).toBeUndefined();
    expect(fields["fraction"]?.format).toBeUndefined();
  });

  it("should_humanize_again_when_a_generated_label_only_respaces_the_name", () => {
    const fields = resolvedFields([
      labelled("searches24h", "integer", "Searches24h"),
      labelled("fcdo_level", "string", "Fcdo level"),
      labelled("medianMs", "integer", "Typical latency"),
    ]);

    expect(fields["searches24h"]?.label).toBe("Searches (24 h)");
    expect(fields["fcdo_level"]?.label).toBe("FCDO level");
    expect(fields["medianMs"]?.label).toBe("Typical latency");
  });

  it("should_keep_override_labels_when_overrides_name_the_unit", () => {
    const generated = makeGenerated({
      resources: [makeResource({ fields: [labelled("costUsd", "number", "Cost usd")] })],
    });

    const [resource] = resolveConfig(generated, {
      resources: { products: { fields: { costUsd: { label: "Spend (USD)" } } } },
    }).resources;

    expect(resource?.fields[0]).toMatchObject({ label: "Spend (USD)", type: "money" });
  });
});
