import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { Cell, DetailValue } from "../../../src/entities/resource";
import { createTestAdmin, order } from "../../factories";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const BASE = { nullable: true, readOnly: false, required: false } as const;
const NOTES: FieldDef = {
  ...BASE,
  name: "notes",
  label: "Notes",
  type: "text",
  format: "markdown",
};
const BODY: FieldDef = { ...BASE, name: "body", label: "Body", type: "text", format: "html" };
const META: FieldDef = { ...BASE, name: "meta", label: "Meta", type: "json" };
const MARKDOWN = "# Setup\n\nPlace **every** card face down.";

function input(field: FieldDef, value: unknown, onChange = vi.fn()) {
  return (
    <FieldInput
      id={field.name}
      field={field}
      label={field.label}
      value={value}
      invalid={false}
      describedBy={undefined}
      compact={false}
      enumLabel={String}
      onChange={onChange}
      onBlur={vi.fn()}
    />
  );
}

async function cell(field: FieldDef, value: unknown, detailed: boolean) {
  const admin = createTestAdmin();
  return renderWithProviders(
    <DetailValue value={detailed}>
      <span data-testid="value">
        <Cell
          def={admin.resource("orders").def}
          field={field}
          record={{ ...order(1), [field.name]: value }}
        />
      </span>
    </DetailValue>,
    { admin },
  );
}

describe("rich text kinds", () => {
  it("should_show_markdown_as_plain_text_in_a_list_cell", async () => {
    const screen = await cell(NOTES, MARKDOWN, false);

    await expect
      .element(screen.getByTestId("value"))
      .toHaveTextContent("Setup Place every card face down.");
  });

  it("should_render_markdown_in_a_record_fact", async () => {
    const screen = await cell(NOTES, MARKDOWN, true);

    await expect.element(screen.getByText("every", { exact: true })).toBeVisible();
    expect(screen.getByText("every", { exact: true }).element().tagName).toBe("STRONG");
  });

  it("should_set_citation_markers_apart_when_the_field_has_citations", async () => {
    await cell(
      { ...NOTES, markers: "citations" },
      "Trade on **your** turn [1], never in setup [12].",
      true,
    );

    const marks = [...document.querySelectorAll('[data-slot="citation-marker"]')];
    expect(marks.map((mark) => [mark.tagName, mark.textContent])).toEqual([
      ["SUP", "1"],
      ["SUP", "12"],
    ]);
    expect(document.querySelector('[data-testid="value"]')?.textContent).not.toContain("[1]");
    expect(document.querySelector('[data-testid="value"] strong')?.textContent).toBe("your");
  });

  it("should_keep_brackets_as_text_without_citation_markers", async () => {
    await cell(NOTES, "Trade on your turn [1].", true);

    expect(document.querySelector('[data-slot="citation-marker"]')).toBeNull();
    expect(document.querySelector('[data-testid="value"]')?.textContent).toContain("[1]");
  });

  it("should_drop_scripts_when_html_is_rendered", async () => {
    const screen = await cell(BODY, '<p>Hello <img src="x" onerror="alert(1)"></p>', true);

    await expect.poll(() => screen.getByTestId("value").element().innerHTML).toContain("Hello");
    expect(document.querySelector("[onerror]")).toBeNull();
  });

  it("should_preview_markdown_while_it_is_edited", async () => {
    const screen = await renderWithProviders(input(NOTES, MARKDOWN));

    await screen.getByRole("tab", { name: "Preview" }).click();

    await expect.element(screen.getByRole("heading", { name: "Setup" })).toBeVisible();
  });

  it("should_send_html_when_the_rich_text_editor_changes", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(input(BODY, "<p>Hi</p>", onChange));

    await screen.getByRole("textbox", { name: "Body" }).click();
    await userEvent.keyboard("{End} there");

    expect(onChange).toHaveBeenLastCalledWith("<p>Hi there</p>");
  });
});

describe("rich text editor loading", () => {
  it("should_show_formatted_html_when_the_editor_loads", async () => {
    const screen = await renderWithProviders(input(BODY, "<p>Hello <strong>there</strong></p>"));

    await expect.element(screen.getByRole("textbox", { name: "Body" })).toBeVisible();
    await expect.element(screen.getByText("there", { exact: true })).toBeVisible();
    expect(screen.getByText("there", { exact: true }).element().tagName).toBe("STRONG");
  });
});

describe("json values", () => {
  it("should_edit_json_and_send_the_parsed_value", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(input(META, { a: 1 }, onChange));
    const editor = screen.getByRole("textbox", { name: "Meta" });

    await editor.fill('{"b": 2}');

    await expect.poll(() => onChange.mock.lastCall?.[0]).toEqual({ b: 2 });
  });
});
