import { AdminError } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { RecordForm } from "../../../src/features/edit-record";
import { axeViolations } from "../../axe";
import { createTestAdmin } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

type Submit = (values: Record<string, unknown>) => Promise<unknown>;
type Row = Record<string, unknown>;

const MAX_STEPS = 3;
const SERVER_MESSAGE = "Say what the buyers do.";
const TEACH_TEMPLATE = {
  steps: [{ title: "Goal", say: "", citation_ids: [] }],
  duration_minutes: 10,
};
const SUMMARY_TEMPLATE = { steps: [], duration_minutes: null };

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: false, ...extra };
}

const STEP = field("step", "object", {
  label: "Step",
  fields: [
    field("title", "string", { label: "Title", required: true }),
    field("say", "string", { label: "Say", format: "multiline" }),
    field("citation_ids", "list", {
      label: "Citations",
      items: field("citation_id", "string", { label: "Citation" }),
    }),
  ],
});

const CONTENT = field("content", "object", {
  label: "Content",
  required: true,
  fields: [
    field("steps", "list", {
      label: "Steps",
      required: true,
      constraints: { minItems: 1, maxItems: MAX_STEPS },
      items: STEP,
    }),
    field("duration_minutes", "integer", { label: "Duration", nullable: true }),
  ],
});

function guidesAdmin(initial?: FieldDef["initial"]) {
  return createTestAdmin([], {
    resources: {
      guides: {
        label: "Guides",
        path: "/guides",
        idField: "id",
        operations: { list: true, get: true, create: true, update: true, delete: false },
        fields: [
          field("id", "integer", { readOnly: true }),
          field("kind", "enum", { enumValues: ["teach", "summary"], required: true }),
          { ...CONTENT, ...(initial === undefined ? {} : { initial }) },
          field("draft", "object", { readOnly: true, fields: [field("content", "object")] }),
        ],
      },
    },
  });
}

function step(title: string, say = ""): Row {
  return { title, say, citation_ids: ["c1"] };
}

async function guideForm(
  onSubmit: Submit,
  record: Row,
  initial?: FieldDef["initial"],
): Promise<Awaited<ReturnType<typeof renderWithProviders>>> {
  const admin = guidesAdmin(initial);
  return renderWithProviders(
    <RecordForm
      form={admin.resource("guides").form("update")}
      record={record}
      recordId={1}
      idField="id"
      fieldLabel={(shown) => shown.label}
      enumLabel={(_field, value) => String(value)}
      submitLabel="Save changes"
      resource="guides"
      onSubmit={onSubmit}
    />,
    { admin },
  );
}

function items(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      '[data-repeater="content.steps"] [data-slot="repeater-item"]',
    ),
  ];
}

function submitted(onSubmit: ReturnType<typeof vi.fn<Submit>>): Row {
  return onSubmit.mock.calls[0]?.[0] ?? {};
}

describe("nested content editor", () => {
  it("should_edit_parts_of_an_object_and_its_list_items", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await guideForm(onSubmit, {
      id: 1,
      kind: "teach",
      content: { steps: [step("Setup", "Deal five cards")], duration_minutes: 10 },
    });

    await screen.getByRole("textbox", { name: "Title" }).fill("Set up");
    await screen.getByRole("textbox", { name: "Duration" }).fill("15");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submitted(onSubmit)["content"]).toEqual({
      steps: [{ title: "Set up", say: "Deal five cards", citation_ids: ["c1"] }],
      duration_minutes: 15,
    });
  });

  it("should_write_long_text_parts_in_a_text_area", async () => {
    const screen = await guideForm(async () => undefined, {
      id: 1,
      kind: "teach",
      content: { steps: [step("Setup")], duration_minutes: null },
    });

    await expect.element(screen.getByRole("textbox", { name: "Say" })).toBeVisible();
    expect(document.querySelector("textarea")).not.toBeNull();
  });

  it("should_add_move_and_remove_items_within_the_item_bounds", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await guideForm(onSubmit, {
      id: 1,
      kind: "teach",
      content: { steps: [step("Setup")], duration_minutes: null },
    });

    await expect.element(screen.getByRole("button", { name: "Remove step 1" })).toBeDisabled();
    await screen.getByRole("button", { name: "Add step" }).click();
    await screen.getByRole("textbox", { name: "Title" }).nth(1).fill("Turn");
    await screen.getByRole("button", { name: "Move step 2 up" }).click();
    await screen.getByRole("button", { name: "Add step" }).click();

    await expect.poll(() => items().length).toBe(MAX_STEPS);
    expect(screen.getByRole("button", { name: "Add step" }).query()).toBeNull();
    await screen.getByRole("button", { name: "Remove step 3" }).click();
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    const content = submitted(onSubmit)["content"] as Row;
    expect((content["steps"] as Row[]).map((item) => item["title"])).toEqual(["Turn", "Setup"]);
  });

  it("should_start_the_item_head_at_the_body_inset", async () => {
    const screen = await guideForm(async () => undefined, {
      id: 1,
      kind: "teach",
      content: { steps: [step("Setup")], duration_minutes: null },
    });
    await expect.element(screen.getByRole("textbox", { name: "Title" })).toBeVisible();
    const [item] = items();
    const handle = item?.querySelector("[data-slot=repeater-item-head] svg");
    const body = item?.querySelector("[data-slot=repeater-item-body] label");

    const left = (element: Element | null | undefined) => element?.getBoundingClientRect().left;

    expect(left(handle)).toBe(left(body));
  });

  it("should_collapse_an_item_to_its_title", async () => {
    const screen = await guideForm(async () => undefined, {
      id: 1,
      kind: "teach",
      content: { steps: [step("Setup")], duration_minutes: null },
    });

    await screen.getByRole("button", { name: /Step 1/ }).click();

    await expect.element(screen.getByRole("textbox", { name: "Say" })).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: /Step 1/ }))
      .toHaveAccessibleName("Step 1 Setup");
  });

  it("should_show_a_server_error_on_the_nested_input_and_open_its_item", async () => {
    const onSubmit = vi.fn<Submit>(async () => {
      throw new AdminError("validation", "Invalid", {
        fieldErrors: { "content.steps.1.say": [SERVER_MESSAGE] },
      });
    });
    const screen = await guideForm(onSubmit, {
      id: 1,
      kind: "teach",
      content: { steps: [step("Setup"), step("Turn")], duration_minutes: 5 },
    });

    await screen.getByRole("button", { name: /Step 2/ }).click();
    await screen.getByRole("textbox", { name: "Duration" }).fill("6");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    const say = screen.getByRole("textbox", { name: "Say" }).nth(1);
    await expect.element(say).toHaveAttribute("aria-invalid", "true");
    await expect.element(screen.getByText(SERVER_MESSAGE)).toBeVisible();
  });

  it("should_require_a_part_of_an_item_on_the_client", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await guideForm(onSubmit, {
      id: 1,
      kind: "teach",
      content: { steps: [step("Setup")], duration_minutes: 5 },
    });

    await screen.getByRole("textbox", { name: "Title" }).fill("");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect
      .element(screen.getByRole("textbox", { name: "Title" }))
      .toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("should_start_from_the_first_filled_record_path", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await guideForm(
      onSubmit,
      { id: 1, kind: "teach", draft: { content: { steps: [step("Draft")], duration_minutes: 3 } } },
      { from: ["draft.content"], by: "kind", templates: { teach: TEACH_TEMPLATE } },
    );

    await expect.element(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Draft");
  });

  it("should_start_from_the_template_of_the_record_kind", async () => {
    const screen = await guideForm(
      async () => undefined,
      { id: 1, kind: "teach", draft: null },
      {
        from: ["draft.content"],
        by: "kind",
        templates: { teach: TEACH_TEMPLATE, summary: SUMMARY_TEMPLATE },
      },
    );

    await expect.element(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Goal");
    await expect.element(screen.getByRole("textbox", { name: "Duration" })).toHaveValue("10");
  });

  it("should_swap_the_untouched_template_when_the_kind_changes_on_create", async () => {
    const admin = guidesAdmin({
      by: "kind",
      templates: { teach: TEACH_TEMPLATE, summary: SUMMARY_TEMPLATE },
    });
    const screen = await renderWithProviders(
      <RecordForm
        form={admin.resource("guides").form("create")}
        fieldLabel={(shown) => shown.label}
        enumLabel={(_field, value) => String(value)}
        submitLabel="Create"
        resource="guides"
        onSubmit={async () => undefined}
      />,
      { admin },
    );

    await expect.element(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Goal");
    await screen.getByRole("button", { name: "summary" }).click();

    await expect.element(screen.getByRole("textbox", { name: "Title" })).not.toBeInTheDocument();
    await expect.element(screen.getByRole("textbox", { name: "Duration" })).toHaveValue("");
  });

  it("should_have_no_accessibility_violations", async () => {
    await guideForm(async () => undefined, {
      id: 1,
      kind: "teach",
      content: { steps: [step("Setup"), step("Turn")], duration_minutes: 5 },
    });

    await expect.poll(() => items().length).toBe(2);
    await userEvent.tab();
    expect(await axeViolations()).toEqual([]);
  });
});
