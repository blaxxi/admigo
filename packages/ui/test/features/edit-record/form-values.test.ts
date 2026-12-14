import type { FieldDef, ResourceDef } from "@admigo/core";
import { describe, expect, it } from "vitest";
import {
  prefillValues,
  editableFields,
  formValues,
  submittedValues,
  editValues,
  updatePayload,
} from "../../../src/features/edit-record/model/form-values";

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: true, ...extra };
}

const ID_FIELD = "id";

function names(fields: readonly FieldDef[]): readonly string[] {
  return fields.map(({ name }) => name);
}

describe("editable fields", () => {
  it("should_leave_out_the_primary_key_when_the_id_field_is_given", () => {
    const fields = [field("id", "integer"), field("name", "string")];

    expect(names(editableFields(fields, ID_FIELD))).toEqual(["name"]);
  });

  it("should_leave_out_a_custom_primary_key", () => {
    const fields = [field("uuid", "string", { format: "uuid" }), field("name", "string")];

    expect(names(editableFields(fields, "uuid"))).toEqual(["name"]);
  });

  it("should_leave_out_server_managed_timestamps_in_any_naming_style", () => {
    const fields = [
      field("placed_at", "datetime"),
      field("created_at", "datetime"),
      field("updatedAt", "datetime"),
      field("deleted_at", "datetime", { nullable: true }),
      field("modified_on", "date"),
      field("date_created", "datetime"),
      field("last_modified", "datetime"),
    ];

    expect(names(editableFields(fields, ID_FIELD))).toEqual(["placed_at"]);
  });

  it("should_keep_a_text_field_named_like_a_timestamp", () => {
    const fields = [field("created_by", "string"), field("updated", "boolean")];

    expect(names(editableFields(fields, ID_FIELD))).toEqual(["created_by", "updated"]);
  });

  it("should_leave_out_fields_the_spec_marks_read_only", () => {
    const fields = [field("total", "money", { readOnly: true }), field("note", "text")];

    expect(names(editableFields(fields))).toEqual(["note"]);
  });
});

describe("update payloads", () => {
  const guides = (partial: boolean): ResourceDef => ({
    name: "guides",
    label: "Guides",
    path: "/guides",
    idField: "id",
    fields: [
      {
        name: "id",
        type: "integer",
        label: "Id",
        nullable: false,
        readOnly: true,
        required: false,
      },
      {
        name: "title",
        type: "string",
        label: "Title",
        nullable: false,
        readOnly: false,
        required: false,
      },
      {
        name: "version",
        type: "integer",
        label: "Version",
        nullable: false,
        readOnly: true,
        required: false,
      },
      {
        name: "expected_version",
        type: "integer",
        label: "Expected version",
        nullable: false,
        readOnly: false,
        required: true,
        writeOnly: true,
        absentFrom: ["list", "record", "create"],
      },
    ],
    ...(partial && { writes: { update: { operation: "guides.update", partial: true } } }),
    operations: { list: true, get: true, create: false, update: true, delete: false },
  });
  const record = { id: 1, title: "Intro", version: 4 };

  it("should_prefill_expected_fields_from_the_record", () => {
    expect(editValues(guides(true), record)).toMatchObject({ expected_version: 4 });
  });

  it("should_send_only_changed_and_body_only_fields_for_partial_updates", () => {
    const values = { title: "Intro", expected_version: 4 };
    expect(updatePayload(guides(true), record, values)).toEqual({ expected_version: 4 });
    expect(updatePayload(guides(true), record, { ...values, title: "Start" })).toEqual({
      title: "Start",
      expected_version: 4,
    });
  });

  it("should_send_every_value_for_full_updates", () => {
    const values = { title: "Intro", expected_version: 4 };
    expect(updatePayload(guides(false), record, values)).toEqual(values);
  });
});

describe("uploads", () => {
  it("should_offer_a_write_only_file_field_but_not_an_image_url", () => {
    const fields = [field("file", "file", { writeOnly: true }), field("cover_url", "image")];
    expect(names(editableFields(fields, ID_FIELD))).toEqual(["file"]);
  });
});

describe("prefill values", () => {
  const fields = [
    field("title", "string"),
    field("year", "integer"),
    field("product_id", "relation"),
    field("locale", "enum", { enumValues: ["en", "de"] }),
    field("official", "boolean"),
  ];

  it("should_read_allowed_query_values_as_their_field_types", () => {
    const search = { title: "2024", year: "1999", product_id: "7", locale: "de", official: "true" };

    const values = prefillValues(fields, search, [
      "title",
      "year",
      "product_id",
      "locale",
      "official",
    ]);

    expect(values).toEqual({
      title: "2024",
      year: 1999,
      product_id: 7,
      locale: "de",
      official: true,
    });
  });

  it("should_drop_unlisted_unknown_and_malformed_values", () => {
    const search = { title: "Rules", year: "soon", locale: "fr", official: "maybe", extra: "x" };

    expect(prefillValues(fields, search, ["year", "locale", "official", "extra"])).toEqual({});
  });
});

describe("start values", () => {
  const MAX_PAGE = 50;
  const maxPage = (extra: Partial<FieldDef> = {}) =>
    field("max_page", "integer", { nullable: true, required: false, default: MAX_PAGE, ...extra });

  it("should_start_a_new_record_from_the_field_default", () => {
    expect(formValues([maxPage()], { max_page: MAX_PAGE }, undefined)).toEqual({
      max_page: MAX_PAGE,
    });
  });

  it("should_keep_a_stored_null_over_the_default_when_editing", () => {
    expect(formValues([maxPage()], { max_page: MAX_PAGE }, { max_page: null })).toEqual({
      max_page: null,
    });
  });

  it("should_fill_a_stored_null_from_the_default_when_the_default_covers_updates", () => {
    const covered = maxPage({ defaultIn: ["create", "update"] });

    expect(formValues([covered], { max_page: MAX_PAGE }, { max_page: null })).toEqual({
      max_page: MAX_PAGE,
    });
  });

  it("should_leave_a_new_record_blank_when_the_default_covers_only_updates", () => {
    const later = maxPage({ defaultIn: ["update"] });

    expect(formValues([later], { max_page: MAX_PAGE }, undefined)).toEqual({ max_page: null });
  });
});

describe("submitted values", () => {
  const optional = { required: false };

  it("should_omit_a_blank_optional_field_when_it_does_not_accept_null", () => {
    const fields = [field("country", "string", optional), field("vat", "string", optional)];

    expect(submittedValues(fields, { country: "", vat: null })).toEqual({});
  });

  it("should_send_null_for_a_blank_field_that_accepts_null", () => {
    const fields = [field("country", "string", { ...optional, nullable: true })];

    expect(submittedValues(fields, { country: "" })).toEqual({ country: null });
    expect(submittedValues(fields, { country: null })).toEqual({ country: null });
  });

  it("should_send_an_empty_string_for_a_blank_required_string", () => {
    const fields = [field("company", "string")];

    expect(submittedValues(fields, { company: "" })).toEqual({ company: "" });
  });

  it("should_send_a_filled_optional_field_as_is", () => {
    const fields = [field("country", "string", optional)];

    expect(submittedValues(fields, { country: "DE" })).toEqual({ country: "DE" });
  });
});
