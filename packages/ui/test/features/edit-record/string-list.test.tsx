import type { FieldDef } from "@admigo/core";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { BUILT_IN_KINDS } from "../../../src/app/kinds";
import { FieldInput } from "../../../src/features/edit-record/ui/field-input";
import { composeKinds, defineKind } from "../../../src/shared/config";
import { renderWithProviders } from "../../render";
import "../../../src/app/styles/styles.css";

const CODES: FieldDef = {
  name: "countries",
  label: "Countries",
  type: "list",
  nullable: false,
  readOnly: false,
  required: false,
  items: {
    name: "country",
    label: "Country code",
    type: "string",
    nullable: false,
    readOnly: false,
    required: true,
    transform: "uppercase",
    constraints: { pattern: "^[A-Z]{2}$" },
  },
};

function codes(value: readonly string[], onChange = vi.fn()) {
  return (
    <FieldInput
      id="countries"
      field={CODES}
      label="Countries"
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

describe("string list input", () => {
  it("should_split_typed_text_into_normalized_items", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(codes([], onChange));

    await screen.getByRole("combobox").fill("pl, de;fr us");
    await userEvent.tab();

    expect(onChange).toHaveBeenLastCalledWith(["PL", "DE", "FR", "US"]);
  });

  it("should_mark_items_that_break_the_item_pattern", async () => {
    await renderWithProviders(codes(["PL", "DEU"]));

    const invalid = [...document.querySelectorAll('[data-slot="list-input"] [data-invalid]')];
    expect(invalid.map((chip) => chip.textContent)).toEqual(["DEU"]);
  });
});

const PAGES: FieldDef = {
  name: "pages",
  label: "Pages",
  type: "list",
  nullable: true,
  readOnly: false,
  required: false,
  constraints: { uniqueItems: true },
  items: {
    name: "page",
    label: "Page",
    type: "integer",
    nullable: false,
    readOnly: false,
    required: true,
    constraints: { minimum: 1, maximum: 200 },
  },
};

function pages(value: readonly number[], onChange = vi.fn()) {
  return (
    <FieldInput
      id="pages"
      field={PAGES}
      label="Pages"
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

describe("integer list input", () => {
  it("should_add_typed_numbers_as_distinct_integer_items_within_bounds", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(pages([1], onChange));

    await screen.getByRole("combobox").fill("3, 5 1 0 250 x");
    await userEvent.tab();

    expect(onChange).toHaveBeenLastCalledWith([1, 3, 5]);
  });

  it("should_show_each_number_as_a_chip", async () => {
    await renderWithProviders(pages([1, 3, 5]));

    const chips = [
      ...document.querySelectorAll('[data-slot="list-input"] [data-slot="combobox-chip"]'),
    ];
    expect(chips.map((chip) => chip.textContent)).toEqual(["1", "3", "5"]);
  });

  it("should_say_why_typed_numbers_were_not_added", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(pages([1], onChange));

    await screen.getByRole("combobox").fill("3 300");
    await userEvent.tab();

    expect(onChange).toHaveBeenLastCalledWith([1, 3]);
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("300 not added: Enter 200 or less");
    await expect.element(screen.getByRole("combobox")).toHaveAttribute("aria-invalid", "true");
  });

  it("should_keep_a_typed_number_out_of_bounds_with_its_reason_after_enter", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(pages([1], onChange));

    await userEvent.click(screen.getByRole("combobox"));
    await userEvent.keyboard("3, 300{Enter}");

    expect(onChange).toHaveBeenLastCalledWith([1, 3]);
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("300 not added: Enter 200 or less");
    await expect.element(screen.getByRole("combobox")).toHaveValue("300");
    await expect.element(screen.getByRole("combobox")).toHaveFocus();
  });

  it("should_give_each_rejected_number_its_reason", async () => {
    const screen = await renderWithProviders(pages([]));

    await screen.getByRole("combobox").fill("0 250 x");
    await userEvent.tab();

    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        "0 not added: Enter 1 or more · 250 not added: Enter 200 or less · x not added: Enter a whole number",
      );
  });
});

const ADDRESS = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/u;
const OCTET_LIMIT = 255;
const PREFIX_LIMIT = 32;

function canonicalAddress(text: string): string | undefined {
  const match = ADDRESS.exec(text.trim());
  if (match === null) return undefined;
  const octets = match.slice(1, 5).map(Number);
  if (octets.some((octet) => octet > OCTET_LIMIT)) return undefined;
  const prefix = match[5] === undefined ? undefined : Number(match[5]);
  if (prefix !== undefined && prefix > PREFIX_LIMIT) return undefined;
  return `${octets.join(".")}${prefix === undefined ? "" : `/${String(prefix)}`}`;
}

const ADDRESS_ITEM = defineKind<string>({
  name: "address-entry",
  match: (field) => field.name === "allowed_address",
  parse: (value) => (typeof value === "string" ? value : undefined),
  validate: (value) =>
    value === null || canonicalAddress(value) !== undefined
      ? undefined
      : "Enter an IPv4 address or range",
  text: (value) => canonicalAddress(value) ?? value,
});

const ADDRESSES: FieldDef = {
  name: "allowed_addresses",
  label: "Allowed addresses",
  type: "list",
  nullable: true,
  readOnly: false,
  required: false,
  items: {
    name: "allowed_address",
    label: "Address",
    type: "string",
    nullable: false,
    readOnly: false,
    required: true,
  },
};

describe("string list input with an item kind", () => {
  it("should_store_canonical_items_once_and_name_each_refused_item", async () => {
    const onChange = vi.fn();
    const screen = await renderWithProviders(
      <FieldInput
        id="addresses"
        field={ADDRESSES}
        label="Allowed addresses"
        value={["10.0.0.1"]}
        invalid={false}
        describedBy={undefined}
        compact={false}
        enumLabel={String}
        onChange={onChange}
        onBlur={vi.fn()}
      />,
      { settings: { kinds: composeKinds([ADDRESS_ITEM], BUILT_IN_KINDS) } },
    );

    await screen.getByRole("combobox").fill("010.000.000.001, 192.168.001.000/24; 300.1.1.1");
    await userEvent.tab();

    expect(onChange).toHaveBeenLastCalledWith(["10.0.0.1", "192.168.1.0/24"]);
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("300.1.1.1 not added: Enter an IPv4 address or range");
  });
});
