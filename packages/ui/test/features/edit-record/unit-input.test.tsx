import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { LocaleProvider } from "../../../src/shared/i18n";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const QUOTA: FieldDef = {
  name: "quota",
  label: "Quota",
  type: "integer",
  unit: "chars",
  nullable: true,
  readOnly: false,
  required: false,
};

describe("unit input", () => {
  it("should_show_the_unit_after_the_number_when_the_field_has_a_unit", async () => {
    const screen = await renderWithProviders(
      <label>
        Quota
        <FieldInput
          id="quota"
          field={QUOTA}
          value={1200}
          invalid={false}
          describedBy={undefined}
          compact={false}
          enumLabel={String}
          onChange={vi.fn()}
          onBlur={vi.fn()}
        />
      </label>,
    );

    await expect.element(screen.getByRole("textbox")).toHaveValue("1200");
    expect(document.querySelector('[data-slot="field-shell"]')?.textContent).toContain("chars");
  });
});

describe("grouped number input", () => {
  it.each(["41\u00a0995,5", "41\u202f995,5", "41 995,5"])(
    "should_read_a_grouped_number_when_the_format_groups_with_spaces (%s)",
    async (typed) => {
      const onChange = vi.fn();
      const screen = await renderWithProviders(
        <LocaleProvider format={{ locale: "fr-FR" }}>
          <FieldInput
            id="price"
            field={{ ...QUOTA, name: "price", type: "number", unit: undefined }}
            value={null}
            invalid={false}
            describedBy={undefined}
            compact={false}
            enumLabel={String}
            onChange={onChange}
            onBlur={vi.fn()}
          />
        </LocaleProvider>,
      );

      await screen.getByRole("textbox").fill(typed);

      expect(onChange).toHaveBeenLastCalledWith(41995.5);
    },
  );
});

describe("empty text input", () => {
  it("should_show_the_empty_text_as_the_placeholder_when_the_value_is_missing", async () => {
    const screen = await renderWithProviders(
      <FieldInput
        id="price"
        field={{ ...QUOTA, name: "price", type: "number", unit: undefined, emptyText: "Retail" }}
        value={null}
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={vi.fn()}
        onBlur={vi.fn()}
      />,
    );

    await expect.element(screen.getByRole("textbox")).toHaveAttribute("placeholder", "Retail");
  });
});

describe("generated values", () => {
  const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const LENGTH = 8;

  it("should_fill_the_input_from_the_alphabet_when_generate_is_pressed", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(
      <FieldInput
        id="code"
        field={{
          ...QUOTA,
          name: "code",
          label: "Code",
          type: "string",
          unit: undefined,
          generate: { alphabet: ALPHABET, length: LENGTH },
        }}
        value=""
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={onChange}
        onBlur={vi.fn()}
      />,
    );

    await screen.getByRole("button", { name: "Generate" }).click();

    const [generated] = onChange.mock.lastCall ?? [];
    expect(generated).toMatch(new RegExp(`^[${ALPHABET}]{${String(LENGTH)}}$`, "u"));
  });
});
