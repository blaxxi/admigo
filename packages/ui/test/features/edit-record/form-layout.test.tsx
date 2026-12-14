import { AdminError } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { RecordForm } from "../../../src/features/edit-record";
import type { FormSettings } from "../../../src/shared/config";
import { createTestAdmin } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

type Submit = (values: Record<string, unknown>) => Promise<unknown>;
type Row = Record<string, unknown>;

const URL_VALUE = "https://example.com/rules.pdf";
const SERVER_MESSAGE = "This domain is not verified.";
const SECTIONS = [
  { title: "Document", fields: ["title", "language"] },
  { title: "File", fields: ["file", "url", "registry"] },
];
const INPUT_METHOD = {
  label: "Input method",
  options: [
    { label: "PDF upload", fields: ["file"] },
    { label: "Publisher URL", fields: ["url"] },
  ],
};

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: true, readOnly: false, required: false, ...extra };
}

function sourcesAdmin(extra: readonly FieldDef[] = []) {
  return createTestAdmin([], {
    resources: {
      publishers: {
        label: "Publishers",
        path: "/publishers",
        idField: "id",
        operations: { list: true, get: true, create: false, update: false, delete: false },
        fields: [field("id", "integer", { readOnly: true }), field("name", "string")],
      },
      sources: {
        label: "Sources",
        path: "/sources",
        idField: "id",
        operations: { list: true, get: true, create: true, update: true, delete: false },
        fields: [
          field("id", "integer", { readOnly: true }),
          field("title", "string", { label: "Title", required: true, nullable: false }),
          field("language", "string", { label: "Language" }),
          field("file", "file", { label: "PDF file", writeOnly: true }),
          field("url", "url", { label: "PDF URL" }),
          field("registry", "string", {
            label: "Registry",
            placeholder: "Optional registry",
            placeholderWhen: [
              {
                when: { field: "$choice.Input method", op: "eq", value: "Publisher URL" },
                text: "Select publisher registry",
              },
              {
                when: { field: "title", op: "eq", value: "Errata" },
                text: "Registry of the errata",
              },
            ],
          }),
          ...extra,
        ],
      },
    },
  });
}

async function sourceForm(
  onSubmit: Submit,
  form: FormSettings,
  record?: Row,
  extra: readonly FieldDef[] = [],
) {
  const admin = sourcesAdmin(extra);
  return renderWithProviders(
    <RecordForm
      form={admin.resource("sources").form("create")}
      {...(record === undefined ? {} : { record })}
      fieldLabel={(shown) => shown.label}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Add source"
      resource="sources"
      onSubmit={onSubmit}
    />,
    { admin, settings: { forms: { sources: form } } },
  );
}

function submitted(onSubmit: ReturnType<typeof vi.fn<Submit>>): Row {
  return onSubmit.mock.calls[0]?.[0] ?? {};
}

describe("form steps", () => {
  it("should_show_numbered_steps_and_keep_the_others_mounted", async () => {
    const screen = await sourceForm(async () => undefined, { layout: "steps", sections: SECTIONS });

    await expect
      .element(screen.getByRole("tab", { name: "1. Document" }))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(screen.getByRole("tab", { name: "2. File" })).toBeVisible();
    const kept = document.querySelector<HTMLElement>('[data-field="url"]');
    expect(kept).not.toBeNull();
    expect(kept?.checkVisibility()).toBe(false);
  });

  it("should_open_the_step_with_the_first_client_error", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await sourceForm(onSubmit, { layout: "steps", sections: SECTIONS });

    await screen.getByRole("tab", { name: "2. File" }).click();
    await screen.getByRole("button", { name: /Add source/ }).click();

    await expect
      .element(screen.getByRole("tab", { name: "1. Document" }))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .element(screen.getByRole("textbox", { name: "Title" }))
      .toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("should_open_the_step_with_the_first_server_error", async () => {
    const onSubmit = vi.fn<Submit>(async () => {
      throw new AdminError("validation", "Invalid", { fieldErrors: { url: [SERVER_MESSAGE] } });
    });
    const screen = await sourceForm(onSubmit, { layout: "steps", sections: SECTIONS });

    await screen.getByRole("textbox", { name: "Title" }).fill("Handbook");
    await screen.getByRole("tab", { name: "2. File" }).click();
    await screen.getByRole("textbox", { name: "PDF URL" }).fill(URL_VALUE);
    await screen.getByRole("tab", { name: "1. Document" }).click();
    await screen.getByRole("button", { name: /Add source/ }).click();

    await expect
      .element(screen.getByRole("tab", { name: "2. File" }))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(screen.getByText(SERVER_MESSAGE)).toBeVisible();
  });
});

describe("one-of branches", () => {
  it("should_show_only_the_chosen_branch", async () => {
    const screen = await sourceForm(async () => undefined, { oneOf: [INPUT_METHOD] });

    await expect.element(screen.getByRole("group", { name: "Input method" })).toBeVisible();
    await expect.element(screen.getByLabelText("PDF file")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "PDF URL" }).query()).toBeNull();

    await screen.getByRole("button", { name: "Publisher URL" }).click();

    await expect.element(screen.getByRole("textbox", { name: "PDF URL" })).toBeVisible();
    expect(screen.getByLabelText("PDF file").query()).toBeNull();
  });

  it("should_pick_the_branch_in_a_select_when_its_control_says_so", async () => {
    const screen = await sourceForm(async () => undefined, {
      oneOf: [{ ...INPUT_METHOD, control: "select" }],
    });

    await screen.getByRole("combobox", { name: "Input method" }).click();
    await screen.getByRole("option", { name: "Publisher URL" }).click();

    await expect.element(screen.getByRole("textbox", { name: "PDF URL" })).toBeVisible();
  });

  it("should_start_on_the_branch_that_holds_a_value", async () => {
    const screen = await sourceForm(
      async () => undefined,
      { oneOf: [INPUT_METHOD] },
      { title: "Handbook", url: URL_VALUE },
    );

    await expect.element(screen.getByRole("textbox", { name: "PDF URL" })).toHaveValue(URL_VALUE);
  });

  it("should_require_the_chosen_branch_and_send_only_it", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await sourceForm(onSubmit, { oneOf: [INPUT_METHOD] });

    await screen.getByRole("textbox", { name: "Title" }).fill("Handbook");
    await screen.getByRole("button", { name: "Publisher URL" }).click();
    await screen.getByRole("button", { name: /Add source/ }).click();

    await expect
      .element(screen.getByRole("textbox", { name: "PDF URL" }))
      .toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();

    await screen.getByRole("textbox", { name: "PDF URL" }).fill(URL_VALUE);
    await screen.getByRole("button", { name: /Add source/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submitted(onSubmit)).toMatchObject({ title: "Handbook", url: URL_VALUE });
    expect(Object.hasOwn(submitted(onSubmit), "file")).toBe(false);
    expect(Object.keys(submitted(onSubmit))).not.toContain("Input method");
  });
});

describe("placeholders that follow the form", () => {
  it("should_word_the_placeholder_by_the_chosen_branch", async () => {
    const screen = await sourceForm(async () => undefined, { oneOf: [INPUT_METHOD] });

    const registry = screen.getByRole("textbox", { name: "Registry" });
    await expect.element(registry).toHaveAttribute("placeholder", "Optional registry");
    await screen.getByRole("button", { name: "Publisher URL" }).click();

    await expect.element(registry).toHaveAttribute("placeholder", "Select publisher registry");
  });

  it("should_word_the_placeholder_by_another_field", async () => {
    const screen = await sourceForm(async () => undefined, {});

    await screen.getByRole("textbox", { name: "Title" }).fill("Errata");

    await expect
      .element(screen.getByRole("textbox", { name: "Registry" }))
      .toHaveAttribute("placeholder", "Registry of the errata");
  });
});

const PUBLISHER = field("publisher_id", "relation", {
  label: "Publisher",
  relation: { resource: "publishers", kind: "belongsTo" },
  placeholder: "Optional publisher",
  placeholderWhen: [
    {
      when: { field: "$choice.Input method", op: "eq", value: "Publisher URL" },
      text: "Select a publisher",
    },
  ],
  requiredWhen: { field: "$choice.Input method", op: "eq", value: "Publisher URL" },
});

const REQUIRED = ["edition", "pages", "printing", "isbn", "notes", "year"].map((name) =>
  field(name, "string", { label: name, required: true, nullable: false }),
);

describe("record pickers that follow the form", () => {
  it("should_word_a_record_picker_by_its_placeholder_rules", async () => {
    const screen = await sourceForm(async () => undefined, { oneOf: [INPUT_METHOD] }, undefined, [
      PUBLISHER,
    ]);

    const picker = document.querySelector<HTMLElement>(
      '[data-field="publisher_id"] [data-slot="record-picker"]',
    );
    expect(picker?.textContent).toContain("Optional publisher");
    await screen.getByRole("button", { name: "Publisher URL" }).click();

    await expect.poll(() => picker?.textContent).toContain("Select a publisher");
  });

  it("should_require_a_field_by_the_chosen_branch", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await sourceForm(onSubmit, { oneOf: [INPUT_METHOD] }, undefined, [
      PUBLISHER,
      ...REQUIRED,
    ]);
    const row = () => document.querySelector<HTMLElement>('[data-field="publisher_id"]');
    expect(row()?.textContent).toContain("Optional");

    await screen.getByRole("textbox", { name: "Title" }).fill("Handbook");
    await screen.getByRole("button", { name: "Publisher URL" }).click();
    await expect.poll(() => row()?.textContent).not.toContain("Optional");
    await screen.getByRole("textbox", { name: "PDF URL" }).fill(URL_VALUE);
    await screen.getByRole("button", { name: /Add source/ }).click();

    await expect.poll(() => row()?.querySelector('[aria-invalid="true"]') !== null).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

const REQUIRED_EXTRA = [
  field("edition", "string", { label: "Edition", required: true, nullable: false }),
  field("printing", "string", { label: "Printing", required: true, nullable: false }),
  field("seats", "integer", { label: "Seats", emptyText: "Any" }),
];

describe("optional marks", () => {
  it("should_mark_optional_fields_when_most_fields_are_required", async () => {
    const screen = await sourceForm(async () => undefined, { sections: SECTIONS }, undefined, [
      ...REQUIRED_EXTRA,
      field("year", "string", { label: "Year", required: true, nullable: false }),
      field("isbn", "string", { label: "ISBN", required: true, nullable: false }),
      field("pages", "string", { label: "Pages", required: true, nullable: false }),
    ]);

    await expect.element(screen.getByText("Optional").first()).toBeVisible();
  });

  it("should_drop_optional_marks_when_the_form_turns_them_off", async () => {
    const screen = await sourceForm(
      async () => undefined,
      { sections: SECTIONS, optionalMark: false },
      undefined,
      [
        ...REQUIRED_EXTRA,
        field("year", "string", { label: "Year", required: true, nullable: false }),
        field("isbn", "string", { label: "ISBN", required: true, nullable: false }),
        field("pages", "string", { label: "Pages", required: true, nullable: false }),
      ],
    );

    await expect.element(screen.getByRole("textbox", { name: "Title" })).toBeVisible();
    expect(screen.getByText("Optional").query()).toBeNull();
  });

  it("should_leave_the_input_without_a_placeholder_when_placeholder_is_false", async () => {
    const screen = await sourceForm(async () => undefined, {}, undefined, [
      field("seats", "integer", { label: "Seats", emptyText: "Any", placeholder: false }),
    ]);

    await expect
      .element(screen.getByRole("textbox", { name: "Seats" }))
      .not.toHaveAttribute("placeholder");
  });
});
