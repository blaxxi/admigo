import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { RecordForm } from "../../../src/features/edit-record";
import { createTestAdmin } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

type Submit = (values: Record<string, unknown>) => Promise<unknown>;
type Row = Record<string, unknown>;

const EXTRA = "extra";
const EXTRA_ONLY = { field: "key", op: "eq", value: EXTRA } as const;

function field(name: string, type: FieldDef["type"], extra: Partial<FieldDef> = {}): FieldDef {
  return { name, type, label: name, nullable: false, readOnly: false, required: false, ...extra };
}

function content(sections: Partial<FieldDef> = {}, components: Partial<FieldDef> = {}): FieldDef {
  return field("content", "object", {
    label: "Content",
    fields: [
      field("sections", "list", {
        label: "Sections",
        ...sections,
        items: field("section", "object", {
          label: "Section",
          fields: [
            field("key", "string", { label: "Key", readOnly: true, default: EXTRA }),
            field("title", "string", { label: "Title" }),
            field("text", "string", { label: "Text", format: "multiline" }),
            field("note", "string", {
              label: "Note",
              format: "multiline",
              visibleWhen: EXTRA_ONLY,
            }),
          ],
        }),
      }),
      field("components", "list", {
        label: "Components",
        items: field("component", "string", { label: "Component" }),
        ...components,
      }),
    ],
  });
}

async function guideForm(onSubmit: Submit, record: Row, shape: FieldDef = content()) {
  const admin = createTestAdmin([], {
    resources: {
      guides: {
        label: "Guides",
        path: "/guides",
        idField: "id",
        operations: { list: true, get: true, create: true, update: true, delete: false },
        fields: [field("id", "integer", { readOnly: true }), shape],
      },
    },
  });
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

function guide(components: readonly string[] = []): Row {
  return {
    id: 1,
    content: {
      sections: [{ key: "setup", title: "Setup", text: "Deal cards" }],
      components,
    },
  };
}

function submittedContent(onSubmit: ReturnType<typeof vi.fn<Submit>>): unknown {
  return onSubmit.mock.calls[0]?.[0]["content"];
}

describe("per-item rules in nested lists", () => {
  it("should_keep_a_read_only_part_out_of_sight_and_in_the_value", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await guideForm(onSubmit, guide());

    await expect.element(screen.getByRole("textbox", { name: "Title" })).toHaveValue("Setup");
    expect(screen.getByRole("textbox", { name: "Key" }).query()).toBeNull();
    await screen.getByRole("button", { name: "Add section" }).click();
    await screen.getByRole("textbox", { name: "Title" }).nth(1).fill("Variants");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submittedContent(onSubmit)).toEqual({
      sections: [
        { key: "setup", title: "Setup", text: "Deal cards" },
        { key: EXTRA, title: "Variants" },
      ],
      components: [],
    });
  });

  it("should_show_an_item_part_only_while_its_rule_holds_on_the_item", async () => {
    const screen = await guideForm(async () => undefined, guide());

    expect(screen.getByRole("textbox", { name: "Note" }).query()).toBeNull();
    await screen.getByRole("button", { name: "Add section" }).click();

    await expect.element(screen.getByRole("textbox", { name: "Note" })).toBeVisible();
  });

  it("should_offer_remove_only_on_items_its_rule_allows", async () => {
    const screen = await guideForm(
      async () => undefined,
      guide(),
      content({ removableWhen: EXTRA_ONLY }),
    );

    await screen.getByRole("button", { name: "Add section" }).click();

    await expect.element(screen.getByRole("button", { name: "Remove section 1" })).toBeDisabled();
    await expect.element(screen.getByRole("button", { name: "Remove section 2" })).toBeEnabled();
  });

  it("should_edit_a_list_of_strings_one_per_line", async () => {
    const onSubmit = vi.fn<Submit>(async () => undefined);
    const screen = await guideForm(
      onSubmit,
      guide(["Board", "Dice"]),
      content({}, { format: "lines" }),
    );

    const lines = screen.getByRole("textbox", { name: "Components" });
    await expect.element(lines).toHaveValue("Board\nDice");
    await lines.fill("Board\n\nDice\nTokens");
    await screen.getByRole("button", { name: /Save changes/ }).click();

    await expect.poll(() => onSubmit.mock.calls.length).toBe(1);
    expect(submittedContent(onSubmit)).toMatchObject({ components: ["Board", "Dice", "Tokens"] });
  });

  it("should_apply_item_rules_to_list_rows_too", async () => {
    const links = field("links", "list", {
      label: "Links",
      items: field("link", "object", {
        label: "Link",
        fields: [
          field("kind", "enum", { label: "Kind", enumValues: ["site", "other"], required: true }),
          field("name", "string", {
            label: "Name",
            visibleWhen: { field: "kind", op: "eq", value: "other" },
          }),
          field("url", "url", { label: "Address" }),
        ],
      }),
    });
    const screen = await guideForm(
      async () => undefined,
      {
        id: 1,
        links: [
          { kind: "site", name: "", url: "https://example.com" },
          { kind: "other", name: "Forum", url: "https://example.org" },
        ],
      },
      links,
    );

    await expect.element(screen.getByRole("textbox", { name: /name$/i })).toHaveValue("Forum");
    expect(screen.getByRole("textbox", { name: /name$/i }).elements()).toHaveLength(1);
  });
});
